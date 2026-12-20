"""
duplicate_check.py
Prevents duplicate patients, visits (by transaction_id), and uploaded files (by SHA-256 hash).
"""
import hashlib
import db


def normalize_text(value):
    return " ".join((value or "").strip().split()).lower()


def find_duplicate_patient(full_name, dob, phone):
    """Return existing patient row if (full_name, dob, phone) matches case-insensitively."""
    query = """
        SELECT patient_id, full_name, dob, phone, gender, blood_group
        FROM Patients
        WHERE LOWER(TRIM(full_name)) = %s
          AND dob = %s
          AND TRIM(phone) = %s
        LIMIT 1
    """
    return db.fetch_one(query, (normalize_text(full_name), dob, phone.strip()))


def generate_next_patient_id(cursor):
    """
    Generate the next sequential unique Patient ID (e.g., RHR-000006)
    inside an active transaction using FOR UPDATE locking to avoid races.
    """
    cursor.execute(
        """
        SELECT COALESCE(MAX(CAST(SUBSTRING(patient_id, 5) AS UNSIGNED)), 0) + 1 AS next_num
        FROM Patients
        WHERE patient_id REGEXP '^RHR-[0-9]+$'
        FOR UPDATE
        """
    )
    row = cursor.fetchone()
    next_num = int(row["next_num"]) if row and row.get("next_num") else 1
    return f"RHR-{next_num:06d}"


def find_visit_by_transaction_id(transaction_id):
    """Return existing visit row if client transaction_id was already saved."""
    if not transaction_id:
        return None
    return db.fetch_one(
        "SELECT visit_id, patient_id, visit_date, sync_status, transaction_id FROM Visits WHERE transaction_id = %s",
        (transaction_id.strip(),),
    )


def compute_sha256_bytes(data_bytes):
    """Compute SHA-256 hex digest for uploaded file content."""
    return hashlib.sha256(data_bytes).hexdigest()


def find_document_by_hash(file_hash):
    """Return existing uploaded document row if SHA-256 hash matches."""
    return db.fetch_one(
        """
        SELECT document_id, patient_id, original_filename, uploaded_at, verification_status
        FROM Uploaded_Documents
        WHERE file_hash = %s
        LIMIT 1
        """,
        (file_hash,),
    )

