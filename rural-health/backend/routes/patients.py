"""
routes/patients.py
Patient registration (by staff/doctor/admin), search by Patient ID / QR / name,
and the main Medical History endpoint using real SQL JOINs with consent enforcement.
Also handles patient allergies, lab reports, and in-app notifications.
"""
import re
from datetime import date
from flask import Blueprint, jsonify, request
from werkzeug.security import generate_password_hash

import db
from services.access_control import (
    can_view_patient_full_record,
    check_hospital_consent,
    login_required,
    roles_required,
)
from services.audit_log import log_action
from services.duplicate_check import find_duplicate_patient, generate_next_patient_id

patients_bp = Blueprint("patients", __name__, url_prefix="/api/patients")

VALID_BLOOD_GROUPS = {"A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"}
VALID_GENDERS = {"Male", "Female", "Other"}


def calculate_age(dob_str):
    dob = date.fromisoformat(dob_str)
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


@patients_bp.route("", methods=["GET"])
@roles_required("admin", "doctor")
def list_patients(user):
    """Search or list patients (minimal summary only; full record requires consent)."""
    q = (request.args.get("q") or "").strip()
    if q:
        like = f"%{q}%"
        rows = db.fetch_all(
            """
            SELECT p.patient_id, p.full_name, p.dob, p.age, p.gender, p.phone,
                   p.blood_group, p.registered_hospital_id, h.name AS registered_hospital
            FROM Patients p
            LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
            WHERE p.patient_id LIKE %s
               OR p.full_name LIKE %s
               OR p.phone LIKE %s
            ORDER BY p.created_at DESC
            LIMIT 50
            """,
            (like, like, like),
        )
    else:
        rows = db.fetch_all(
            """
            SELECT p.patient_id, p.full_name, p.dob, p.age, p.gender, p.phone,
                   p.blood_group, p.registered_hospital_id, h.name AS registered_hospital
            FROM Patients p
            LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
            ORDER BY p.created_at DESC
            LIMIT 100
            """
        )

    # Verified active doctors have direct access (every access is logged & notified)
    if user["role"] == "doctor":
        for r in rows:
            has_direct = bool(user.get("doctor_id") and user.get("doctor_hospital_id"))
            r["has_consent"] = has_direct
            r["consent_status"] = "direct_access" if has_direct else "no_hospital"
    else:
        for r in rows:
            r["has_consent"] = True
            r["consent_status"] = "admin"

    return jsonify({"patients": rows})


