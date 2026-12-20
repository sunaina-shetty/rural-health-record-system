"""
routes/visits.py
Creates Visits and Diagnoses inside a single atomic MySQL transaction
(commit on success, rollback on error).
Prevents duplicate inserts using unique client transaction_id.
"""
import uuid
from datetime import datetime
from flask import Blueprint, jsonify, request

import db
from services.access_control import check_hospital_consent, roles_required
from services.audit_log import log_action
from services.duplicate_check import find_visit_by_transaction_id

visits_bp = Blueprint("visits", __name__, url_prefix="/api/visits")


@visits_bp.route("", methods=["GET"])
@roles_required("doctor", "admin")
def list_visits(user):
    """List recent visits (scoped to doctor's hospital unless admin)."""
    patient_id = (request.args.get("patient_id") or "").strip().upper()
    clauses = []
    params = []

    if user["role"] == "doctor":
        clauses.append("v.hospital_id = %s")
        params.append(user["doctor_hospital_id"])

    if patient_id:
        clauses.append("v.patient_id = %s")
        params.append(patient_id)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.fetch_all(
        f"""
        SELECT v.visit_id, v.patient_id, p.full_name AS patient_name,
               v.visit_date, v.symptoms, v.treatment, v.notes, v.is_critical,
               v.sync_status, v.transaction_id, v.source,
               h.name AS hospital_name, doc.full_name AS doctor_name,
               d.diagnosis_name, d.severity, d.icd_code
        FROM Visits v
        INNER JOIN Patients p ON v.patient_id = p.patient_id
        INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
        INNER JOIN Doctors doc ON v.doctor_id = doc.doctor_id
        LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id
        {where_sql}
        ORDER BY v.visit_date DESC, v.visit_id DESC
        LIMIT 100
        """,
        tuple(params),
    )
    return jsonify({"visits": rows})


@visits_bp.route("/doctors", methods=["GET"])
@roles_required("doctor", "admin")
def list_doctors_for_form(user):
    rows = db.fetch_all(
        """
        SELECT d.doctor_id, d.full_name, d.specialization, d.hospital_id, h.name AS hospital_name
        FROM Doctors d
        INNER JOIN Hospitals h ON d.hospital_id = h.hospital_id
        WHERE d.is_active = 1
        ORDER BY d.full_name ASC
        """
    )
    return jsonify({"doctors": rows})


@visits_bp.route("", methods=["POST"])
@roles_required("doctor", "admin")
def create_visit_with_diagnosis(user):
    """
    Insert into Visits and Diagnoses inside ONE MySQL transaction.
    If inserting Diagnoses fails, the Visits insert is rolled back automatically.
    """
    data = request.get_json(silent=True) or {}

    patient_id = (data.get("patient_id") or "").strip().upper()
    doctor_id = data.get("doctor_id") or user.get("doctor_id")
    hospital_id = data.get("hospital_id") or user.get("doctor_hospital_id")
    visit_date = (data.get("visit_date") or datetime.now().strftime("%Y-%m-%d %H:%M:%S")).strip()
    if len(visit_date) == 10:
        visit_date = f"{visit_date} 09:00:00"
    elif "T" in visit_date:
        visit_date = visit_date.replace("T", " ")
        if len(visit_date) == 16:
            visit_date = f"{visit_date}:00"

    symptoms = (data.get("symptoms") or "").strip()
    diagnosis_name = (data.get("diagnosis_name") or "").strip()
    icd_code = (data.get("icd_code") or "").strip()
    severity = (data.get("severity") or "moderate").strip()
    is_chronic = 1 if data.get("is_chronic") else 0
    is_critical = 1 if (data.get("is_critical") or severity == "critical") else 0
    treatment = (data.get("treatment") or "").strip()
    notes = (data.get("notes") or "").strip()
    transaction_id = (data.get("transaction_id") or f"TXN-{uuid.uuid4().hex[:16].upper()}").strip()

    if not patient_id:
        return jsonify({"error": "Patient ID is required."}), 400
    if not doctor_id or not hospital_id:
        return jsonify({"error": "Doctor and hospital are required."}), 400
    if not symptoms:
        return jsonify({"error": "Symptoms are required."}), 400
    if not diagnosis_name:
        return jsonify({"error": "Diagnosis is required."}), 400
    if severity not in ("mild", "moderate", "severe", "critical"):
        return jsonify({"error": "Severity must be mild, moderate, severe, or critical."}), 400

    # Verify patient exists
    patient = db.fetch_one("SELECT patient_id, full_name FROM Patients WHERE patient_id = %s", (patient_id,))
    if not patient:
        return jsonify({"error": f"Patient '{patient_id}' not found."}), 404

    # Prevent duplicate submission via transaction_id
    dup_visit = find_visit_by_transaction_id(transaction_id)
    if dup_visit:
        return (
            jsonify(
                {
                    "error": f"Duplicate visit rejected: transaction_id '{transaction_id}' already exists.",
                    "existing_visit": dup_visit,
                }
            ),
            409,
        )

    # Atomic MySQL transaction: Visits + Diagnoses (+ optional initial hospital consent note)
    try:
        with db.transaction() as (conn, cursor):
            cursor.execute(
                """
                INSERT INTO Visits (
                    patient_id, doctor_id, hospital_id, visit_date, symptoms,
                    treatment, notes, is_critical, sync_status, transaction_id, source
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'online', %s, 'consultation')
                """,
                (
                    patient_id,
                    int(doctor_id),
                    int(hospital_id),
                    visit_date,
                    symptoms,
                    treatment or None,
                    notes or None,
                    is_critical,
                    transaction_id,
                ),
            )
            visit_id = cursor.lastrowid

            cursor.execute(
                """
                INSERT INTO Diagnoses (
                    visit_id, patient_id, diagnosis_name, icd_code,
                    severity, description, is_chronic, diagnosed_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    visit_id,
                    patient_id,
                    diagnosis_name,
                    icd_code or None,
                    severity,
                    notes or None,
                    is_chronic,
                    visit_date,
                ),
            )
            diagnosis_id = cursor.lastrowid
    except Exception as exc:
        return jsonify({"error": f"Transaction rolled back! Error: {exc}"}), 500

    log_action(
        action_type="visit_create",
        status="success",
        user=user,
        hospital_id=int(hospital_id),
        patient_id=patient_id,
        is_patient_notified=True,
        reason=f"Added Visit #{visit_id} + Diagnosis ({diagnosis_name})",
    )

    return (
        jsonify(
            {
                "message": f"Visit #{visit_id} and diagnosis saved atomically.",
                "visit_id": visit_id,
                "diagnosis_id": diagnosis_id,
                "transaction_id": transaction_id,
            }
        ),
        201,
    )

