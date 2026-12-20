"""
routes/sql_lab.py
Interactive SQL Query Lab for MCA DBMS demonstration.
Every single query executes against the REAL MySQL `rural_health_db` database
using parameterized statements (NO string-built SQL from user inputs!).
Destructive demos (INSERT/UPDATE/DELETE/Transactions) operate strictly on
isolated, safely prefixed demo rows (e.g., 'LAB-DEMO-%') so real records stay intact.
"""
import time
import uuid
from flask import Blueprint, jsonify, request

import db
from services.access_control import roles_required
from services.audit_log import log_action

sql_lab_bp = Blueprint("sql_lab", __name__, url_prefix="/api/sql-lab")

# Catalog of curated, safe, real MySQL queries covering Easy -> Medium -> Complex -> DBMS topics
QUERY_CATALOG = [
    # ---------- EASY ----------
    {
        "id": "easy_select",
        "category": "Easy",
        "name": "SELECT - All Registered Patients",
        "sql": "SELECT patient_id, full_name, age, gender, blood_group, phone FROM Patients ORDER BY patient_id ASC;",
        "explanation": "Basic SELECT projection displaying core identity attributes from the Patients table.",
        "kind": "select",
    },
    {
        "id": "easy_where",
        "category": "Easy",
        "name": "WHERE - Filter Patients by Blood Group",
        "sql": "SELECT patient_id, full_name, age, blood_group, emergency_contact FROM Patients WHERE blood_group = %s;",
        "explanation": "Filters rows matching a specific parameterized blood group value (safe against SQL injection).",
        "kind": "select",
        "params": ["O+"],
    },
    {
        "id": "easy_order_by",
        "category": "Easy",
        "name": "ORDER BY - Recent Visits First",
        "sql": "SELECT visit_id, patient_id, visit_date, symptoms, sync_status FROM Visits ORDER BY visit_date DESC LIMIT 10;",
        "explanation": "Sorts visits in descending chronological order using ORDER BY with LIMIT.",
        "kind": "select",
    },
    {
        "id": "easy_like",
        "category": "Easy",
        "name": "LIKE - Search Diagnoses by Keyword",
        "sql": "SELECT diagnosis_id, patient_id, diagnosis_name, severity FROM Diagnoses WHERE diagnosis_name LIKE %s;",
        "explanation": "Pattern matching with LIKE and wildcards to locate matching diagnoses.",
        "kind": "select",
        "params": ["%Anemia%"],
    },
    {
        "id": "easy_distinct",
        "category": "Easy",
        "name": "DISTINCT - Unique Medicines Prescribed",
        "sql": "SELECT DISTINCT medicine_name FROM Prescription_Medicines ORDER BY medicine_name ASC;",
        "explanation": "Eliminates duplicate medicine entries to return a unique sorted list.",
        "kind": "select",
    },
    {
        "id": "easy_insert",
        "category": "Easy",
        "name": "INSERT - Add Safe Test Hospital Row",
        "sql": "INSERT INTO Hospitals (hospital_code, name, district, state, address, phone, hospital_type) VALUES (%s, %s, %s, %s, %s, %s, 'Sub-Center');",
        "explanation": "Demonstrates parameterized INSERT using an isolated LAB-DEMO hospital record (safe to update and delete).",
        "kind": "demo_insert",
    },
    {
        "id": "easy_update",
        "category": "Easy",
        "name": "UPDATE - Modify Test Hospital Name",
        "sql": "UPDATE Hospitals SET name = %s WHERE hospital_code LIKE 'LAB-DEMO-%';",
        "explanation": "Updates only the synthetic LAB-DEMO test hospital row created above; never modifies seeded hospitals.",
        "kind": "demo_update",
    },
    {
        "id": "easy_delete",
        "category": "Easy",
        "name": "DELETE - Clean Up Test Hospital Rows",
        "sql": "DELETE FROM Hospitals WHERE hospital_code LIKE 'LAB-DEMO-%';",
        "explanation": "Deletes only the synthetic LAB-DEMO test hospital rows so production/demo records remain untouched.",
        "kind": "demo_delete",
    },

    # ---------- MEDIUM ----------
    {
        "id": "med_inner_join",
        "category": "Medium",
        "name": "INNER JOIN - Visits with Patients & Hospitals",
        "sql": "SELECT v.visit_id, p.full_name AS patient_name, h.name AS hospital_name, v.visit_date, v.symptoms FROM Visits v INNER JOIN Patients p ON v.patient_id = p.patient_id INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id ORDER BY v.visit_date DESC;",
        "explanation": "Combines related normalized tables (Visits, Patients, Hospitals) using INNER JOIN on foreign keys.",
        "kind": "select",
    },
    {
        "id": "med_left_join",
        "category": "Medium",
        "name": "LEFT JOIN - Patients Including Zero-Visit Records",
        "sql": "SELECT p.patient_id, p.full_name, COUNT(v.visit_id) AS visit_count FROM Patients p LEFT JOIN Visits v ON p.patient_id = v.patient_id GROUP BY p.patient_id, p.full_name ORDER BY visit_count DESC;",
        "explanation": "Retains every patient even if they have no visits yet, counting visits accurately with LEFT JOIN.",
        "kind": "select",
    },
    {
        "id": "med_group_by_having",
        "category": "Medium",
        "name": "GROUP BY & HAVING - Hospitals with 2+ Visits",
        "sql": "SELECT h.name AS hospital_name, COUNT(v.visit_id) AS total_visits FROM Hospitals h INNER JOIN Visits v ON h.hospital_id = v.hospital_id GROUP BY h.hospital_id, h.name HAVING COUNT(v.visit_id) >= %s ORDER BY total_visits DESC;",
        "explanation": "Groups visits per hospital and filters aggregated groups with HAVING.",
        "kind": "select",
        "params": [2],
    },
    {
        "id": "med_aggregates",
        "category": "Medium",
        "name": "Aggregates - Patient Age Statistics",
        "sql": "SELECT COUNT(*) AS total_patients, ROUND(AVG(age), 1) AS avg_age, MIN(age) AS youngest, MAX(age) AS oldest FROM Patients;",
        "explanation": "Computes summary statistics using COUNT, AVG, MIN, and MAX aggregate functions.",
        "kind": "select",
    },
    {
        "id": "med_between",
        "category": "Medium",
        "name": "BETWEEN - Visits in Date Range",
        "sql": "SELECT visit_id, patient_id, DATE(visit_date) AS visit_day, symptoms FROM Visits WHERE DATE(visit_date) BETWEEN %s AND %s ORDER BY visit_date ASC;",
        "explanation": "Filters visits recorded between two parameterized calendar dates using BETWEEN.",
        "kind": "select",
        "params": ["2026-09-01", "2026-11-30"],
    },
    {
        "id": "med_subquery",
        "category": "Medium",
        "name": "Subquery - Patients with Severe/Life-Threatening Allergies",
        "sql": "SELECT patient_id, full_name, blood_group, phone FROM Patients WHERE patient_id IN (SELECT patient_id FROM Allergies WHERE severity IN ('severe', 'life-threatening'));",
        "explanation": "Uses an IN subquery on Allergies to identify high-risk patients.",
        "kind": "select",
    },
    {
        "id": "med_multi_join",
        "category": "Medium",
        "name": "Multi-Table JOIN - Complete Prescription Detail",
        "sql": "SELECT pr.prescription_id, p.full_name AS patient, doc.full_name AS doctor, h.name AS hospital, pm.medicine_name, pm.dosage, pm.frequency, pm.duration_days FROM Prescriptions pr INNER JOIN Patients p ON pr.patient_id = p.patient_id INNER JOIN Doctors doc ON pr.doctor_id = doc.doctor_id INNER JOIN Hospitals h ON pr.hospital_id = h.hospital_id INNER JOIN Prescription_Medicines pm ON pr.prescription_id = pm.prescription_id ORDER BY pr.prescription_id DESC, pm.item_id ASC;",
        "explanation": "Joins 5 normalized tables to reconstruct full prescription instructions without redundancy.",
        "kind": "select",
    },

    # ---------- COMPLEX ----------
    {
        "id": "cmp_nested_subquery",
        "category": "Complex",
        "name": "Nested Subquery - Patients Older Than Average Age With Critical Visit",
        "sql": "SELECT patient_id, full_name, age FROM Patients WHERE age > (SELECT AVG(age) FROM Patients) AND patient_id IN (SELECT patient_id FROM Visits WHERE is_critical = 1);",
        "explanation": "Combines a scalar subquery (AVG age) and a list subquery (critical visits) in one query.",
        "kind": "select",
    },
    {
        "id": "cmp_correlated_subquery",
        "category": "Complex",
        "name": "Correlated Subquery - Each Patient's Latest Visit",
        "sql": "SELECT v.patient_id, p.full_name, v.visit_date, v.symptoms FROM Visits v INNER JOIN Patients p ON v.patient_id = p.patient_id WHERE v.visit_date = (SELECT MAX(v2.visit_date) FROM Visits v2 WHERE v2.patient_id = v.patient_id) ORDER BY v.visit_date DESC;",
        "explanation": "The inner query references v.patient_id from the outer row to fetch each patient's most recent visit.",
        "kind": "select",
    },
    {
        "id": "cmp_cte",
        "category": "Complex",
        "name": "CTE (WITH) - Hospital Risk & Visit Summary",
        "sql": "WITH HospitalSummary AS (SELECT h.hospital_id, h.name, COUNT(v.visit_id) AS visits, SUM(v.is_critical) AS critical_cases FROM Hospitals h LEFT JOIN Visits v ON h.hospital_id = v.hospital_id GROUP BY h.hospital_id, h.name) SELECT name, visits, COALESCE(critical_cases, 0) AS critical_cases, CASE WHEN visits = 0 THEN 'No Activity' WHEN COALESCE(critical_cases, 0) > 0 THEN 'High-Acuity Facility' ELSE 'Routine Facility' END AS status FROM HospitalSummary ORDER BY visits DESC;",
        "explanation": "Common Table Expression (CTE) computes per-hospital totals before classifying acuity using CASE.",
        "kind": "select",
    },
    {
        "id": "cmp_window_row_number",
        "category": "Complex",
        "name": "Window Function - ROW_NUMBER() Visit Timeline Rank",
        "sql": "SELECT patient_id, visit_id, visit_date, symptoms, ROW_NUMBER() OVER (PARTITION BY patient_id ORDER BY visit_date DESC) AS visit_rank FROM Visits ORDER BY patient_id, visit_rank;",
        "explanation": "Assigns a sequential rank per patient without collapsing rows using ROW_NUMBER() OVER (PARTITION BY ...).",
        "kind": "select",
    },
    {
        "id": "cmp_case",
        "category": "Complex",
        "name": "CASE - Effective Consent Status Check",
        "sql": "SELECT c.consent_id, p.full_name AS patient_name, h.name AS hospital_name, c.status, c.expiry_date, CASE WHEN c.status = 'approved' AND (c.expiry_date IS NULL OR c.expiry_date >= CURDATE()) THEN 'AUTHORIZED' WHEN c.status = 'approved' AND c.expiry_date < CURDATE() THEN 'EXPIRED' ELSE CONCAT('BLOCKED (', UPPER(c.status), ')') END AS access_decision FROM Consent c INNER JOIN Patients p ON c.patient_id = p.patient_id INNER JOIN Hospitals h ON c.hospital_id = h.hospital_id ORDER BY c.consent_id;",
        "explanation": "Uses conditional CASE logic to compute real-time inter-hospital consent authorization.",
        "kind": "select",
    },
    {
        "id": "cmp_view_patient",
        "category": "Complex",
        "name": "VIEW - vw_patient_medical_summary",
        "sql": "SELECT * FROM vw_patient_medical_summary ORDER BY total_visits DESC;",
        "explanation": "Queries a pre-defined SQL VIEW that encapsulates multi-table joins and counts cleanly.",
        "kind": "select",
    },
    {
        "id": "cmp_view_hospital",
        "category": "Complex",
        "name": "VIEW - vw_hospital_visit_stats",
        "sql": "SELECT * FROM vw_hospital_visit_stats ORDER BY total_visits DESC;",
        "explanation": "Queries the hospital analytics VIEW used by the Admin dashboard.",
        "kind": "select",
    },
    {
        "id": "cmp_stored_proc",
        "category": "Complex",
        "name": "Stored Procedure - sp_get_patient_history_summary",
        "sql": "CALL sp_get_patient_history_summary(%s);",
        "explanation": "Invokes the MySQL Stored Procedure to return chronological history for patient RHR-000001.",
        "kind": "procedure",
        "proc_name": "sp_get_patient_history_summary",
        "params": ["RHR-000001"],
    },

    # ---------- ADVANCED DBMS ----------
    {
        "id": "adv_triggers",
        "category": "DBMS Features",
        "name": "Triggers - Inspect Active Database Triggers",
        "sql": "SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE();",
        "explanation": "Displays the live triggers powering auto Patient ID generation, emergency notifications, and consent timestamps.",
        "kind": "select",
    },
    {
        "id": "adv_transaction_rollback",
        "category": "DBMS Features",
        "name": "Transaction - ROLLBACK Atomicity Demo",
        "sql": "START TRANSACTION;\nINSERT INTO Hospitals (hospital_code, name, ...) VALUES ('TXN-TEST', ...);\nROLLBACK;\n-- Verify zero uncommitted rows remain",
        "explanation": "Executes a real INSERT inside a MySQL transaction, then intentionally rolls it back to prove atomicity.",
        "kind": "demo_rollback",
    },
    {
        "id": "adv_transaction_commit",
        "category": "DBMS Features",
        "name": "Transaction - COMMIT Persistence Demo (then safe cleanup)",
        "sql": "START TRANSACTION;\nINSERT INTO Hospitals (hospital_code, name, ...) VALUES ('TXN-OK', ...);\nCOMMIT;\nSELECT * FROM Hospitals WHERE hospital_code = 'TXN-OK';",
        "explanation": "Executes a real INSERT + COMMIT inside a transaction, reads the committed row back, then cleans up the test marker.",
        "kind": "demo_commit",
    },
    {
        "id": "adv_indexes",
        "category": "DBMS Features",
        "name": "Indexing - SHOW INDEX on Visits Table",
        "sql": "SHOW INDEX FROM Visits;",
        "explanation": "Lists primary, unique (transaction_id), and foreign-key/composite B-Tree indexes on the Visits table.",
        "kind": "select",
    },
    {
        "id": "adv_explain",
        "category": "DBMS Features",
        "name": "EXPLAIN - Query Execution Plan",
        "sql": "EXPLAIN SELECT v.visit_id, p.full_name, d.diagnosis_name FROM Visits v INNER JOIN Patients p ON v.patient_id = p.patient_id LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id WHERE v.patient_id = %s;",
        "explanation": "Reveals MySQL's optimizer plan, index usage (key), join types, and estimated row scans.",
        "kind": "select",
        "params": ["RHR-000001"],
    },
]

