"""
routes/consent.py
Inter-hospital data sharing & Patient Consent Management portal.
Enforces expiry dates and logs every request, approval, rejection, and revocation.
"""
from datetime import date, timedelta
from flask import Blueprint, jsonify, request

import db
from services.access_control import roles_required
from services.audit_log import log_action

consent_bp = Blueprint("consent", __name__, url_prefix="/api/consent")


@consent_bp.route("/request", methods=["POST"])
@roles_required("doctor")
def request_access(user):
    """Doctor requests consent for their hospital to view a patient's record."""
    data = request.get_json(silent=True) or {}
    patient_id = (data.get("patient_id") or "").strip().upper()
    purpose = (data.get("purpose") or "Consultation and medical history review").strip()
    hospital_id = user.get("doctor_hospital_id")

    if not patient_id or not hospital_id:
        return jsonify({"error": "Patient ID and assigned hospital are required."}), 400

    patient = db.fetch_one("SELECT patient_id, full_name FROM Patients WHERE patient_id = %s", (patient_id,))
    if not patient:
        return jsonify({"error": f"Patient '{patient_id}' not found."}), 404

    # Check if there is already a pending or valid approved request
    existing = db.fetch_one(
        """
        SELECT consent_id, status, expiry_date
        FROM Consent
        WHERE patient_id = %s AND hospital_id = %s
        ORDER BY consent_id DESC
        LIMIT 1
        """,
        (patient_id, hospital_id),
    )
    if existing and existing["status"] == "pending":
        return jsonify({"message": "Access request is already pending patient approval.", "consent": existing}), 200
    if existing and existing["status"] == "approved":
        valid = db.fetch_one(
            "SELECT (%s IS NULL OR %s >= CURDATE()) AS ok",
            (existing["expiry_date"], existing["expiry_date"]),
        )
        if valid and valid["ok"]:
            return jsonify({"message": "Your hospital already has active consent.", "consent": existing}), 200

    consent_id = db.execute(
        """
        INSERT INTO Consent (patient_id, hospital_id, requested_by_doctor_id, status, purpose, requested_date)
        VALUES (%s, %s, %s, 'pending', %s, NOW())
        """,
        (patient_id, hospital_id, user.get("doctor_id"), purpose[:255]),
    )

    log_action(
        action_type="consent_request",
        status="success",
        user=user,
        hospital_id=hospital_id,
        patient_id=patient_id,
        is_patient_notified=True,
        reason=f"Requested access for hospital #{hospital_id}: {purpose}",
    )

    return (
        jsonify(
            {
                "message": "Access request sent to the patient for approval.",
                "consent_id": consent_id,
            }
        ),
        201,
    )


@consent_bp.route("/doctor-requests", methods=["GET"])
@roles_required("doctor")
def doctor_view_requests(user):
    rows = db.fetch_all(
        """
        SELECT c.consent_id, c.patient_id, p.full_name AS patient_name,
               c.status, c.purpose, c.requested_date, c.granted_date, c.expiry_date,
               CASE
                 WHEN c.status = 'approved' AND c.expiry_date < CURDATE() THEN 'expired'
                 ELSE c.status
               END AS effective_status
        FROM Consent c
        INNER JOIN Patients p ON c.patient_id = p.patient_id
        WHERE c.hospital_id = %s
        ORDER BY c.requested_date DESC
        LIMIT 100
        """,
        (user["doctor_hospital_id"],),
    )
    return jsonify({"consents": rows})


@consent_bp.route("/my-consents", methods=["GET"])
@roles_required("patient")
def patient_consents(user):
    """Patient portal: view pending requests, approved hospitals, revoked/rejected/expired history."""
    pid = user.get("patient_id")
    if not pid:
        return jsonify({"consents": [], "access_history": []})

    consents = db.fetch_all(
        """
        SELECT c.consent_id, c.patient_id, c.hospital_id, h.name AS hospital_name,
               h.hospital_type, h.district, doc.full_name AS requested_by_doctor,
               c.status, c.purpose, c.requested_date, c.granted_date, c.expiry_date,
               CASE
                 WHEN c.status = 'approved' AND c.expiry_date IS NOT NULL AND c.expiry_date < CURDATE()
                   THEN 'expired'
                 ELSE c.status
               END AS effective_status
        FROM Consent c
        INNER JOIN Hospitals h ON c.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON c.requested_by_doctor_id = doc.doctor_id
        WHERE c.patient_id = %s
        ORDER BY FIELD(c.status, 'pending', 'approved', 'rejected', 'revoked'), c.updated_at DESC
        """,
        (pid,),
    )

    access_history = db.fetch_all(
        """
        SELECT l.log_id, l.action_type, l.status, l.is_emergency, l.reason, l.created_at,
               h.name AS hospital_name, doc.full_name AS doctor_name
        FROM Access_Logs l
        LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
        WHERE l.patient_id = %s
        ORDER BY l.created_at DESC
        LIMIT 100
        """,
        (pid,),
    )

    return jsonify({"consents": consents, "access_history": access_history})


@consent_bp.route("/<int:consent_id>/respond", methods=["POST"])
@roles_required("patient")
def respond_to_consent(user, consent_id):
    """Patient approves, rejects, or revokes a consent entry with enforced expiry date."""
    pid = user.get("patient_id")
    data = request.get_json(silent=True) or {}
    action = (data.get("action") or "").strip().lower()
    expiry_days = data.get("expiry_days")

    if action not in ("approve", "reject", "revoke"):
        return jsonify({"error": "Action must be approve, reject, or revoke."}), 400

    consent = db.fetch_one(
        "SELECT * FROM Consent WHERE consent_id = %s AND patient_id = %s",
        (consent_id, pid),
    )
    if not consent:
        return jsonify({"error": "Consent record not found."}), 404

    if action == "approve":
        try:
            days = int(expiry_days) if expiry_days else 90
            if days < 1 or days > 730:
                return jsonify({"error": "Expiry days must be between 1 and 730."}), 400
        except ValueError:
            return jsonify({"error": "Invalid expiry days."}), 400
        expiry_date = (date.today() + timedelta(days=days)).isoformat()
        db.execute(
            """
            UPDATE Consent
            SET status = 'approved', granted_date = NOW(), expiry_date = %s
            WHERE consent_id = %s
            """,
            (expiry_date, consent_id),
            return_lastrowid=False,
        )
        log_action(
            "consent_approve",
            user=user,
            hospital_id=consent["hospital_id"],
            patient_id=pid,
            reason=f"Patient approved hospital #{consent['hospital_id']} until {expiry_date}",
        )
        return jsonify({"message": f"Access approved until {expiry_date}."})

    if action == "reject":
        db.execute(
            "UPDATE Consent SET status = 'rejected' WHERE consent_id = %s",
            (consent_id,),
            return_lastrowid=False,
        )
        log_action(
            "consent_reject",
            user=user,
            hospital_id=consent["hospital_id"],
            patient_id=pid,
            reason=f"Patient rejected hospital #{consent['hospital_id']}",
        )
        return jsonify({"message": "Access request rejected."})

    # revoke
    db.execute(
        "UPDATE Consent SET status = 'revoked', expiry_date = CURDATE() WHERE consent_id = %s",
        (consent_id,),
        return_lastrowid=False,
    )
    log_action(
        "consent_revoke",
        user=user,
        hospital_id=consent["hospital_id"],
        patient_id=pid,
        reason=f"Patient revoked access for hospital #{consent['hospital_id']}",
    )
    return jsonify({"message": "Hospital access revoked immediately."})

