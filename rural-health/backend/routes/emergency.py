"""
routes/emergency.py
Emergency Break-Glass Access Module.
  - Doctor MUST provide a clinical reason (min 10 chars).
  - Returns ONLY essential emergency data:
      name, blood group, allergies, emergency contact, current critical conditions.
  - NEVER exposes full medical history, routine visits, notes, or uploaded documents.
  - Logs doctor, hospital, patient, reason, and time into Access_Logs.
  - Trigger trg_access_log_emergency_notify marks patient notification automatically.
  - Admin can review all emergency accesses.
"""
from flask import Blueprint, jsonify, request

import db
from services.access_control import roles_required
from services.audit_log import log_action

emergency_bp = Blueprint("emergency", __name__, url_prefix="/api/emergency")


@emergency_bp.route("/access", methods=["POST"])
@roles_required("doctor")
def emergency_break_glass(user):
    data = request.get_json(silent=True) or {}
    patient_id = (data.get("patient_id") or "").strip().upper()
    reason = (data.get("reason") or "").strip()

    if not patient_id:
        return jsonify({"error": "Patient ID is required."}), 400
    if len(reason) < 10:
        return jsonify({"error": "A clear emergency reason (at least 10 characters) is mandatory."}), 400

    patient = db.fetch_one(
        """
        SELECT patient_id, full_name, blood_group, emergency_contact, age, gender
        FROM Patients
        WHERE UPPER(patient_id) = %s
        LIMIT 1
        """,
        (patient_id,),
    )
    if not patient:
        return jsonify({"error": f"Patient ID '{patient_id}' not found."}), 404

    pid = patient["patient_id"]

    # Fetch ONLY allergies and current critical conditions
    allergies = db.fetch_all(
        """
        SELECT allergen, reaction, severity
        FROM Allergies
        WHERE patient_id = %s
        ORDER BY FIELD(severity, 'life-threatening', 'severe', 'moderate', 'mild')
        """,
        (pid,),
    )

    critical_conditions = db.fetch_all(
        """
        SELECT d.diagnosis_name, d.severity, d.is_chronic, d.diagnosed_at,
               h.name AS hospital_name
        FROM Diagnoses d
        INNER JOIN Visits v ON d.visit_id = v.visit_id
        INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
        WHERE d.patient_id = %s
          AND (d.severity IN ('severe', 'critical') OR v.is_critical = 1 OR d.is_chronic = 1)
        ORDER BY FIELD(d.severity, 'critical', 'severe', 'moderate', 'mild'), d.diagnosed_at DESC
        LIMIT 10
        """,
        (pid,),
    )

    # Mandatory audit log & patient notification (trigger also guarantees is_patient_notified=1)
    log_action(
        action_type="emergency_access",
        status="success",
        user=user,
        hospital_id=user.get("doctor_hospital_id"),
        patient_id=pid,
        is_emergency=True,
        is_patient_notified=True,
        reason=reason,
    )

    return jsonify(
        {
            "message": "Emergency access granted for essential safety data only. Event logged and patient notified.",
            "emergency_record": {
                "patient_id": patient["patient_id"],
                "full_name": patient["full_name"],
                "age": patient["age"],
                "gender": patient["gender"],
                "blood_group": patient["blood_group"],
                "emergency_contact": patient["emergency_contact"],
                "allergies": allergies,
                "critical_conditions": critical_conditions,
            },
            "scope_notice": "Full medical history, routine notes, prescriptions, and documents remain restricted.",
            "reason_logged": reason,
        }
    )


@emergency_bp.route("/logs", methods=["GET"])
@roles_required("admin", "doctor")
def list_emergency_logs(user):
    """Admin reviews all emergency accesses; doctor sees only their own hospital's logs."""
    if user["role"] == "admin":
        rows = db.fetch_all(
            """
            SELECT l.log_id, l.patient_id, p.full_name AS patient_name,
                   doc.full_name AS doctor_name, h.name AS hospital_name,
                   l.reason, l.is_patient_notified, l.patient_notified_read,
                   l.ip_address, l.created_at
            FROM Access_Logs l
            LEFT JOIN Patients p ON l.patient_id = p.patient_id
            LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
            LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
            WHERE l.is_emergency = 1
            ORDER BY l.created_at DESC
            LIMIT 200
            """
        )
    else:
        rows = db.fetch_all(
            """
            SELECT l.log_id, l.patient_id, p.full_name AS patient_name,
                   doc.full_name AS doctor_name, h.name AS hospital_name,
                   l.reason, l.is_patient_notified, l.created_at
            FROM Access_Logs l
            LEFT JOIN Patients p ON l.patient_id = p.patient_id
            LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
            LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
            WHERE l.is_emergency = 1 AND l.hospital_id = %s
            ORDER BY l.created_at DESC
            LIMIT 100
            """,
            (user.get("doctor_hospital_id"),),
        )
    return jsonify({"emergency_logs": rows})