@patients_bp.route("/register", methods=["POST"])
@roles_required("admin", "doctor")
def register_patient_by_staff(user):
    """Staff (doctor/admin) registers a new patient after duplicate check."""
    data = request.get_json(silent=True) or {}

    full_name = (data.get("full_name") or "").strip()
    dob = (data.get("dob") or "").strip()
    gender = (data.get("gender") or "").strip()
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    emergency_contact = (data.get("emergency_contact") or "").strip()
    blood_group = (data.get("blood_group") or "").strip()
    registered_hospital_id = (
        data.get("registered_hospital_id") or user.get("doctor_hospital_id") or None
    )
    create_login = bool(data.get("create_login", False))
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    initial_allergy = (data.get("initial_allergy") or "").strip()

    errors = []
    if len(full_name) < 2:
        errors.append("Full name is required.")
    if not dob:
        errors.append("Date of birth is required.")
    else:
        try:
            age = calculate_age(dob)
            if age < 0 or age > 130:
                errors.append("Invalid age from date of birth.")
        except ValueError:
            errors.append("DOB must be in YYYY-MM-DD format.")
    if gender not in VALID_GENDERS:
        errors.append("Gender must be Male, Female, or Other.")
    if not re.match(r"^[0-9+\-\s]{7,15}$", phone):
        errors.append("Valid phone number (7-15 digits) is required.")
    if len(address) < 5:
        errors.append("Address is required.")
    if len(emergency_contact) < 5:
        errors.append("Emergency contact is required.")
    if blood_group not in VALID_BLOOD_GROUPS:
        errors.append("Valid blood group is required.")
    if create_login:
        if len(username) < 3:
            errors.append("Portal username must be at least 3 characters.")
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
            errors.append("Valid email is required to create patient login.")
        if len(password) < 6:
            errors.append("Portal password must be at least 6 characters.")

    if errors:
        return jsonify({"error": " ".join(errors), "errors": errors}), 400

    # Duplicate check (full_name + dob + phone)
    dup = find_duplicate_patient(full_name, dob, phone)
    if dup:
        return (
            jsonify(
                {
                    "error": f"Duplicate patient found! Existing Patient ID: {dup['patient_id']} ({dup['full_name']}).",
                    "existing_patient": dup,
                }
            ),
            409,
        )

    if create_login:
        exists_u = db.fetch_one(
            "SELECT user_id FROM Users WHERE username = %s OR email = %s LIMIT 1",
            (username, email),
        )
        if exists_u:
            return jsonify({"error": "Username or email already exists."}), 409

    age = calculate_age(dob)
    hosp_id_int = int(registered_hospital_id) if registered_hospital_id else None

    try:
        with db.transaction() as (conn, cursor):
            user_id = None
            if create_login:
                cursor.execute(
                    """
                    INSERT INTO Users (username, email, password_hash, role, is_active)
                    VALUES (%s, %s, %s, 'patient', 1)
                    """,
                    (username, email, generate_password_hash(password)),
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
                    hosp_id_int,
                ),
            )

            # Registering hospital receives active treatment consent
            if hosp_id_int:
                cursor.execute(
                    """
                    INSERT INTO Consent (
                        patient_id, hospital_id, requested_by_doctor_id,
                        status, purpose, granted_date, expiry_date
                    ) VALUES (%s, %s, %s, 'approved', 'Initial hospital registration & care', NOW(), DATE_ADD(CURDATE(), INTERVAL 365 DAY))
                    """,
                    (patient_id, hosp_id_int, user.get("doctor_id")),
                )

            if initial_allergy:
                cursor.execute(
                    """
                    INSERT IGNORE INTO Allergies (patient_id, allergen, reaction, severity)
                    VALUES (%s, %s, 'Reported during registration', 'moderate')
                    """,
                    (patient_id, initial_allergy),
                )
    except Exception as exc:
        return jsonify({"error": f"Failed to register patient: {exc}"}), 500

    log_action(
        action_type="patient_register",
        status="success",
        user=user,
        hospital_id=hosp_id_int,
        patient_id=patient_id,
        reason=f"Staff registered patient {patient_id}",
    )

    patient = db.fetch_one(
        """
        SELECT p.*, h.name AS registered_hospital
        FROM Patients p
        LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
        WHERE p.patient_id = %s
        """,
        (patient_id,),
    )
    return jsonify({"message": f"Patient registered with ID {patient_id}.", "patient": patient}), 201


@patients_bp.route("/lookup/<string:patient_id>", methods=["GET"])
@login_required
def lookup_patient(user, patient_id):
    """
    Unique Patient Identification endpoint (by Patient ID or QR scan).
    Returns minimal identity + consent status so doctors can either open the
    record or click 'Request Access' / 'Emergency Access'.
    """
    pid = patient_id.strip().upper()
    if user["role"] == "patient" and user.get("patient_id") != pid:
        return jsonify({"error": "Patients can only view their own profile."}), 403

    patient = db.fetch_one(
        """
        SELECT p.patient_id, p.full_name, p.dob, p.age, p.gender,
               p.phone, p.blood_group, p.registered_hospital_id,
               h.name AS registered_hospital
        FROM Patients p
        LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
        WHERE UPPER(p.patient_id) = %s
        LIMIT 1
        """,
        (pid,),
    )
    if not patient:
        return jsonify({"error": f"Patient ID '{pid}' was not found."}), 404

    allowed, status_label, consent_row = can_view_patient_full_record(user, patient["patient_id"])
    return jsonify(
        {
            "patient": patient,
            "access_allowed": allowed,
            "consent_status": status_label,
            "consent": consent_row,
        }
    )


