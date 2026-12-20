"""
routes/ocr.py
OCR Document Upload & Verification Module.
  1. Upload image/scan linked to Patient ID.
  2. Compute SHA-256 hash to block duplicate uploads.
  3. Run Tesseract OCR and parse suggested fields (name, diagnosis, medicines, lab tests).
  4. Save document with verification_status='pending_review'. NEVER auto-trust OCR!
  5. Doctor edits and confirms -> atomically routes verified data into Visits, Diagnoses,
     Prescriptions/Prescription_Medicines, and Lab_Reports via foreign keys.
"""
import json
import os
import uuid
from datetime import datetime, date
from flask import Blueprint, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

import db
from config import Config
from services.access_control import login_required, roles_required
from services.allergy_check import check_patient_allergies
from services.audit_log import log_action
from services.duplicate_check import compute_sha256_bytes, find_document_by_hash
from services.ocr_parser import parse_medical_text, run_ocr

ocr_bp = Blueprint("ocr", __name__, url_prefix="/api/ocr")


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in Config.ALLOWED_EXTENSIONS


@ocr_bp.route("/documents", methods=["GET"])
@roles_required("doctor", "admin")
def list_documents(user):
    patient_id = (request.args.get("patient_id") or "").strip().upper()
    status_filter = (request.args.get("status") or "").strip()

    clauses = []
    params = []
    if patient_id:
        clauses.append("ud.patient_id = %s")
        params.append(patient_id)
    if status_filter in ("pending_review", "verified", "rejected"):
        clauses.append("ud.verification_status = %s")
        params.append(status_filter)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.fetch_all(
        f"""
        SELECT ud.document_id, ud.patient_id, p.full_name AS patient_name,
               ud.visit_id, ud.original_filename, ud.stored_filename,
               ud.mime_type, ud.file_size_bytes, ud.file_hash,
               ud.ocr_raw_text, ud.ocr_parsed_json, ud.verification_status,
               ud.uploaded_at, ud.verified_at,
               h.name AS hospital_name, doc.full_name AS verified_by_doctor
        FROM Uploaded_Documents ud
        INNER JOIN Patients p ON ud.patient_id = p.patient_id
        LEFT JOIN Hospitals h ON ud.hospital_id = h.hospital_id
        LEFT JOIN Doctors doc ON ud.verified_by_doctor_id = doc.doctor_id
        {where_sql}
        ORDER BY FIELD(ud.verification_status, 'pending_review', 'verified', 'rejected'), ud.uploaded_at DESC
        LIMIT 100
        """,
        tuple(params),
    )

    for r in rows:
        if isinstance(r.get("ocr_parsed_json"), str):
            try:
                r["ocr_parsed_json"] = json.loads(r["ocr_parsed_json"])
            except ValueError:
                pass
    return jsonify({"documents": rows})


