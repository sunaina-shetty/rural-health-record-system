"""
routes/sync.py
Offline Mode & Synchronization API.
  - GET /api/sync/ping  -> lightweight health/connectivity check for the React app.
  - POST /api/sync/visits -> accepts offline-queued visits from localStorage, validates
    them, rejects duplicates via unique transaction_id, inserts Visits + Diagnoses
    inside a single MySQL transaction, and returns per-record results (synced / duplicate / failed).
"""
from datetime import datetime
from flask import Blueprint, jsonify, request

import db
from services.access_control import roles_required
from services.audit_log import log_action
from services.duplicate_check import find_visit_by_transaction_id

sync_bp = Blueprint("sync", __name__, url_prefix="/api/sync")


@sync_bp.route("/ping", methods=["GET"])
def ping():
    """Lightweight connectivity + DB check used by frontend offline detector."""
    try:
        db.fetch_one("SELECT 1 AS ok")
        return jsonify({"online": True, "database": "connected", "server_time": datetime.now().isoformat()})
    except Exception as exc:
        return jsonify({"online": True, "database": "error", "error": str(exc)}), 503


@sync_bp.route("/visits", methods=["POST"])
@roles_required("doctor", "admin")
def sync_offline_visits(user):
    """
    Validate and sync queued offline visits into MySQL.
    Each record must include a unique client transaction_id.
    Duplicates are rejected cleanly so retries are completely idempotent.
    """
    data = request.get_json(silent=True) or {}
    records = data.get("visits") or []
    if not isinstance(records, list) or len(records) == 0:
        return jsonify({"error": "Provide a non-empty list of offline visit records to sync."}), 400

    results = []
    synced_count = 0
    duplicate_count = 0
    failed_count = 0

    for item in records:
        txn_id = (item.get("transaction_id") or "").strip()
        patient_id = (item.get("patient_id") or "").strip().upper()
        symptoms = (item.get("symptoms") or "").strip()
        diagnosis_name = (item.get("diagnosis_name") or "").strip()
        treatment = (item.get("treatment") or "").strip()
        notes = (item.get("notes") or "").strip()
        severity = (item.get("severity") or "moderate").strip()
        visit_date = (item.get("visit_date") or datetime.now().strftime("%Y-%m-%d %H:%M:%S")).strip()
        if len(visit_date) == 10:
            visit_date = f"{visit_date} 09:00:00"
        elif "T" in visit_date:
            visit_date = visit_date.replace("T", " ")
            if len(visit_date) == 16:
                visit_date = f"{visit_date}:00"

        doctor_id = item.get("doctor_id") or user.get("doctor_id")
        hospital_id = item.get("hospital_id") or user.get("doctor_hospital_id")

        if not txn_id:
            failed_count += 1
            results.append({"transaction_id": txn_id, "status": "failed", "message": "Missing transaction_id."})
            continue

        # Duplicate check by transaction_id
        existing = find_visit_by_transaction_id(txn_id)
        if existing:
            duplicate_count += 1
            results.append(
                {
                    "transaction_id": txn_id,
                    "status": "duplicate",
                    "visit_id": existing["visit_id"],
                    "message": f"Rejected duplicate: already synced as Visit #{existing['visit_id']}.",
                }
            )
            continue

        if not patient_id or not symptoms or not diagnosis_name or not doctor_id or not hospital_id:
            failed_count += 1
            results.append(
                {
                    "transaction_id": txn_id,
                    "status": "failed",
                    "message": "Missing required fields (patient_id, doctor, hospital, symptoms, diagnosis).",
                }
            )
            continue

        patient = db.fetch_one("SELECT patient_id FROM Patients WHERE patient_id = %s", (patient_id,))
        if not patient:
            failed_count += 1
            results.append(
                {
                    "transaction_id": txn_id,
                    "status": "failed",
                    "message": f"Patient ID '{patient_id}' does not exist in MySQL.",
                }
            )
            continue

        if severity not in ("mild", "moderate", "severe", "critical"):
            severity = "moderate"

        try:
            with db.transaction() as (conn, cursor):
                cursor.execute(
                    """
                    INSERT INTO Visits (
                        patient_id, doctor_id, hospital_id, visit_date, symptoms,
                        treatment, notes, is_critical, sync_status, transaction_id, source
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'synced', %s, 'offline_sync')
                    """,
                    (
                        patient_id,
                        int(doctor_id),
                        int(hospital_id),
                        visit_date,
                        symptoms,
                        treatment or None,
                        notes or None,
                        1 if severity == "critical" else 0,
                        txn_id,
                    ),
                )
                visit_id = cursor.lastrowid
                cursor.execute(
                    """
                    INSERT INTO Diagnoses (
                        visit_id, patient_id, diagnosis_name, severity, description, diagnosed_at
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (visit_id, patient_id, diagnosis_name, severity, "Synced from offline mode", visit_date),
                )

            synced_count += 1
            log_action(
                action_type="offline_sync",
                status="success",
                user=user,
                hospital_id=int(hospital_id),
                patient_id=patient_id,
                reason=f"Synced offline visit {txn_id} as Visit #{visit_id}",
            )
            results.append(
                {
                    "transaction_id": txn_id,
                    "status": "synced",
                    "visit_id": visit_id,
                    "message": f"Synchronized as Visit #{visit_id}.",
                }
            )
        except Exception as exc:
            failed_count += 1
            log_action(
                action_type="offline_sync",
                status="failed",
                user=user,
                patient_id=patient_id,
                reason=f"Failed sync for {txn_id}: {exc}",
            )
            results.append({"transaction_id": txn_id, "status": "failed", "message": str(exc)})

    return jsonify(
        {
            "summary": {
                "synced": synced_count,
                "duplicates_rejected": duplicate_count,
                "failed": failed_count,
            },
            "results": results,
        }
    )


@sync_bp.route("/history", methods=["GET"])
@roles_required("doctor", "admin")
def synced_history(user):
    """Return offline-synced visits stored in MySQL."""
    if user["role"] == "doctor":
        rows = db.fetch_all(
            """
            SELECT v.visit_id, v.transaction_id, v.patient_id, p.full_name AS patient_name,
                   v.visit_date, v.sync_status, d.diagnosis_name, h.name AS hospital_name,
                   v.created_at
            FROM Visits v
            INNER JOIN Patients p ON v.patient_id = p.patient_id
            INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
            LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id
            WHERE v.source = 'offline_sync' AND v.hospital_id = %s
            ORDER BY v.created_at DESC
            LIMIT 50
            """,
            (user.get("doctor_hospital_id"),),
        )
    else:
        rows = db.fetch_all(
            """
            SELECT v.visit_id, v.transaction_id, v.patient_id, p.full_name AS patient_name,
                   v.visit_date, v.sync_status, d.diagnosis_name, h.name AS hospital_name,
                   v.created_at
            FROM Visits v
            INNER JOIN Patients p ON v.patient_id = p.patient_id
            INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
            LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id
            WHERE v.source = 'offline_sync'
            ORDER BY v.created_at DESC
            LIMIT 100
            """
        )
    return jsonify({"synced_visits": rows})