@patients_bp.route("/<string:patient_id>/history", methods=["GET"])
@login_required
def get_medical_history(user, patient_id):
    """
    MAIN MODULE: Full chronological Medical History using SQL JOINs.
    Strictly enforces consent for doctors (logs every allowed & denied access).
    Supports query filters: start_date, end_date, hospital_id, diagnosis.
    """
    pid = patient_id.strip().upper()
    patient = db.fetch_one(
        """
        SELECT p.patient_id, p.full_name, p.dob, p.age, p.gender, p.phone,
               p.address, p.emergency_contact, p.blood_group, p.registered_hospital_id,
               p.created_at, h.name AS registered_hospital
        FROM Patients p
        LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
        WHERE UPPER(p.patient_id) = %s
        LIMIT 1
        """,
        (pid,),
    )
    if not patient:
        return jsonify({"error": f"Patient ID '{pid}' not found."}), 404

    pid = patient["patient_id"]
    allowed, status_label, consent_row = can_view_patient_full_record(user, pid)

    if not allowed:
        log_action(
            action_type="record_denied",
            status="denied",
            user=user,
            patient_id=pid,
            reason=f"Record access blocked — consent status: {status_label}",
        )
        return (
            jsonify(
                {
                    "error": "Access denied. This hospital does not have active patient consent to view the full medical record.",
                    "consent_required": True,
                    "consent_status": status_label,
                    "consent": consent_row,
                    "patient_basic": {
                        "patient_id": patient["patient_id"],
                        "full_name": patient["full_name"],
                        "age": patient["age"],
                        "gender": patient["gender"],
                        "registered_hospital": patient["registered_hospital"],
                    },
                }
            ),
            403,
        )

    # Read optional filters
    start_date = (request.args.get("start_date") or "").strip()
    end_date = (request.args.get("end_date") or "").strip()
    hospital_id = (request.args.get("hospital_id") or "").strip()
    diagnosis_filter = (request.args.get("diagnosis") or "").strip()

    # Build parameterized WHERE clauses for visits & diagnoses
    visit_clauses = ["v.patient_id = %s"]
    visit_params = [pid]

    if start_date:
        visit_clauses.append("DATE(v.visit_date) >= %s")
        visit_params.append(start_date)
    if end_date:
        visit_clauses.append("DATE(v.visit_date) <= %s")
        visit_params.append(end_date)
    if hospital_id:
        visit_clauses.append("v.hospital_id = %s")
        visit_params.append(int(hospital_id))
    if diagnosis_filter:
        visit_clauses.append("d.diagnosis_name LIKE %s")
        visit_params.append(f"%{diagnosis_filter}%")

    visit_where = " AND ".join(visit_clauses)

    # Visits + Diagnoses + Doctor + Hospital via SQL JOIN
    visits = db.fetch_all(
        f"""
        SELECT v.visit_id, v.patient_id, v.visit_date, v.symptoms, v.treatment,
               v.notes, v.is_critical, v.sync_status, v.transaction_id, v.source,
               h.hospital_id, h.name AS hospital_name, h.hospital_type,
               doc.doctor_id, doc.full_name AS doctor_name, doc.specialization,
               d.diagnosis_id, d.diagnosis_name, d.icd_code, d.severity,
               d.description AS diagnosis_description, d.is_chronic
        FROM Visits v
        INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
        INNER JOIN Doctors doc ON v.doctor_id = doc.doctor_id
        LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id
        WHERE {visit_where}
        ORDER BY v.visit_date DESC, v.visit_id DESC
        """,
        tuple(visit_params),
    )

    # Prescriptions with nested medicines
    rx_clauses = ["pr.patient_id = %s"]
    rx_params = [pid]
    if start_date:
        rx_clauses.append("DATE(pr.prescribed_date) >= %s")
        rx_params.append(start_date)
    if end_date:
        rx_clauses.append("DATE(pr.prescribed_date) <= %s")
        rx_params.append(end_date)
    if hospital_id:
        rx_clauses.append("pr.hospital_id = %s")
        rx_params.append(int(hospital_id))

    prescriptions = db.fetch_all(
        f"""
        SELECT pr.prescription_id, pr.visit_id, pr.prescribed_date, pr.created_at,
               pr.allergy_warning_acknowledged, pr.allergy_warning_notes, pr.instructions,
               CASE WHEN pr.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR) THEN 1 ELSE 0 END AS is_new,
               doc.full_name AS doctor_name, h.name AS hospital_name,
               v.source AS visit_source
        FROM Prescriptions pr
        INNER JOIN Doctors doc ON pr.doctor_id = doc.doctor_id
        INNER JOIN Hospitals h ON pr.hospital_id = h.hospital_id
        LEFT JOIN Visits v ON pr.visit_id = v.visit_id
        WHERE {' AND '.join(rx_clauses)}
        ORDER BY pr.prescribed_date DESC, pr.prescription_id DESC
        """,
        tuple(rx_params),
    )

    if prescriptions:
        rx_ids = [p["prescription_id"] for p in prescriptions]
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
        for p in prescriptions:
            p["medicines"] = med_map.get(p["prescription_id"], [])

    # Allergies
    allergies = db.fetch_all(
        """
        SELECT allergy_id, allergen, reaction, severity, recorded_at
        FROM Allergies
        WHERE patient_id = %s
        ORDER BY FIELD(severity, 'life-threatening', 'severe', 'moderate', 'mild'), recorded_at DESC
        """,
        (pid,),
    )

    # Lab reports
    lab_clauses = ["lr.patient_id = %s"]
    lab_params = [pid]
    if start_date:
        lab_clauses.append("lr.report_date >= %s")
        lab_params.append(start_date)
    if end_date:
        lab_clauses.append("lr.report_date <= %s")
        lab_params.append(end_date)
    if hospital_id:
        lab_clauses.append("lr.hospital_id = %s")
        lab_params.append(int(hospital_id))

    lab_reports = db.fetch_all(
        f"""
        SELECT lr.report_id, lr.visit_id, lr.test_name, lr.result_value, lr.unit,
               lr.normal_range, lr.is_abnormal, lr.report_date, lr.notes,
               h.name AS hospital_name, doc.full_name AS verified_by_doctor
        FROM Lab_Reports lr
        INNER JOIN Hospitals h ON lr.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON lr.verified_by_doctor_id = doc.doctor_id
        WHERE {' AND '.join(lab_clauses)}
        ORDER BY lr.report_date DESC, lr.report_id DESC
        """,
        tuple(lab_params),
    )

    # Uploaded documents
    documents = db.fetch_all(
        """
        SELECT ud.document_id, ud.visit_id, ud.original_filename, ud.mime_type,
               ud.file_size_bytes, ud.verification_status, ud.ocr_raw_text,
               ud.uploaded_at, ud.verified_at,
               h.name AS hospital_name, doc.full_name AS verified_by_doctor
        FROM Uploaded_Documents ud
        LEFT JOIN Hospitals h ON ud.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON ud.verified_by_doctor_id = doc.doctor_id
        WHERE ud.patient_id = %s
        ORDER BY ud.uploaded_at DESC
        """,
        (pid,),
    )

    # Log doctor/admin record views and notify the patient automatically
    if user["role"] in ("doctor", "admin"):
        actor_label = user.get("doctor_name") or user.get("username")
        hosp_label = user.get("doctor_hospital_name") or "Administration"
        log_action(
            action_type="record_view",
            status="success",
            user=user,
            patient_id=pid,
            is_patient_notified=True,
            reason=f"{actor_label} ({hosp_label}) viewed patient medical record",
        )

    # Return recent doctor/system access logs for this patient
    access_logs = db.fetch_all(
        """
        SELECT l.log_id, l.action_type, l.status, l.is_emergency,
               l.is_patient_notified, l.patient_notified_read, l.reason, l.created_at,
               h.name AS hospital_name, doc.full_name AS doctor_name,
               u.username, u.role
        FROM Access_Logs l
        LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
        LEFT JOIN Users u ON l.user_id = u.user_id
        WHERE l.patient_id = %s
        ORDER BY l.created_at DESC, l.log_id DESC
        LIMIT 50
        """,
        (pid,),
    )

    return jsonify(
        {
            "patient": patient,
            "access_type": status_label,
            "consent": consent_row,
            "visits": visits,
            "prescriptions": prescriptions,
            "allergies": allergies,
            "lab_reports": lab_reports,
            "documents": documents,
            "access_logs": access_logs,
        }
    )