@ocr_bp.route("/upload", methods=["POST"])
@roles_required("doctor", "admin")
def upload_and_ocr(user):
    patient_id = (request.form.get("patient_id") or "").strip().upper()
    if not patient_id:
        return jsonify({"error": "Patient ID is required."}), 400

    patient = db.fetch_one("SELECT patient_id, full_name FROM Patients WHERE patient_id = %s", (patient_id,))
    if not patient:
        return jsonify({"error": f"Patient ID '{patient_id}' not found."}), 404

    if "file" not in request.files:
        return jsonify({"error": "Please select an image file to upload."}), 400

    file = request.files["file"]
    if not file or not file.filename:
        return jsonify({"error": "No file selected."}), 400
    if not allowed_file(file.filename):
        return jsonify({"error": f"Unsupported file type. Allowed: {', '.join(sorted(Config.ALLOWED_EXTENSIONS))}"}), 400

    file_bytes = file.read()
    if not file_bytes:
        return jsonify({"error": "Uploaded file is empty."}), 400

    # SHA-256 duplicate check
    file_hash = compute_sha256_bytes(file_bytes)
    dup = find_document_by_hash(file_hash)
    if dup:
        log_action(
            "ocr_upload",
            status="denied",
            user=user,
            patient_id=patient_id,
            reason=f"Blocked duplicate upload (hash matches document #{dup['document_id']})",
        )
        return (
            jsonify(
                {
                    "error": f"Duplicate file blocked! This exact scan was already uploaded as document #{dup['document_id']} ({dup['original_filename']}) for patient {dup['patient_id']}.",
                    "duplicate_document": dup,
                }
            ),
            409,
        )

    os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)
    orig_name = secure_filename(file.filename) or "scan.png"
    ext = orig_name.rsplit(".", 1)[1].lower()
    stored_name = f"{patient_id}_{uuid.uuid4().hex[:12]}.{ext}"
    full_path = os.path.join(Config.UPLOAD_FOLDER, stored_name)

    with open(full_path, "wb") as f:
        f.write(file_bytes)

    # Run Tesseract OCR (catch errors gracefully so user can still enter manually)
    ocr_error = None
    try:
        raw_text = run_ocr(full_path)
        parsed = parse_medical_text(raw_text)
    except Exception as exc:
        raw_text = ""
        parsed = {"patient_name": "", "diagnosis": "", "medicines": [], "test_results": []}
        ocr_error = str(exc)

    document_id = db.execute(
        """
        INSERT INTO Uploaded_Documents (
            patient_id, uploaded_by_user_id, hospital_id,
            original_filename, stored_filename, file_path, mime_type,
            file_size_bytes, file_hash, ocr_raw_text, ocr_parsed_json,
            verification_status
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_review')
        """,
        (
            patient_id,
            user["user_id"],
            user.get("doctor_hospital_id"),
            orig_name,
            stored_name,
            full_path,
            file.mimetype or f"image/{ext}",
            len(file_bytes),
            file_hash,
            raw_text,
            json.dumps(parsed),
        ),
    )

    actor_label = user.get("doctor_name") or user.get("username")
    log_action(
        action_type="ocr_upload",
        status="success",
        user=user,
        patient_id=patient_id,
        is_patient_notified=True,
        reason=f"{actor_label} uploaded prescription scan '{orig_name}' for OCR review",
    )

    return (
        jsonify(
            {
                "message": "Document uploaded and processed with OCR. Review and confirm before saving to medical record.",
                "ocr_warning": ocr_error,
                "document": {
                    "document_id": document_id,
                    "patient_id": patient_id,
                    "patient_name": patient["full_name"],
                    "original_filename": orig_name,
                    "stored_filename": stored_name,
                    "file_hash": file_hash,
                    "ocr_raw_text": raw_text,
                    "ocr_parsed_json": parsed,
                    "verification_status": "pending_review",
                },
            }
        ),
        201,
    )


