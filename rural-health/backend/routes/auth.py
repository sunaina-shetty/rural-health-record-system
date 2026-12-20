"""
routes/auth.py
Authentication endpoints: login, logout, current session (/me),
and patient self-registration. Uses Werkzeug password hashing + Flask sessions.
Every login and logout is recorded in Access_Logs.
"""
import re
from datetime import date
from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

import db
from services.access_control import get_current_user, login_required
from services.audit_log import log_action
from services.duplicate_check import find_duplicate_patient, generate_next_patient_id

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

VALID_BLOOD_GROUPS = {"A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"}
VALID_GENDERS = {"Male", "Female", "Other"}


def calculate_age(dob_str):
    dob = date.fromisoformat(dob_str)
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


@auth_bp.route("/hospitals", methods=["GET"])
def public_hospitals():
    """Return active hospitals for dropdowns (registration, filtering, etc.)."""
    rows = db.fetch_all(
        """
        SELECT hospital_id, hospital_code, name, district, state, hospital_type
        FROM Hospitals
        WHERE is_active = 1
        ORDER BY name ASC
        """
    )
    return jsonify({"hospitals": rows})


@auth_bp.route("/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if not username or not password:
        return jsonify({"error": "Username and password are required."}), 400

    user = db.fetch_one(
        """
        SELECT user_id, username, email, password_hash, role, is_active
        FROM Users
        WHERE username = %s OR email = %s
        LIMIT 1
        """,
        (username, username),
    )

    if not user or not check_password_hash(user["password_hash"], password):
        log_action(
            action_type="login",
            status="failed",
            user_id=user["user_id"] if user else None,
            reason=f"Invalid login attempt for '{username}'",
        )
        return jsonify({"error": "Invalid username or password."}), 401

    if not user["is_active"]:
        log_action(
            action_type="login",
            status="denied",
            user_id=user["user_id"],
            reason="Attempted login to deactivated account",
        )
        return jsonify({"error": "Account is deactivated. Contact administrator."}), 403

    session.clear()
    session["user_id"] = user["user_id"]
    session["role"] = user["role"]

    db.execute(
        "UPDATE Users SET last_login = NOW() WHERE user_id = %s",
        (user["user_id"],),
        return_lastrowid=False,
    )

    enriched = get_current_user()
    log_action(
        action_type="login",
        status="success",
        user=enriched,
        patient_id=enriched.get("patient_id") if enriched else None,
        reason=f"User '{user['username']}' ({user['role']}) logged in",
    )

    return jsonify({"message": "Login successful.", "user": enriched})


@auth_bp.route("/logout", methods=["POST"])
def logout():
    user = get_current_user()
    if user:
        log_action(
            action_type="logout",
            status="success",
            user=user,
            patient_id=user.get("patient_id"),
            reason=f"User '{user['username']}' logged out",
        )
    session.clear()
    return jsonify({"message": "Logged out successfully."})


@auth_bp.route("/me", methods=["GET"])
def me():
    user = get_current_user()
    if not user:
        return jsonify({"authenticated": False, "user": None}), 200
    return jsonify({"authenticated": True, "user": user}), 200


@auth_bp.route("/register-patient", methods=["POST"])
def self_register_patient():
    """
    Allow a patient to self-register an account + patient profile atomically.
    Runs duplicate check on (full_name, dob, phone) before inserting.
    """
    data = request.get_json(silent=True) or {}

    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    full_name = (data.get("full_name") or "").strip()
    dob = (data.get("dob") or "").strip()
    gender = (data.get("gender") or "").strip()
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    emergency_contact = (data.get("emergency_contact") or "").strip()
    blood_group = (data.get("blood_group") or "").strip()
    registered_hospital_id = data.get("registered_hospital_id") or None

    # Validate required fields
    errors = []
    if len(username) < 3 or not re.match(r"^[a-zA-Z0-9._-]+$", username):
        errors.append("Username must be at least 3 chars (letters, numbers, ., _, -).")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        errors.append("Valid email address is required.")
    if len(password) < 6:
        errors.append("Password must be at least 6 characters.")
    if len(full_name) < 2:
        errors.append("Full name is required.")
    if not dob:
        errors.append("Date of birth is required.")
    else:
        try:
            age = calculate_age(dob)
            if age < 0 or age > 130:
                errors.append("Date of birth produces an invalid age.")
        except ValueError:
            errors.append("Date of birth must be YYYY-MM-DD.")
    if gender not in VALID_GENDERS:
        errors.append("Gender must be Male, Female, or Other.")
    if not re.match(r"^[0-9+\-\s]{7,15}$", phone):
        errors.append("Phone number must be 7-15 digits.")
    if len(address) < 5:
        errors.append("Address is required.")
    if len(emergency_contact) < 5:
        errors.append("Emergency contact is required.")
    if blood_group not in VALID_BLOOD_GROUPS:
        errors.append("Please select a valid blood group.")

    if errors:
        return jsonify({"error": " ".join(errors), "errors": errors}), 400

    # Check username/email uniqueness
    existing_user = db.fetch_one(
        "SELECT user_id FROM Users WHERE username = %s OR email = %s LIMIT 1",
        (username, email),
    )
    if existing_user:
        return jsonify({"error": "Username or email is already registered."}), 409

    # Check duplicate patient identity (name + DOB + phone)
    dup = find_duplicate_patient(full_name, dob, phone)
    if dup:
        return (
            jsonify(
                {
                    "error": f"Duplicate patient detected! Already registered as {dup['patient_id']} ({dup['full_name']}).",
                    "existing_patient": dup,
                }
            ),
            409,
        )

    age = calculate_age(dob)
    password_hash = generate_password_hash(password)
    hospital_id_int = int(registered_hospital_id) if registered_hospital_id else None

    try:
        with db.transaction() as (conn, cursor):
            cursor.execute(
                """
                INSERT INTO Users (username, email, password_hash, role, is_active)
                VALUES (%s, %s, %s, 'patient', 1)
                """,
                (username, email, password_hash),
            )
            user_id = cursor.lastrowid

            patient_id = generate_next_patient_id(cursor)
            cursor.execute(
                """
                INSERT INTO Patients (
                    patient_id, user_id, full_name, dob, age, gender,
                    phone, address, emergency_contact, blood_group, registered_hospital_id
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    patient_id,
                    user_id,
                    full_name,
                    dob,
                    age,
                    gender,
                    phone,
                    address,
                    emergency_contact,
                    blood_group,
                    hospital_id_int,
                ),
            )

            # Grant default consent to the patient's chosen home hospital if selected
            if hospital_id_int:
                cursor.execute(
                    """
                    INSERT INTO Consent (patient_id, hospital_id, status, purpose, granted_date, expiry_date)
                    VALUES (%s, %s, 'approved', 'Home hospital registration consent', NOW(), DATE_ADD(CURDATE(), INTERVAL 365 DAY))
                    """,
                    (patient_id, hospital_id_int),
                )
    except Exception as exc:
        if "1045" in str(exc) or "Access denied" in str(exc):
            return jsonify({"error": "Database connection failed. Please configure DB_PASSWORD in backend/.env and restart the server."}), 503
        if "1049" in str(exc) or "Unknown database" in str(exc):
            return jsonify({"error": "Database 'rural_health_db' has not been created yet. Please run schema.sql and seed.sql first."}), 503
        return jsonify({"error": f"Registration failed: {exc}"}), 500

    log_action(
        action_type="patient_register",
        status="success",
        user_id=user_id,
        hospital_id=hospital_id_int,
        patient_id=patient_id,
        reason=f"Patient self-registered as {patient_id}",
    )

    return (
        jsonify(
            {
                "message": f"Registration successful! Your unique Patient ID is {patient_id}.",
                "patient_id": patient_id,
                "username": username,
            }
        ),
        201,
    )


@auth_bp.route("/change-password", methods=["POST"])
@login_required
def change_password(user):
    data = request.get_json(silent=True) or {}
    current_pw = data.get("current_password") or ""
    new_pw = data.get("new_password") or ""

    if len(new_pw) < 6:
        return jsonify({"error": "New password must be at least 6 characters."}), 400

    row = db.fetch_one(
        "SELECT password_hash FROM Users WHERE user_id = %s", (user["user_id"],)
    )
    if not row or not check_password_hash(row["password_hash"], current_pw):
        return jsonify({"error": "Current password is incorrect."}), 400

    db.execute(
        "UPDATE Users SET password_hash = %s WHERE user_id = %s",
        (generate_password_hash(new_pw), user["user_id"]),
        return_lastrowid=False,
    )
    log_action("password_change", user=user, reason="User updated password")
    return jsonify({"message": "Password updated successfully."})