@patients_bp.route("/<string:patient_id>/allergies", methods=["GET", "POST"])
@login_required
def patient_allergies(user, patient_id):
    pid = patient_id.strip().upper()
    if request.method == "GET":
        allowed, status_label, _ = can_view_patient_full_record(user, pid)
        if not allowed:
            return jsonify({"error": f"Consent required ({status_label})."}), 403
        rows = db.fetch_all(
            "SELECT * FROM Allergies WHERE patient_id = %s ORDER BY recorded_at DESC",
            (pid,),
        )
        return jsonify({"allergies": rows})

    if user["role"] not in ("doctor", "admin"):
        return jsonify({"error": "Only doctors or admins can record allergies."}), 403

    data = request.get_json(silent=True) or {}
    allergen = (data.get("allergen") or "").strip()
    reaction = (data.get("reaction") or "").strip()
    severity = (data.get("severity") or "moderate").strip()

    if len(allergen) < 2:
        return jsonify({"error": "Allergen name is required."}), 400
    if severity not in ("mild", "moderate", "severe", "life-threatening"):
        return jsonify({"error": "Invalid severity level."}), 400

    try:
        allergy_id = db.execute(
            """
            INSERT INTO Allergies (patient_id, allergen, reaction, severity)
            VALUES (%s, %s, %s, %s)
            """,
            (pid, allergen, reaction or None, severity),
        )
    except Exception as exc:
        if "Duplicate entry" in str(exc):
            return jsonify({"error": f"Allergy '{allergen}' is already recorded for this patient."}), 409
        return jsonify({"error": str(exc)}), 500

    log_action(
        "allergy_add",
        user=user,
        patient_id=pid,
        is_patient_notified=True,
        reason=f"Added allergy: {allergen} ({severity})",
    )
    return jsonify({"message": "Allergy recorded.", "allergy_id": allergy_id}), 201


