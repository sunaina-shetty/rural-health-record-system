"""
routes/prescriptions.py
Manages Prescriptions + Prescription_Medicines (multiple medicines per prescription).
Checks patient's Allergies before saving; requires explicit doctor confirmation
whenever any medicine matches or cross-reacts with an allergy.
Patients can view only their own prescriptions.
"""
from flask import Blueprint, jsonify, request

import db
from services.access_control import login_required, roles_required
from services.allergy_check import check_patient_allergies
from services.audit_log import log_action

prescriptions_bp = Blueprint("prescriptions", __name__, url_prefix="/api/prescriptions")


@prescriptions_bp.route("", methods=["GET"])
@login_required
def list_prescriptions(user):
    patient_id = (request.args.get("patient_id") or "").strip().upper()
    clauses = []
    params = []

    if user["role"] == "patient":
        clauses.append("pr.patient_id = %s")
        params.append(user.get("patient_id"))
    elif user["role"] == "doctor":
        if patient_id:
            clauses.append("pr.patient_id = %s")
            params.append(patient_id)
        else:
            clauses.append("pr.hospital_id = %s")
            params.append(user.get("doctor_hospital_id"))
    else:
        if patient_id:
            clauses.append("pr.patient_id = %s")
            params.append(patient_id)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    prescriptions = db.fetch_all(
        f"""
        SELECT pr.prescription_id, pr.visit_id, pr.patient_id,
               p.full_name AS patient_name,
               pr.prescribed_date, pr.created_at, pr.allergy_warning_acknowledged,
               CASE WHEN pr.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR) THEN 1 ELSE 0 END AS is_new,
               pr.allergy_warning_notes, pr.instructions,
               doc.full_name AS doctor_name, h.name AS hospital_name
        FROM Prescriptions pr
        INNER JOIN Patients p ON pr.patient_id = p.patient_id
        INNER JOIN Doctors doc ON pr.doctor_id = doc.doctor_id
        INNER JOIN Hospitals h ON pr.hospital_id = h.hospital_id
        {where_sql}
        ORDER BY pr.prescribed_date DESC, pr.prescription_id DESC
        LIMIT 100
        """,
        tuple(params),
    )

    if prescriptions:
        rx_ids = [r["prescription_id"] for r in prescriptions]
        placeholders = ",".join(["%s"] * len(rx_ids))
        meds = db.fetch_all(
            f"""
            SELECT item_id, prescription_id, medicine_name, dosage, frequency, duration_days, notes
            FROM Prescription_Medicines
            WHERE prescription_id IN ({placeholders})
            ORDER BY item_id ASC
            """,
            tuple(rx_ids),
        )
        med_map = {}
        for m in meds:
            med_map.setdefault(m["prescription_id"], []).append(m)
        for r in prescriptions:
            r["medicines"] = med_map.get(r["prescription_id"], [])

    return jsonify({"prescriptions": prescriptions})


@prescriptions_bp.route("/check-allergies", methods=["POST"])
@roles_required("doctor", "admin")
def check_allergies_route(user):
    """Real-time allergy conflict check called before submitting a prescription."""
    data = request.get_json(silent=True) or {}
    patient_id = (data.get("patient_id") or "").strip().upper()
    medicines = data.get("medicines") or []

    if not patient_id:
        return jsonify({"error": "Patient ID is required."}), 400

    warnings = check_patient_allergies(patient_id, medicines)
    return jsonify({"has_warnings": len(warnings) > 0, "warnings": warnings})


