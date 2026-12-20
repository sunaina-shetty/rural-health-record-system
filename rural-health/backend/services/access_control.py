"""
access_control.py
Session-based authentication, role-based decorators, and consent verification.
"""
from functools import wraps
from flask import jsonify, session
import db


def get_current_user():
    """Return active user dict from Flask session, verified against MySQL."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.fetch_one(
        """
        SELECT u.user_id, u.username, u.email, u.role, u.is_active,
               d.doctor_id, d.hospital_id AS doctor_hospital_id, d.full_name AS doctor_name,
               h.name AS doctor_hospital_name,
               p.patient_id, p.full_name AS patient_name
        FROM Users u
        LEFT JOIN Doctors d ON u.user_id = d.user_id AND d.is_active = 1
        LEFT JOIN Hospitals h ON d.hospital_id = h.hospital_id
        LEFT JOIN Patients p ON u.user_id = p.user_id
        WHERE u.user_id = %s
        LIMIT 1
        """,
        (user_id,),
    )
    if not user or not user.get("is_active"):
        session.clear()
        return None
    return user


def login_required(fn):
    """Decorator requiring an authenticated active user session."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user()
        if not user:
            return jsonify({"error": "Authentication required. Please log in."}), 401
        return fn(user, *args, **kwargs)
    return wrapper


def roles_required(*allowed_roles):
    """Decorator enforcing role-based route protection on Flask endpoints."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = get_current_user()
            if not user:
                return jsonify({"error": "Authentication required. Please log in."}), 401
            if user["role"] not in allowed_roles:
                return jsonify({"error": f"Access denied. Allowed roles: {', '.join(allowed_roles)}"}), 403
            return fn(user, *args, **kwargs)
        return wrapper
    return decorator


def check_hospital_consent(patient_id, hospital_id):
    """
    Check if a hospital currently has active, non-expired consent for a patient.
    Returns (allowed: bool, consent_row_or_none, status_label).
    """
    consent = db.fetch_one(
        """
        SELECT c.consent_id, c.patient_id, c.hospital_id, c.status,
               c.purpose, c.requested_date, c.granted_date, c.expiry_date,
               h.name AS hospital_name
        FROM Consent c
        INNER JOIN Hospitals h ON c.hospital_id = h.hospital_id
        WHERE c.patient_id = %s AND c.hospital_id = %s
        ORDER BY c.consent_id DESC
        LIMIT 1
        """,
        (patient_id, hospital_id),
    )

    if not consent:
        return False, None, "none"

    if consent["status"] == "approved":
        expiry = consent.get("expiry_date")
        if expiry:
            exp_check = db.fetch_one("SELECT (%s >= CURDATE()) AS is_valid", (expiry,))
            if not exp_check or not exp_check["is_valid"]:
                return False, consent, "expired"
        return True, consent, "approved"

    return False, consent, consent["status"]


def can_view_patient_full_record(user, patient_id):
    """
    Determines record access rules:
      - Admin: allowed for audit/oversight (logged)
      - Patient: allowed only for their own patient_id
      - Verified Doctor: active, registered doctors assigned to a hospital get
        direct access immediately (every view and update is logged and notifies
        the patient in Access_Logs).
    Returns (allowed: bool, status_label: str, consent_row_or_none).
    """
    role = user["role"]
    if role == "admin":
        return True, "admin_override", None
    if role == "patient":
        if user.get("patient_id") == patient_id:
            return True, "owner", None
        return False, "forbidden_other_patient", None
    if role == "doctor":
        if not user.get("doctor_id") or not user.get("doctor_hospital_id"):
            return False, "no_hospital_assigned", None
        return True, "verified_doctor", None
    return False, "forbidden", None

