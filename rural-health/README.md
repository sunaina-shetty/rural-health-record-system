# Unified Rural Health Record Management System (MCA DBMS Project)

A full-stack, MySQL-backed Electronic Health Record (EHR) platform designed for rural clinics (PHC, CHC, District Hospitals, and Sub-Centers). Built with **React (Vite) + plain CSS + JavaScript**, **Python Flask**, **MySQL 8.0 (`mysql-connector-python`)**, and **Tesseract OCR**.

---

## Required Data Flow Architecture

```
React Form → JavaScript (fetch) → Flask API → db.py → MySQL Database
```

1. **React Form (`frontend/src/pages/*.jsx`)**: Captures user input, performs client-side validation, and shows loading/error/toast feedback. (If offline during a visit entry, it saves to `localStorage` with a unique `transaction_id` until reconnected.)
2. **JavaScript `fetch` (`frontend/src/api/client.js`)**: Sends JSON or `FormData` requests to `/api/*` with `credentials: 'include'` so Flask session cookies are sent securely.
3. **Flask API (`backend/routes/*.py` + `backend/services/*.py`)**: Validates input again on the server, enforces role-based access control and inter-hospital consent, runs allergy checks / duplicate checks / Tesseract OCR, and records audit entries.
4. **`db.py` (`backend/db.py`)**: Manages a pooled `mysql-connector-python` connection pool and exposes safe parameterized helpers (`fetch_all`, `fetch_one`, `execute`, `call_procedure`, and the atomic `transaction()` context manager).
5. **MySQL Database (`rural_health_db`)**: Stores all 13 normalized (1NF/2NF/3NF) tables with foreign keys, unique constraints, indexes, triggers, views, and stored procedures.

---

## Project Structure

```text
rural-health/
├── backend/
│   ├── app.py                   # Flask app entry point & blueprint registration
│   ├── db.py                    # MySQL pool, helpers, transactions & --test script
│   ├── config.py                # Environment configuration loader
│   ├── .env.example             # Sample environment variables
│   ├── routes/                  # auth, patients, visits, prescriptions, ocr, consent, emergency, sync, admin, sql_lab
│   ├── services/                # duplicate_check, allergy_check, access_control, audit_log, ocr_parser
│   ├── uploads/                 # Stored scanned documents (SHA-256 deduplicated)
│   ├── schema.sql               # 13 tables + Views + Triggers + Stored Procedures
│   ├── seed.sql                 # Synthetic demo data (hospitals, doctors, patients, visits, admin)
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── api/                 # fetch client wrapper
│       ├── offline/             # connectivity ping + localStorage sync queue
│       ├── context/             # AuthContext, ToastContext, ConnectivityContext
│       ├── components/          # Navbar, ProtectedRoute, QrGenerator/QrScanner, BarChart
│       ├── pages/               # All role-based screens
│       └── styles/              # Plain responsive CSS for low-bandwidth use
├── docs/
│   ├── er_diagram.md            # Mermaid ER diagram
│   └── relational_schema.md     # 1NF/2NF/3NF normalization & programmability notes
└── README.md
```

---

## Step-by-Step Setup

### 1. Install MySQL Server 8.0 & Create the Database
Make sure **MySQL Server 8.0** is running on port `3306`. Load the schema and synthetic seed data:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < d:\healthrecord\rural-health\backend\schema.sql
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p rural_health_db < d:\healthrecord\rural-health\backend\seed.sql
```

*(Alternatively, open `schema.sql` and then `seed.sql` in MySQL Workbench and execute both scripts.)*

### 2. Install Tesseract OCR
On Windows, install Tesseract OCR (default path `C:\Program Files\Tesseract-OCR\tesseract.exe`). If installed elsewhere, update `TESSERACT_CMD` in `backend/.env`.

### 3. Configure Backend Environment & Install Python Dependencies
```powershell
cd d:\healthrecord\rural-health\backend
Copy-Item .env.example .env
# Edit .env and set DB_PASSWORD to your MySQL root password
pip install -r requirements.txt
```

### 4. Test the MySQL Connection (`db.py`)
```powershell
cd d:\healthrecord\rural-health\backend
python db.py --test
```
You should see `"connected": true` along with all 13 tables and their row counts!

You can also test via HTTP once Flask is running:
`http://127.0.0.1:5000/api/db-test`