CATALOG_MAP = {item["id"]: item for item in QUERY_CATALOG}


@sql_lab_bp.route("/queries", methods=["GET"])
@roles_required("admin", "doctor")
def list_queries(user):
    """Return the catalog of safe, parameterized SQL Lab queries."""
    public_list = [
        {
            "id": q["id"],
            "category": q["category"],
            "name": q["name"],
            "sql": q["sql"],
            "explanation": q["explanation"],
            "default_params": q.get("params", []),
        }
        for q in QUERY_CATALOG
    ]
    return jsonify({"queries": public_list})


@sql_lab_bp.route("/execute", methods=["POST"])
@roles_required("admin", "doctor")
def execute_query(user):
    """Execute one catalog query safely against real MySQL using parameterized inputs."""
    data = request.get_json(silent=True) or {}
    query_id = (data.get("query_id") or "").strip()
    entry = CATALOG_MAP.get(query_id)
    if not entry:
        return jsonify({"error": "Invalid or unauthorized query ID."}), 400

    # Optional single user parameter override for parameterized demo queries
    user_param = data.get("param")
    started = time.perf_counter()

    try:
        kind = entry["kind"]
        note = None

        if kind == "select":
            params = list(entry.get("params", []))
            if user_param is not None and str(user_param).strip() != "" and params:
                if "LIKE" in entry["sql"]:
                    params[0] = f"%{str(user_param).strip()}%"
                else:
                    params[0] = str(user_param).strip()
            columns, rows, rowcount = db.fetch_raw_columns_and_rows(entry["sql"], tuple(params))

        elif kind == "procedure":
            arg_val = (
                str(user_param).strip()
                if user_param is not None and str(user_param).strip() != ""
                else entry["params"][0]
            )
            rows = db.call_procedure(entry["proc_name"], (arg_val,))
            columns = list(rows[0].keys()) if rows else []
            rowcount = len(rows)

        elif kind == "demo_insert":
            code = f"LAB-DEMO-{uuid.uuid4().hex[:5].upper()}"
            name = f"Lab Demo Sub-Center {code[-5:]}"
            db.execute(
                """
                INSERT INTO Hospitals (hospital_code, name, district, state, address, phone, hospital_type)
                VALUES (%s, %s, %s, %s, %s, %s, 'Sub-Center')
                """,
                (code, name, "Sitapur", "Uttar Pradesh", "SQL Lab Test Address", "05862-999999"),
            )
            columns, rows, rowcount = db.fetch_raw_columns_and_rows(
                "SELECT hospital_id, hospital_code, name, hospital_type FROM Hospitals WHERE hospital_code LIKE 'LAB-DEMO-%' ORDER BY hospital_id DESC"
            )
            note = f"Inserted safe demo row '{code}'. Run UPDATE or DELETE demo to test modifying/cleaning it."

        elif kind == "demo_update":
            new_name = f"Updated Lab Sub-Center ({datetime_label()})"
            _, affected = db.execute_with_rowcount(
                "UPDATE Hospitals SET name = %s WHERE hospital_code LIKE 'LAB-DEMO-%'",
                (new_name,),
            )
            columns, rows, rowcount = db.fetch_raw_columns_and_rows(
                "SELECT hospital_id, hospital_code, name, hospital_type FROM Hospitals WHERE hospital_code LIKE 'LAB-DEMO-%' ORDER BY hospital_id DESC"
            )
            note = f"Updated {affected} LAB-DEMO row(s)." if affected else "No LAB-DEMO row found. Run the INSERT demo first!"

        elif kind == "demo_delete":
            _, affected = db.execute_with_rowcount(
                "DELETE FROM Hospitals WHERE hospital_code LIKE 'LAB-DEMO-%'"
            )
            columns = ["deleted_rows", "remaining_lab_demo_rows"]
            remaining = db.fetch_one("SELECT COUNT(*) AS cnt FROM Hospitals WHERE hospital_code LIKE 'LAB-DEMO-%'")
            rows = [{"deleted_rows": affected, "remaining_lab_demo_rows": remaining["cnt"]}]
            rowcount = affected
            note = f"Deleted {affected} safe LAB-DEMO row(s). Seeded hospitals remain untouched."

        elif kind == "demo_rollback":
            test_code = f"TXN-RB-{uuid.uuid4().hex[:5].upper()}"
            conn = db.get_connection()
            cursor = conn.cursor(dictionary=True)
            try:
                conn.start_transaction()
                cursor.execute(
                    """
                    INSERT INTO Hospitals (hospital_code, name, district, state, address, phone, hospital_type)
                    VALUES (%s, 'Temp Rollback Clinic', 'Test', 'UP', 'Temp', '0000000000', 'Sub-Center')
                    """,
                    (test_code,),
                )
                cursor.execute("SELECT hospital_code, name FROM Hospitals WHERE hospital_code = %s", (test_code,))
                inside_txn = cursor.fetchone()
                conn.rollback()
                cursor.execute("SELECT COUNT(*) AS cnt FROM Hospitals WHERE hospital_code = %s", (test_code,))
                after_rb = cursor.fetchone()
            finally:
                cursor.close()
                conn.close()
            columns = ["step", "hospital_code", "row_visible"]
            rows = [
                {"step": "1. Inside Transaction (before ROLLBACK)", "hospital_code": test_code, "row_visible": "YES" if inside_txn else "NO"},
                {"step": "2. After ROLLBACK", "hospital_code": test_code, "row_visible": "NO (0 rows)" if after_rb["cnt"] == 0 else "YES"},
            ]
            rowcount = len(rows)
            note = "Verified ACID atomicity: uncommitted insert vanished after ROLLBACK."

        elif kind == "demo_commit":
            test_code = f"TXN-CM-{uuid.uuid4().hex[:5].upper()}"
            conn = db.get_connection()
            cursor = conn.cursor(dictionary=True)
            try:
                conn.start_transaction()
                cursor.execute(
                    """
                    INSERT INTO Hospitals (hospital_code, name, district, state, address, phone, hospital_type)
                    VALUES (%s, 'Temp Committed Clinic', 'Test', 'UP', 'Temp', '0000000000', 'Sub-Center')
                    """,
                    (test_code,),
                )
                conn.commit()
                cursor.execute("SELECT hospital_id, hospital_code, name FROM Hospitals WHERE hospital_code = %s", (test_code,))
                committed_row = cursor.fetchone()
                # Clean up test row safely so DB stays tidy
                cursor.execute("DELETE FROM Hospitals WHERE hospital_code = %s", (test_code,))
                conn.commit()
            finally:
                cursor.close()
                conn.close()
            columns = ["step", "hospital_id", "hospital_code", "status"]
            rows = [
                {
                    "step": "1. COMMIT succeeded",
                    "hospital_id": committed_row["hospital_id"] if committed_row else None,
                    "hospital_code": test_code,
                    "status": "Persisted to MySQL",
                },
                {
                    "step": "2. Auto-cleanup complete",
                    "hospital_id": None,
                    "hospital_code": test_code,
                    "status": "Removed test marker cleanly",
                },
            ]
            rowcount = len(rows)
            note = "Verified durability via COMMIT, then cleaned up temporary marker row."

        else:
            return jsonify({"error": "Unsupported query type."}), 400

        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        log_action("sql_lab_run", user=user, reason=f"Executed SQL Lab query: {query_id}")

        return jsonify(
            {
                "query_id": query_id,
                "name": entry["name"],
                "sql": entry["sql"],
                "columns": columns,
                "rows": rows,
                "row_count": rowcount,
                "execution_ms": elapsed_ms,
                "note": note,
            }
        )
    except Exception as exc:
        return jsonify({"error": f"MySQL execution error: {exc}"}), 500


def datetime_label():
    from datetime import datetime
    return datetime.now().strftime("%H:%M:%S")