@ocr_bp.route("/documents/<int:document_id>/verify", methods=["POST"])
@roles_required("doctor", "admin")
def verify_and_route_ocr(user, document_id):
    """
    Doctor confirms/edits OCR fields. Routes verified data atomically into:
      - Visits (source='ocr')
      - Diagnoses
      - Prescriptions + Prescription_Medicines (if medicines provided)
      - Lab_Reports (if test results provided)
      - Uploaded_Documents (verification_status='verified', visit_id linked)
    """
    doc_row = db.fetch_one(
        "SELECT * FROM Uploaded_Documents WHERE document_id = %s", (document_id,)
    )
    if not doc_row:
        return jsonify({"error": "Document not found."}), 404
    if doc_row["verification_status"] == "verified":
        return jsonify({"error": "Document has already been verified and routed."}), 409

    data = request.get_json(silent=True) or {}
    action = (data.get("action") or "verify").strip().lower()

    if action == "reject":
        db.execute(
            """
            UPDATE Uploaded_Documents
            SET verification_status = 'rejected', verified_by_doctor_id = %s, verified_at = NOW()
            WHERE document_id = %s
            """,
            (user.get("doctor_id"), document_id),
            return_lastrowid=False,
        )
        log_action("ocr_reject", user=user, patient_id=doc_row["patient_id"], reason=f"Rejected OCR doc #{document_id}")
        return jsonify({"message": "Document marked as rejected."})

    # Verify & route (diagnosis defaults cleanly for prescription-only scans)
    edited_text = (data.get("ocr_raw_text") or doc_row["ocr_raw_text"] or "").strip()
    diagnosis_name = (data.get("diagnosis_name") or "Prescription Upload (OCR Verified)").strip()
    severity = (data.get("severity") or "mild").strip()
    symptoms = (data.get("symptoms") or "Uploaded via prescription OCR").strip()
    treatment = (data.get("treatment") or "").strip()
    medicines = data.get("medicines") or []
    test_results = data.get("test_results") or []
    instructions = (data.get("instructions") or "Verified from uploaded prescription scan").strip()
    allergy_confirmed = bool(data.get("allergy_warning_acknowledged", False))
    visit_date = (data.get("visit_date") or datetime.now().strftime("%Y-%m-%d %H:%M:%S")).strip()
    if len(visit_date) == 10:
        visit_date = f"{visit_date} {datetime.now().strftime('%H:%M:%S')}"

    hospital_id = user.get("doctor_hospital_id") or doc_row.get("hospital_id")
    doctor_id = user.get("doctor_id")
    if not doctor_id:
        fallback_doc = db.fetch_one("SELECT doctor_id, hospital_id FROM Doctors WHERE is_active = 1 LIMIT 1")
        if fallback_doc:
            doctor_id = fallback_doc["doctor_id"]
            hospital_id = hospital_id or fallback_doc["hospital_id"]

    if not hospital_id or not doctor_id:
        return jsonify({"error": "A doctor and hospital must be linked to verify OCR records."}), 400

    # Prepare normalized medicine list and check allergies before saving
    clean_meds = []
    for m in medicines:
        if isinstance(m, str) and m.strip():
            clean_meds.append({"medicine_name": m.strip()[:140], "dosage": "As per scan", "frequency": "As directed", "duration_days": 5})
        elif isinstance(m, dict) and (m.get("medicine_name") or "").strip():
            clean_meds.append(
                {
                    "medicine_name": m["medicine_name"].strip()[:140],
                    "dosage": (m.get("dosage") or "As per scan").strip()[:75],
                    "frequency": (m.get("frequency") or "As directed").strip()[:75],
                    "duration_days": max(1, int(m.get("duration_days") or 5)),
                }
            )

    warnings = check_patient_allergies(doc_row["patient_id"], clean_meds) if clean_meds else []
    if warnings and not allergy_confirmed:
        return (
            jsonify(
                {
                    "error": "Allergy conflict detected in prescription medicines! Please review and confirm before saving.",
                    "requires_allergy_confirmation": True,
                    "warnings": warnings,
                }
            ),
            409,
        )
    warning_summary = (
        "; ".join(f"{w['medicine_name']} vs {w['allergen']} ({w['severity']})" for w in warnings)
        if warnings
        else None
    )

    patient_id = doc_row["patient_id"]
    txn_id = f"OCR-DOC-{document_id}-{uuid.uuid4().hex[:8].upper()}"

    parsed_final = {
        "diagnosis": diagnosis_name,
        "medicines": medicines,
        "test_results": test_results,
    }

    try:
        with db.transaction() as (conn, cursor):
            # 1. Insert Visit
            cursor.execute(
                """
                INSERT INTO Visits (
                    patient_id, doctor_id, hospital_id, visit_date, symptoms,
                    treatment, notes, is_critical, sync_status, transaction_id, source
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'online', %s, 'ocr')
                """,
                (
                    patient_id,
                    int(doctor_id),
                    int(hospital_id),
                    visit_date,
                    symptoms,
                    treatment or None,
                    f"Verified from uploaded scan #{document_id} ({doc_row['original_filename']})",
                    1 if severity == "critical" else 0,
                    txn_id,
                ),
            )
            visit_id = cursor.lastrowid

            # 2. Insert Diagnosis
            cursor.execute(
                """
                INSERT INTO Diagnoses (
                    visit_id, patient_id, diagnosis_name, severity, description, diagnosed_at
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    visit_id,
                    patient_id,
                    diagnosis_name,
                    severity if severity in ("mild", "moderate", "severe", "critical") else "moderate",
                    f"Doctor-verified OCR extraction from document #{document_id}",
                    visit_date,
                ),
            )

            # 3. Insert NEW Prescription + Prescription_Medicines (never overwrites previous)
            rx_id = None
            if clean_meds:
                cursor.execute(
                    """
                    INSERT INTO Prescriptions (
                        visit_id, patient_id, doctor_id, hospital_id, prescribed_date,
                        allergy_warning_acknowledged, allergy_warning_notes, instructions
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        visit_id,
                        patient_id,
                        int(doctor_id),
                        int(hospital_id),
                        visit_date,
                        1 if warnings else 0,
                        warning_summary,
                        instructions,
                    ),
                )
                rx_id = cursor.lastrowid
                for m in clean_meds:
                    cursor.execute(
                        """
                        INSERT INTO Prescription_Medicines (prescription_id, medicine_name, dosage, frequency, duration_days)
                        VALUES (%s, %s, %s, %s, %s)
                        """,
                        (rx_id, m["medicine_name"], m["dosage"], m["frequency"], m["duration_days"]),
                    )

            # 4. Insert Lab_Reports for any verified test results
            labs_added = 0
            for t in test_results:
                if isinstance(t, dict) and (t.get("test_name") or "").strip() and (t.get("result_value") or "").strip():
                    cursor.execute(
                        """
                        INSERT INTO Lab_Reports (
                            patient_id, visit_id, hospital_id, test_name, result_value,
                            report_date, verified_by_doctor_id, notes
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        """,
                        (
                            patient_id,
                            visit_id,
                            int(hospital_id),
                            t["test_name"].strip()[:140],
                            t["result_value"].strip()[:115],
                            visit_date[:10] if len(visit_date) >= 10 else date.today().isoformat(),
                            int(doctor_id),
                            (t.get("notes") or "Verified from OCR scan")[:250],
                        ),
                    )
                    labs_added += 1

            # 5. Mark document verified and link to visit
            cursor.execute(
                """
                UPDATE Uploaded_Documents
                SET verification_status = 'verified',
                    visit_id = %s,
                    ocr_raw_text = %s,
                    ocr_parsed_json = %s,
                    verified_by_doctor_id = %s,
                    verified_at = NOW()
                WHERE document_id = %s
                """,
                (visit_id, edited_text, json.dumps(parsed_final), int(doctor_id), document_id),
            )
    except Exception as exc:
        return jsonify({"error": f"Failed to route verified OCR data (rolled back): {exc}"}), 500

    actor_label = user.get("doctor_name") or user.get("username")
    log_action(
        action_type="prescription_create" if rx_id else "ocr_verify",
        status="success",
        user=user,
        hospital_id=int(hospital_id),
        patient_id=patient_id,
        is_patient_notified=True,
        reason=(
            f"{actor_label} saved new Prescription #{rx_id} via OCR ({len(clean_meds)} medicine(s))"
            if rx_id
            else f"{actor_label} verified OCR scan #{document_id} ({diagnosis_name})"
        ),
    )

    return jsonify(
        {
            "message": f"OCR verified and routed to Visit #{visit_id} ({len(clean_meds)} medicine(s), {labs_added} lab report(s)).",
            "visit_id": visit_id,
            "prescription_id": rx_id,
            "lab_reports_added": labs_added,
        }
    )


@ocr_bp.route("/files/<int:document_id>", methods=["GET"])
@login_required
def serve_document_file(user, document_id):
    doc_row = db.fetch_one(
        "SELECT patient_id, stored_filename, original_filename FROM Uploaded_Documents WHERE document_id = %s",
        (document_id,),
    )
    if not doc_row:
        return jsonify({"error": "File not found."}), 404
    if user["role"] == "patient" and user.get("patient_id") != doc_row["patient_id"]:
        return jsonify({"error": "Access denied."}), 403
    return send_from_directory(Config.UPLOAD_FOLDER, doc_row["stored_filename"])