### 5. Run the Flask Backend
```powershell
cd d:\healthrecord\rural-health\backend
python app.py
```
Flask starts at `http://127.0.0.1:5000`.

### 6. Install & Run the React Frontend
```powershell
cd d:\healthrecord\rural-health\frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser. (Vite proxies `/api` requests cleanly to `http://127.0.0.1:5000`.)

---

## Demo Login Credentials (from `seed.sql`)

| Role | Username | Password | Notes |
|---|---|---|---|
| **Admin** | `admin` | `Admin@123` | Full control panel, hospitals, doctors, logs, SQL Lab |
| **Doctor** | `dr.arjun` | `Doctor@123` | PHC Rampur (has consent for `RHR-000001`, `RHR-000002`, `RHR-000005`) |
| **Doctor** | `dr.meera` | `Doctor@123` | CHC Sitapur (consent for `RHR-000001`, `RHR-000002`, `RHR-000003`; revoked for `RHR-000005`) |
| **Doctor** | `dr.vikram` | `Doctor@123` | District Hospital Kaveri (pending consent for `RHR-000001` — great for testing Consent!) |
| **Patient** | `ramesh` | `Patient@123` | `RHR-000001` (Penicillin & Sulfa allergies; pending request from District Hospital) |
| **Patient** | `lakshmi` | `Patient@123` | `RHR-000002` (Aspirin allergy) |
| **Patient** | `suresh` | `Patient@123` | `RHR-000003` (Ibuprofen allergy, critical visit + emergency audit example) |

---

## Testing Checklist per Module

1. **DB + `db.py`**: Run `python db.py --test`; confirm 13 tables, Views, Triggers, and Stored Procedures exist.
2. **Authentication**: Log in as Admin, Doctor, and Patient; verify invalid password fails; verify logout and login appear in `Access_Logs`; verify deactivated user cannot log in.
3. **Patient Registration**: Register a new patient; confirm `RHR-000006` is auto-generated; try registering the exact same Name + DOB + Phone to verify duplicate blocking.
4. **Unique Patient ID & QR**: Search `RHR-000001` (found) and `RHR-999999` (clear not-found message); generate QR card; scan QR code with camera.
5. **Visits & Diagnoses**: Submit "Add New Visit"; verify both `Visits` and `Diagnoses` rows commit atomically with a unique `transaction_id`.
6. **Prescriptions & Allergy Check**: Select `RHR-000001` and add `Amoxicillin`; click "Check Patient Allergies" to confirm cross-reactivity warning against `Penicillin`; confirm Save stays blocked until doctor explicitly checks acknowledgment.
7. **Medical History**: Open `/history/RHR-000001` as `dr.arjun`; test filters by date, hospital, and diagnosis keyword; confirm SQL JOIN timeline, allergies, prescriptions, lab reports, and uploaded documents load in chronological order.
8. **Inter-Hospital Consent Sharing**: Log in as `dr.vikram`, try opening `/history/RHR-000001` (blocked with pending/request UI); log in as `ramesh`, open Consent Portal, approve/reject/revoke, confirm expiry date is enforced.
9. **Emergency Access**: As `dr.vikram`, open `/emergency`, enter a clinical reason (10+ chars) for `RHR-000001`; verify ONLY name, blood group, allergies, emergency contact, and critical conditions appear; log in as `ramesh` to see the emergency alert; log in as `admin` to audit it.
10. **OCR Upload**: Upload a prescription image for `RHR-000001`; verify extracted draft text appears editable; re-upload the exact same file to confirm SHA-256 duplicate block; verify & route into `Visits`/`Diagnoses`/`Prescriptions`/`Lab_Reports`.
11. **Offline Mode & Sync**: Go to Offline Sync page (or toggle DevTools Offline); queue a visit (saved in `localStorage` as *Pending Synchronization*); restore connectivity to trigger auto-sync or click Sync/Retry Now; confirm duplicate `transaction_id` is safely rejected.
12. **Admin Panel**: Verify live SQL aggregate bar charts, add a hospital, register & reassign a doctor, deactivate/reactivate a user, review emergency audits and access logs.
13. **SQL Query Lab**: Execute Easy, Medium, Complex, Views, Stored Procedure, Triggers, Transactions (`COMMIT`/`ROLLBACK`), Indexing (`SHOW INDEX`), and `EXPLAIN` queries; verify real MySQL output tables render.