@prescriptions_bp.route("", methods=["POST"])
@roles_required("doctor", "admin")
def create_prescription(user):
    """
    Create a Prescription header + multiple Prescription_Medicines rows atomically.
    Enforces explicit confirmation if allergy conflicts exist.
    """
    data = request.get_json(silent=True) or {}
    visit_id = data.get("visit_id")
    patient_id = (data.get("patient_id") or "").strip().upper()
    instructions = (data.get("instructions") or "").strip()
    medicines = data.get("medicines") or []
    allergy_confirmed = bool(data.get("allergy_warning_acknowledged", False))
    allergy_notes = (data.get("allergy_warning_notes") or "").strip()

    if not visit_id or not patient_id:
        return jsonify({"error": "Visit ID and Patient ID are required."}), 400
    if not isinstance(medicines, list) or len(medicines) == 0:
        return jsonify({"error": "Add at least one medicine to the prescription."}), 400

    clean_meds = []
    for idx, m in enumerate(medicines, start=1):
        name = (m.get("medicine_name") or "").strip()
        dosage = (m.get("dosage") or "").strip()
        frequency = (m.get("frequency") or "").strip()
        try:
            duration = int(m.get("duration_days") or 0)
        except ValueError:
            duration = 0
        notes = (m.get("notes") or "").strip()
        if not name or not dosage or not frequency or duration <= 0:
            return jsonify({"error": f"Medicine row #{idx} requires name, dosage, frequency, and duration (>0 days)."}), 400
        clean_meds.append(
            {
                "medicine_name": name,
                "dosage": dosage,
                "frequency": frequency,
                "duration_days": duration,
                "notes": notes or None,
            }
        )

    visit = db.fetch_one(
        "SELECT visit_id, patient_id, doctor_id, hospital_id FROM Visits WHERE visit_id = %s",
        (int(visit_id),),
    )
    if not visit or visit["patient_id"] != patient_id:
        return jsonify({"error": "Selected visit does not match the specified patient."}), 400

    # Run server-side allergy check (never trust client alone)
    warnings = check_patient_allergies(patient_id, clean_meds)
    if warnings and not allergy_confirmed:
        return (
            jsonify(
                {
                    "error": "Allergy conflict detected! Please review the warnings and explicitly confirm before saving.",
                    "requires_allergy_confirmation": True,
                    "warnings": warnings,
                }
            ),
            409,
        )

    doctor_id = user.get("doctor_id") or visit["doctor_id"]
    hospital_id = user.get("doctor_hospital_id") or visit["hospital_id"]

    warning_summary = allergy_notes
    if warnings and not warning_summary:
        warning_summary = "; ".join(
            f"{w['medicine_name']} vs {w['allergen']} ({w['severity']})" for w in warnings
        )

    try:
        with db.transaction() as (conn, cursor):
            cursor.execute(
                """
                INSERT INTO Prescriptions (
                    visit_id, patient_id, doctor_id, hospital_id,
                    prescribed_date, allergy_warning_acknowledged, allergy_warning_notes, instructions
                ) VALUES (%s, %s, %s, %s, NOW(), %s, %s, %s)
                """,
                (
                    int(visit_id),
                    patient_id,
                    int(doctor_id),
                    int(hospital_id),
                    1 if warnings else 0,
                    warning_summary or None,
                    instructions or None,
                ),
            )
            prescription_id = cursor.lastrowid

            for m in clean_meds:
                cursor.execute(
                    """
                    INSERT INTO Prescription_Medicines (
                        prescription_id, medicine_name, dosage, frequency, duration_days, notes
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (
                        prescription_id,
                        m["medicine_name"],
                        m["dosage"],
                        m["frequency"],
                        m["duration_days"],
                        m["notes"],
                    ),
                )
    except Exception as exc:
        return jsonify({"error": f"Failed to save prescription (rolled back): {exc}"}), 500

    actor_label = user.get("doctor_name") or user.get("username")
    log_action(
        action_type="prescription_create",
        status="success",
        user=user,
        hospital_id=int(hospital_id),
        patient_id=patient_id,
        is_patient_notified=True,
        reason=(
            f"{actor_label} added new Prescription #{prescription_id} with {len(clean_meds)} medicine(s)"
            + (" (allergy warning confirmed)" if warnings else "")
        ),
    )

    return (
        jsonify(
            {
                "message": f"Prescription #{prescription_id} saved with {len(clean_meds)} medicine(s).",
                "prescription_id": prescription_id,
                "warnings_acknowledged": len(warnings),
            }
        ),
        201,
    )

