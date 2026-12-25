
Unified Rural Health Record Management System (DBMS Project)

A full-stack, MySQL-backed Electronic Health Record (EHR) platform designed for rural clinics (PHC, CHC, District Hospitals, and Sub-Centers). Built with React (Vite) + plain CSS + JavaScript, Python Flask, MySQL 8.0 (mysql-connector-python), and Tesseract OCR.

Key Features
Role-Based Access Control (RBAC): Separate portals for Admin, Doctor, and Patient (username or email login + session cookie auth).
Unique Patient ID & QR Cards: Auto-generated IDs (RHR-000001, RHR-000002, ...) with duplicate detection (UNIQUE(full_name, dob, phone)), QR code generation, and camera QR scanning.
Visits, Diagnoses & Prescriptions: Atomic visit + diagnosis logging, lab reports, and automatic allergy cross-reactivity warnings (e.g., Penicillin allergy flagging Amoxicillin).
Inter-Hospital Consent Sharing: Patients approve, reject, or revoke hospital access with expiry dates.
Emergency Access (Break-Glass): Doctors can view only critical details (name, blood group, allergies, emergency contact, critical conditions) with a mandatory clinical reason — logged and alerted to the patient and admin.
OCR Document Upload: Upload scanned prescriptions/reports with Tesseract OCR text extraction (SHA-256 duplicate file blocking) for doctor review before saving.
Offline Queue & Sync: Saves visits to localStorage with a unique transaction_id when offline and syncs cleanly when reconnected.
Admin Panel & SQL Query Lab: Live hospital/visit stats, user/doctor management, access/emergency audit logs, and interactive SQL Lab (Views, Stored Procedures, Triggers, Transactions, INDEX, EXPLAIN).
Architecture / Data Flow
text
React Form (frontend) → JavaScript fetch (/api/*) → Flask API (backend) → db.py → MySQL 8.0 (rural_health_db)
Tech Stack
Layer	Technology
Frontend	React 18, Vite 5, React Router DOM 6, Plain CSS, qrcode.react, html5-qrcode
Backend	Python 3.x, Flask 3.0, Flask-Cors 4.0, Werkzeug 3.0, python-dotenv
Database	MySQL 8.0 (mysql-connector-python 9.1, connection pooling)
OCR	Tesseract OCR, pytesseract, Pillow
Project Structure
text
rural-health-record-system/
└── rural-health/
    ├── backend/
    │   ├── app.py              # Flask entry point & API routes
    │   ├── config.py           # Environment variable loader
    │   ├── db.py               # MySQL connection pool, helpers & --test CLI
    │   ├── requirements.txt    # Python dependencies
    │   ├── schema.sql          # Creates rural_health_db (13 tables, views, triggers, procedures)
    │   ├── seed.sql            # Synthetic demo data & login accounts
    │   ├── .env.example        # Sample environment config (copy to .env)
    │   ├── routes/             # auth, patients, visits, prescriptions, consent, emergency, ocr, sync, admin, sql_lab
    │   ├── services/           # access_control, allergy_check, audit_log, duplicate_check, ocr_parser
    │   └── uploads/            # Uploaded scanned documents
    ├── frontend/
    │   ├── index.html
    │   ├── package.json
    │   ├── vite.config.js      # Vite dev server (port 5173) & /api proxy to port 5000
    │   └── src/                # React pages, components, context, api, offline queue, styles
    ├── docs/
    │   ├── er_diagram.md       # Mermaid ER diagram
    │   └── relational_schema.md# Normalization (1NF/2NF/3NF) notes
    └── README.md
Prerequisites

Install these before running the project:

MySQL Server 8.0 & MySQL Workbench — https://dev.mysql.com/downloads/installer/
During setup, keep the default port 3306 and remember the root password you create.
Python 3.10+ — https://www.python.org/downloads/
On Windows, check "Add Python to PATH" during installation.
Node.js (LTS 18+) & npm — https://nodejs.org/
Tesseract OCR (required only for the OCR scan extraction feature) — https://github.com/UB-Mannheim/tesseract/wiki
Default Windows install path: C:\Program Files\Tesseract-OCR\tesseract.exe
Step-by-Step Setup & How to Run
Step 1: Clone or Download the Repository
bash
git clone <your-github-repo-url>
cd rural-health-record-system

(Note: Both backend/ and frontend/ are inside the rural-health/ subfolder.)

Step 2: Set Up the Database in MySQL Workbench
Open MySQL Workbench.
Click your local connection (usually Local instance MySQL80 on 127.0.0.1:3306) and enter your MySQL root password.
Create the database named rural_health_db:
Click the Create a new schema in the connected server icon (cylinder with a + sign) on the top toolbar.
Name: rural_health_db
Charset: utf8mb4
Collation: utf8mb4_unicode_ci
Click Apply → Apply → Finish.
Run schema.sql:
Go to File → Open SQL Script...
Browse to and open: rural-health/backend/schema.sql
Click the Execute (⚡ lightning bolt) icon to run the entire script.
Wait until the Output panel shows green checkmarks (no errors).
This creates all 13 tables, 3 views, 3 triggers, and 2 stored procedures inside rural_health_db.
Run seed.sql:
Go to File → Open SQL Script...
Browse to and open: rural-health/backend/seed.sql
Make sure rural_health_db is selected (the script also includes USE rural_health_db;).
Click the Execute (⚡ lightning bolt) icon to run the entire script.
In the left Schemas panel, click the Refresh (↻) icon and expand rural_health_db → Tables to confirm all 13 tables appear:
Hospitals, Users, Doctors, Patients, Visits, Diagnoses, Prescriptions, Prescription_Medicines, Allergies, Lab_Reports, Uploaded_Documents, Consent, Access_Logs

Alternative (MySQL Command Line):

powershell
# Run from the project root folder
mysql -u root -p < rural-health/backend/schema.sql
mysql -u root -p rural_health_db < rural-health/backend/seed.sql
Step 3: Configure the .env File in the Backend
Open the folder rural-health/backend/.
Rename or copy .env.example to .env:
Windows PowerShell:
powershell
cd rural-health/backend
Copy-Item .env.example .env
macOS / Linux:
bash
cd rural-health/backend
cp .env.example .env
(If .env.example is not present, create a new file named .env inside rural-health/backend/ and paste the template below.)
Open rural-health/backend/.env and update DB_PASSWORD to your own system's MySQL root password (and SECRET_KEY if deploying):
env
# Database Configuration (MySQL 8.0)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_ROOT_PASSWORD
DB_NAME=rural_health_db
DB_POOL_SIZE=20
# Flask Configuration
SECRET_KEY=replace-this-with-a-strong-random-secret-key
FLASK_DEBUG=True
FLASK_PORT=5000
# Frontend Origin for CORS (Vite dev server)
FRONTEND_ORIGIN=http://localhost:5173
# Upload Settings
UPLOAD_FOLDER=uploads
MAX_CONTENT_LENGTH_MB=10
# Tesseract OCR Path (Windows default; leave empty if already on PATH)
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe

Security Note: Never commit your real .env file (with your personal MySQL password) to GitHub. It is already listed in .gitignore.

Step 4: Install Dependencies & Start the Backend (Terminal 1)

Open a terminal inside the project directory:

bash
cd rural-health/backend

(Optional, recommended) Create and activate a virtual environment:

powershell
# Windows PowerShell
python -m venv venv
.\venv\Scripts\Activate.ps1
bash
# macOS / Linux
python3 -m venv venv
source venv/bin/activate

Install Python packages:

bash
pip install -r requirements.txt

Test the database connection before starting Flask:

bash
python db.py --test

You should see "connected": true along with all 13 tables and their row counts.

Start the Flask backend server:

bash
python app.py

Expected output:

text
[DB CHECK OK] Connected to MySQL 8.0.x (root@127.0.0.1:3306/rural_health_db) with 13 base tables.
* Running on http://127.0.0.1:5000

Quick API checks:

Health check: http://127.0.0.1:5000/api/health
Database check: http://127.0.0.1:5000/api/db-test

Keep Terminal 1 running!

Step 5: Install Dependencies & Start the Frontend (Terminal 2)

Open a second terminal inside the project directory:

bash
cd rural-health/frontend
npm install
npm run dev

Expected output:

text
VITE v5.x.x  ready in ... ms
➜  Local:   http://localhost:5173/
Step 6: Open the Application

Open your browser and go to:

http://localhost:5173

(Vite automatically proxies all /api/* requests to the Flask backend at http://127.0.0.1:5000. Do not open http://127.0.0.1:5000 directly—it redirects to http://localhost:5173.)

Demo Login Credentials (from seed.sql)

You can log in using either the Username or Email on the corresponding portal tab (Patient, Doctor, or Admin).

Role	Username	Email	Password	Details / Test Scenarios
Admin	admin	admin@ruralhealth.gov.in	Admin@123	Full admin panel, hospitals, doctors, audit logs, SQL Lab
Doctor	dr.arjun	arjun.sharma@ruralhealth.gov.in	Doctor@123	PHC Rampur — approved consent for RHR-000001, RHR-000002, RHR-000005
Doctor	dr.meera	meera.nair@ruralhealth.gov.in	Doctor@123	CHC Sitapur — approved for RHR-000001, RHR-000002, RHR-000003; revoked for RHR-000005
Doctor	dr.vikram	vikram.patel@ruralhealth.gov.in	Doctor@123	District Hospital Kaveri — pending consent for RHR-000001 (great for testing Consent & Emergency Access)
Patient	ramesh	ramesh.kumar@example.com	Patient@123	RHR-000001 — Penicillin & Sulfa allergies; pending consent request from District Hospital Kaveri
Patient	lakshmi	lakshmi.devi@example.com	Patient@123	RHR-000002 — Aspirin allergy
Patient	suresh	suresh.yadav@example.com	Patient@123	RHR-000003 — Ibuprofen allergy; critical visit + emergency access log example
Patient	anita	anita.verma@example.com	Patient@123	RHR-000004 — Dengue outpatient visit example
Patient	mohan	mohan.lal@example.com	Patient@123	RHR-000005 — Amoxicillin allergy; revoked consent from CHC Sitapur

New patients can also self-register from the Register page at http://localhost:5173/register.

Database Objects Created by schema.sql
Database: rural_health_db
Tables (13): Hospitals, Users, Doctors, Patients, Visits, Diagnoses, Prescriptions, Prescription_Medicines, Allergies, Lab_Reports, Uploaded_Documents, Consent, Access_Logs
Views (3): vw_patient_medical_summary, vw_hospital_visit_stats, vw_active_consents
Triggers (3): trg_patients_auto_id, trg_access_log_emergency_notify, trg_consent_set_dates
Stored Procedures (2): sp_get_patient_history_summary, sp_check_active_consent
Main App Routes
URL	Allowed Roles	Purpose
/login	Public	Login (Patient / Doctor / Admin tabs)
/register	Public	Patient self-registration
/	All logged-in	Role-based Dashboard
/patients	Doctor, Admin	Search patients by ID/name/phone
/register-patient	Doctor, Admin	Register a new patient (auto ID + duplicate check)
/history/:patientId	Doctor, Admin, Patient	Full medical history timeline
/my-card	Patient	Digital health card & QR code
/visits	Doctor, Admin	Add visits & diagnoses
/prescriptions	Doctor, Admin, Patient	Prescriptions & allergy cross-check
/consent	Patient	Approve / reject / revoke hospital consent
/emergency	Doctor	Emergency break-glass access
/offline-sync	Doctor, Admin	Offline visit queue & sync
/admin	Admin	Hospitals, doctors, users, charts & audit logs
/sql-lab	Doctor, Admin	Run real MySQL queries, views, triggers & procedures
Troubleshooting
Issue	Solution
Access denied for user 'root'@'localhost' (Error 1045)	DB_PASSWORD in rural-health/backend/.env does not match your MySQL root password. Update it and restart python app.py.
Unknown database 'rural_health_db' (Error 1049)	Create the database and run schema.sql then seed.sql in MySQL Workbench.
Can't connect to MySQL server on '127.0.0.1:3306'	Make sure the MySQL80 service is running (Windows services.msc → start MySQL80).
Tesseract OCR executable not found	Install Tesseract OCR or update TESSERACT_CMD in rural-health/backend/.env to the exact path of tesseract.exe.
python not recognized on Windows	Use py instead of python (e.g., py app.py, py -m pip install -r requirements.txt).
Port 5000 or 5173 already in use	Stop the other process using that port, or change FLASK_PORT in .env (and the proxy target in frontend/vite.config.js).
Changes to .env not applied	Stop the Flask backend (Ctrl + C) and re-run python app.py.
CORS / login cookie issues	Open the frontend via http://localhost:5173 (matching FRONTEND_ORIGIN in .env), not http://127.0.0.1:5173.
