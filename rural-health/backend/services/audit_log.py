"""
audit_log.py
Centralized logging to the Access_Logs MySQL table.
Every login, logout, record access, denial, emergency access, consent change,
document upload, OCR verification, and offline sync is recorded here.
"""
from flask import request
import db


def log_action(
    action_type,
    status="success",
    user=None,
    user_id=None,
    doctor_id=None,
    hospital_id=None,
    patient_id=None,
    is_emergency=False,
    is_patient_notified=False,
    reason=None,
):
    """Insert an audit row safely without crashing the primary workflow."""
    try:
        if user:
            user_id = user_id or user.get("user_id")
            doctor_id = doctor_id or user.get("doctor_id")
            hospital_id = hospital_id or user.get("doctor_hospital_id")
        ip_addr = None
        try:
            ip_addr = request.remote_addr
        except RuntimeError:
            ip_addr = "cli"

        # Note: MySQL trigger trg_access_log_emergency_notify also forces
        # is_patient_notified=1 whenever is_emergency=1 or action_type='emergency_access'.
        db.execute(
            """
            INSERT INTO Access_Logs (
                user_id, doctor_id, hospital_id, patient_id,
                action_type, status, is_emergency, is_patient_notified,
                reason, ip_address
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                user_id,
                doctor_id,
                hospital_id,
                patient_id,
                action_type,
                status,
                1 if is_emergency else 0,
                1 if (is_patient_notified or is_emergency) else 0,
                (reason or "")[:500] or None,
                ip_addr,
            ),
        )
    except Exception as exc:
        # Log to stderr so main transaction isn't silently masked during debugging
        print(f"[AUDIT LOG WARNING] Failed to write Access_Logs entry: {exc}")