@patients_bp.route("/<string:patient_id>/lab-reports", methods=["POST"])
@roles_required("doctor", "admin")
def add_lab_report(user, patient_id):
    pid = patient_id.strip().upper()
    data = request.get_json(silent=True) or {}
    test_name = (data.get("test_name") or "").strip()
    result_value = (data.get("result_value") or "").strip()
    unit = (data.get("unit") or "").strip()
    normal_range = (data.get("normal_range") or "").strip()
    is_abnormal = 1 if data.get("is_abnormal") else 0
    report_date = (data.get("report_date") or date.today().isoformat()).strip()
    visit_id = data.get("visit_id") or None
    hospital_id = data.get("hospital_id") or user.get("doctor_hospital_id")
    notes = (data.get("notes") or "").strip()

    if not test_name or not result_value or not hospital_id:
        return jsonify({"error": "Test name, result value, and hospital are required."}), 400

    report_id = db.execute(
        """
        INSERT INTO Lab_Reports (
            patient_id, visit_id, hospital_id, test_name, result_value,
            unit, normal_range, is_abnormal, report_date, verified_by_doctor_id, notes
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            pid,
            int(visit_id) if visit_id else None,
            int(hospital_id),
            test_name,
            result_value,
            unit or None,
            normal_range or None,
            is_abnormal,
            report_date,
            user.get("doctor_id"),
            notes or None,
        ),
    )
    log_action(
        "lab_report_add",
        user=user,
        patient_id=pid,
        is_patient_notified=True,
        reason=f"Added lab report: {test_name}",
    )
    return jsonify({"message": "Lab report added.", "report_id": report_id}), 201


@patients_bp.route("/notifications", methods=["GET"])
@roles_required("patient")
def get_patient_notifications(user):
    """Fetch in-app notifications for doctor record accesses, new prescriptions, and emergencies."""
    pid = user.get("patient_id")
    if not pid:
        return jsonify({"notifications": [], "unread_count": 0})
    rows = db.fetch_all(
        """
        SELECT l.log_id, l.action_type, l.status, l.is_emergency,
               l.is_patient_notified, l.patient_notified_read, l.reason, l.created_at,
               h.name AS hospital_name, doc.full_name AS doctor_name
        FROM Access_Logs l
        LEFT JOIN Hospitals h ON l.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON l.doctor_id = doc.doctor_id
        WHERE l.patient_id = %s
          AND (
            l.is_patient_notified = 1
            OR l.is_emergency = 1
            OR l.action_type IN (
              'record_view', 'prescription_create', 'ocr_upload', 'ocr_verify',
              'visit_create', 'allergy_add', 'lab_report_add', 'consent_request'
            )
          )
        ORDER BY l.created_at DESC, l.log_id DESC
        LIMIT 50
        """,
        (pid,),
    )
    unread = sum(1 for r in rows if not r["patient_notified_read"] and (r["is_patient_notified"] or r["is_emergency"]))
    return jsonify({"notifications": rows, "unread_count": unread})


@patients_bp.route("/notifications/mark-read", methods=["POST"])
@roles_required("patient")
def mark_notifications_read(user):
    pid = user.get("patient_id")
    if pid:
        db.execute(
            "UPDATE Access_Logs SET patient_notified_read = 1 WHERE patient_id = %s AND is_patient_notified = 1",
            (pid,),
            return_lastrowid=False,
        )
    return jsonify({"message": "Notifications marked as read."})

