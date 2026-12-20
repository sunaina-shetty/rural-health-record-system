"""
routes/admin.py
Admin Panel API (strictly protected to role='admin'):
  - Register & update hospitals
  - Register doctors & assign them to hospitals
  - View all patients
  - Manage user accounts (activate / deactivate)
  - Visit statistics (SQL aggregates & Views for dashboard charts)
  - Monitor Access_Logs, emergency accesses, and system activity
"""
import re
from flask import Blueprint, jsonify, request
from werkzeug.security import generate_password_hash

import db
from services.access_control import roles_required
from services.audit_log import log_action

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@admin_bp.route("/stats", methods=["GET"])
@roles_required("admin")
def admin_stats(user):
    """Aggregate KPIs and chart datasets directly from MySQL."""
    counts = db.fetch_one(
        """
        SELECT
          (SELECT COUNT(*) FROM Patients) AS total_patients,
          (SELECT COUNT(*) FROM Hospitals WHERE is_active = 1) AS active_hospitals,
          (SELECT COUNT(*) FROM Doctors WHERE is_active = 1) AS active_doctors,
          (SELECT COUNT(*) FROM Visits) AS total_visits,
          (SELECT COUNT(*) FROM Prescriptions) AS total_prescriptions,
          (SELECT COUNT(*) FROM Uploaded_Documents WHERE verification_status = 'pending_review') AS pending_ocr,
          (SELECT COUNT(*) FROM Consent WHERE status = 'pending') AS pending_consents,
          (SELECT COUNT(*) FROM Access_Logs WHERE is_emergency = 1) AS emergency_accesses
        """
    )

    hospital_stats = db.fetch_all("SELECT * FROM vw_hospital_visit_stats ORDER BY total_visits DESC")

    monthly_visits = db.fetch_all(
        """
        SELECT DATE_FORMAT(visit_date, '%Y-%m') AS month, COUNT(*) AS visit_count
        FROM Visits
        GROUP BY DATE_FORMAT(visit_date, '%Y-%m')
        ORDER BY month ASC
        LIMIT 12
        """
    )

    top_diagnoses = db.fetch_all(
        """
        SELECT diagnosis_name, COUNT(*) AS total
        FROM Diagnoses
        GROUP BY diagnosis_name
        ORDER BY total DESC
        LIMIT 8
        """
    )

    blood_groups = db.fetch_all(
        """
        SELECT blood_group, COUNT(*) AS total
        FROM Patients
        GROUP BY blood_group
        ORDER BY total DESC
        """
    )

    return jsonify(
        {
            "counts": counts,
            "hospital_stats": hospital_stats,
            "monthly_visits": monthly_visits,
            "top_diagnoses": top_diagnoses,
            "blood_groups": blood_groups,
        }
    )


@admin_bp.route("/hospitals", methods=["GET", "POST"])
@roles_required("admin")
def manage_hospitals(user):
    if request.method == "GET":
        rows = db.fetch_all(
            """
            SELECT h.*,
                   (SELECT COUNT(*) FROM Doctors d WHERE d.hospital_id = h.hospital_id) AS doctor_count,
                   (SELECT COUNT(*) FROM Visits v WHERE v.hospital_id = h.hospital_id) AS visit_count
            FROM Hospitals h
            ORDER BY h.hospital_id ASC
            """
        )
        return jsonify({"hospitals": rows})

    data = request.get_json(silent=True) or {}
    hospital_code = (data.get("hospital_code") or "").strip().upper()
    name = (data.get("name") or "").strip()
    district = (data.get("district") or "").strip()
    state = (data.get("state") or "").strip()
    address = (data.get("address") or "").strip()
    phone = (data.get("phone") or "").strip()
    hospital_type = (data.get("hospital_type") or "PHC").strip()

    if not hospital_code or not name or not district or not state or not address or not phone:
        return jsonify({"error": "All hospital fields are required."}), 400
    if hospital_type not in ("PHC", "CHC", "District Hospital", "Sub-Center"):
        return jsonify({"error": "Invalid hospital type."}), 400

    try:
        hid = db.execute(
            """
            INSERT INTO Hospitals (hospital_code, name, district, state, address, phone, hospital_type)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (hospital_code, name, district, state, address, phone, hospital_type),
        )
    except Exception as exc:
        if "Duplicate entry" in str(exc):
            return jsonify({"error": f"Hospital code '{hospital_code}' already exists."}), 409
        return jsonify({"error": str(exc)}), 500

    log_action("admin_update", user=user, hospital_id=hid, reason=f"Registered hospital {name} ({hospital_code})")
    return jsonify({"message": f"Hospital '{name}' registered.", "hospital_id": hid}), 201


@admin_bp.route("/hospitals/<int:hospital_id>", methods=["PUT"])
@roles_required("admin")
def update_hospital(user, hospital_id):
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    district = (data.get("district") or "").strip()
    state = (data.get("state") or "").strip()
    address = (data.get("address") or "").strip()
    phone = (data.get("phone") or "").strip()
    hospital_type = (data.get("hospital_type") or "PHC").strip()
    is_active = 1 if data.get("is_active", True) else 0

    if not name or not district or not state or not address or not phone:
        return jsonify({"error": "All fields are required to update hospital."}), 400

    db.execute(
        """
        UPDATE Hospitals
        SET name=%s, district=%s, state=%s, address=%s, phone=%s, hospital_type=%s, is_active=%s
        WHERE hospital_id=%s
        """,
        (name, district, state, address, phone, hospital_type, is_active, hospital_id),
        return_lastrowid=False,
    )
    log_action("admin_update", user=user, hospital_id=hospital_id, reason=f"Updated hospital #{hospital_id} ({name})")
    return jsonify({"message": "Hospital updated successfully."})


@admin_bp.route("/doctors", methods=["GET", "POST"])
@roles_required("admin")
def manage_doctors(user):
    if request.method == "GET":
        rows = db.fetch_all(
            """
            SELECT d.*, u.username, u.email, u.is_active AS user_is_active,
                   h.name AS hospital_name, h.hospital_type
            FROM Doctors d
            INNER JOIN Users u ON d.user_id = u.user_id
            INNER JOIN Hospitals h ON d.hospital_id = h.hospital_id
            ORDER BY d.doctor_id ASC
            """
        )
        return jsonify({"doctors": rows})

    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    full_name = (data.get("full_name") or "").strip()
    specialization = (data.get("specialization") or "").strip()
    license_number = (data.get("license_number") or "").strip()
    phone = (data.get("phone") or "").strip()
    hospital_id = data.get("hospital_id")

    if len(username) < 3 or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email) or len(password) < 6:
        return jsonify({"error": "Valid username (3+ chars), email, and password (6+ chars) are required."}), 400
    if not full_name or not specialization or not license_number or not phone or not hospital_id:
        return jsonify({"error": "Doctor name, specialization, license number, phone, and hospital are required."}), 400

    try:
        with db.transaction() as (conn, cursor):
            cursor.execute(
                """
                INSERT INTO Users (username, email, password_hash, role, is_active)
                VALUES (%s, %s, %s, 'doctor', 1)
                """,
                (username, email, generate_password_hash(password)),
            )
            uid = cursor.lastrowid
            cursor.execute(
                """
                INSERT INTO Doctors (user_id, hospital_id, full_name, specialization, license_number, phone)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (uid, int(hospital_id), full_name, specialization, license_number, phone),
            )
            doc_id = cursor.lastrowid
    except Exception as exc:
        if "Duplicate entry" in str(exc):
            return jsonify({"error": "Username, email, or medical license number already exists."}), 409
        return jsonify({"error": str(exc)}), 500

    log_action("admin_update", user=user, hospital_id=int(hospital_id), reason=f"Registered doctor {full_name} (ID #{doc_id})")
    return jsonify({"message": f"Doctor '{full_name}' registered and assigned.", "doctor_id": doc_id}), 201


