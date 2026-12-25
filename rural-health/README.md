Follow these steps in order to set up and run the Unified Rural Health Record Management System:

Install the required software

MySQL Server 8.0 and MySQL Workbench (keep port 3306 and remember your root password).
Python 3.10 or newer (on Windows, check "Add Python to PATH").
Node.js (LTS 18 or newer, which includes npm).
Tesseract OCR (only needed if you use the OCR document scan feature; default Windows path is C:\Program Files\Tesseract-OCR\tesseract.exe).

Download or clone the project

Clone the GitHub repository and open the rural-health-record-system folder.
Note that both backend and frontend are inside the rural-health subfolder.

Create the database in MySQL Workbench

Open MySQL Workbench and connect to your local instance (usually Local instance MySQL80 on 127.0.0.1:3306) using your MySQL root password.
Click the Create a new schema icon on the top toolbar.
Set Name to rural_health_db, Charset to utf8mb4, and Collation to utf8mb4_unicode_ci.
Click Apply, then Apply, then Finish.

Run the schema and seed SQL scripts

In MySQL Workbench, go to File → Open SQL Script... and select rural-health/backend/schema.sql.
Click the Execute (lightning bolt) icon and wait for green checkmarks (this creates all 13 tables, 3 views, 3 triggers, and 2 stored procedures).
Next, go to File → Open SQL Script... and select rural-health/backend/seed.sql.
Make sure rural_health_db is selected and click the Execute (lightning bolt) icon to insert the demo data and login accounts.
Click Refresh in the Schemas panel and expand rural_health_db → Tables to confirm all 13 tables are there (Hospitals, Users, Doctors, Patients, Visits, Diagnoses, Prescriptions, Prescription_Medicines, Allergies, Lab_Reports, Uploaded_Documents, Consent, Access_Logs).

Create and configure the .env file

Go to rural-health/backend/.
If .env.example exists, copy/rename it to .env (otherwise create a new file named .env in rural-health/backend/).
Paste these values inside .env, replacing YOUR_MYSQL_ROOT_PASSWORD with your own system's MySQL root password:
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_ROOT_PASSWORD
DB_NAME=rural_health_db
DB_POOL_SIZE=20
SECRET_KEY=replace-this-with-a-strong-random-secret-key
FLASK_DEBUG=True
FLASK_PORT=5000
FRONTEND_ORIGIN=http://localhost:5173
UPLOAD_FOLDER=uploads
MAX_CONTENT_LENGTH_MB=10
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
Never commit .env with your real password to GitHub (it is already in .gitignore).

Install dependencies and start the backend (Terminal 1)

Open a terminal inside the project folder and move into the backend: cd rural-health/backend
Install Python packages: pip install -r requirements.txt
Test the database connection: python db.py --test (Confirm you see "connected": true and all 13 tables listed.)
Start the Flask server: python app.py (Backend runs at http://127.0.0.1:5000. Keep this terminal open.)
If python is not recognized on Windows, use py instead.

Install dependencies and start the frontend (Terminal 2)

Open a second terminal inside the project folder and move into the frontend: cd rural-health/frontend
Install Node packages: npm install
Start the Vite dev server: npm run dev (Frontend runs at http://localhost:5173.)

Open the application

Open your browser and go to http://localhost:5173.
Always use http://localhost:5173 (not 127.0.0.1:5173) so login cookies and CORS work properly.

Log in with the demo accounts (from seed.sql)

Admin: username admin, email admin@ruralhealth.gov.in, password Admin@123
Doctor (PHC Rampur): username dr.arjun, email arjun.sharma@ruralhealth.gov.in, password Doctor@123
Doctor (CHC Sitapur): username dr.meera, email meera.nair@ruralhealth.gov.in, password Doctor@123
Doctor (District Hospital Kaveri): username dr.vikram, email vikram.patel@ruralhealth.gov.in, password Doctor@123
Patient (RHR-000001): username ramesh, email ramesh.kumar@example.com, password Patient@123 (Penicillin & Sulfa allergies; pending consent request from District Hospital Kaveri)
Patient (RHR-000002): username lakshmi, email lakshmi.devi@example.com, password Patient@123 (Aspirin allergy)
Patient (RHR-000003): username suresh, email suresh.yadav@example.com, password Patient@123 (Ibuprofen allergy; critical visit + emergency access example)
Patient (RHR-000004): username anita, email anita.verma@example.com, password Patient@123
Patient (RHR-000005): username mohan, email mohan.lal@example.com, password Patient@123 (Amoxicillin allergy; revoked consent from CHC Sitapur)
New patients can also register at http://localhost:5173/register.

Quick troubleshooting if something fails

Error 1045 (Access denied): DB_PASSWORD in .env does not match your MySQL root password — fix it and restart python app.py.
Error 1049 (Unknown database 'rural_health_db'): Run schema.sql and seed.sql in MySQL Workbench again.
Can't connect to MySQL: Start the MySQL80 service from Windows Services (services.msc).
Tesseract not found: Install Tesseract OCR or fix TESSERACT_CMD in .env.
.env edits not taking effect: Stop Flask (Ctrl + C) and run python app.py again