@admin_bp.route("/doctors/<int:doctor_id>/assign", methods=["PUT"])
@roles_required("admin")
def reassign_doctor_hospital(user, doctor_id):
    data = request.get_json(silent=True) or {}
    hospital_id = data.get("hospital_id")
    if not hospital_id:
        return jsonify({"error": "Target hospital_id is required."}), 400
    db.execute(
        "UPDATE Doctors SET hospital_id = %s WHERE doctor_id = %s",
        (int(hospital_id), doctor_id),
        return_lastrowid=False,
    )
    log_action("admin_update", user=user, hospital_id=int(hospital_id), reason=f"Reassigned Doctor #{doctor_id} to Hospital #{hospital_id}")
    return jsonify({"message": "Doctor reassigned to hospital."})


@admin_bp.route("/users", methods=["GET"])
@roles_required("admin")
def list_users(user):
    rows = db.fetch_all(
        """
        SELECT u.user_id, u.username, u.email, u.role, u.is_active, u.last_login, u.created_at,
               d.full_name AS doctor_name, h.name AS hospital_name,
               p.patient_id, p.full_name AS patient_name
        FROM Users u
        LEFT JOIN Doctors d ON u.user_id = d.user_id
        LEFT JOIN Hospitals h ON d.hospital_id = h.hospital_id
        LEFT JOIN Patients p ON u.user_id = p.user_id
        ORDER BY FIELD(u.role, 'admin', 'doctor', 'patient'), u.user_id ASC
        """
    )
    return jsonify({"users": rows})


@admin_bp.route("/users/<int:user_id>/toggle-active", methods=["PUT"])
@roles_required("admin")
def toggle_user_active(user, user_id):
    if user_id == user["user_id"]:
        return jsonify({"error": "You cannot deactivate your own admin account."}), 400
    target = db.fetch_one("SELECT user_id, username, is_active FROM Users WHERE user_id = %s", (user_id,))
    if not target:
        return jsonify({"error": "User not found."}), 404
    new_status = 0 if target["is_active"] else 1
    db.execute("UPDATE Users SET is_active = %s WHERE user_id = %s", (new_status, user_id), return_lastrowid=False)
    log_action(
        "admin_update",
        user=user,
        reason=f"{'Activated' if new_status else 'Deactivated'} user account '{target['username']}'",
    )
    return jsonify({"message": f"Account '{target['username']}' {'activated' if new_status else 'deactivated'}.", "is_active": new_status})


@admin_bp.route("/logs", methods=["GET"])
@roles_required("admin")
def list_access_logs(user):
    action_type = (request.args.get("action_type") or "").strip()
    emergency_only = request.args.get("emergency_only") == "1"
    clauses = []
    params = []

    if action_type:
        clauses.append("l.action_type = %s")
        params.append(action_type)
    if emergency_only:
        clauses.append("l.is_emergency = 1")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.fetch_all(
        f"""
        SELECT l.log_id, l.action_type, l.status, l.is_emergency, l.reason,
               l.ip_address, l.created_at,
               u.username, u.role,
               doc.full_name AS doctor_name,
               h.name AS hospital_name,
               l.patient_id, p.full_name AS patient_name
        FROM Access_Logs l
        LEFT JOIN Users u ON l.user_id = u.user_id
        LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
        LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
        LEFT JOIN Patients p ON l.patient_id = p.patient_id
        {where_sql}
        ORDER BY l.created_at DESC, l.log_id DESC
        LIMIT 200
        """,
        tuple(params),
    )
    return jsonify({"logs": rows})

