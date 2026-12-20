# Entity-Relationship (ER) Diagram — `rural_health_db`

Unified Rural Health Record Management System (13 Normalized Core Tables)

```mermaid
erDiagram
    HOSPITALS ||--o{ DOCTORS : "employs"
    HOSPITALS ||--o{ PATIENTS : "registers"
    HOSPITALS ||--o{ VISITS : "hosts"
    HOSPITALS ||--o{ PRESCRIPTIONS : "issues"
    HOSPITALS ||--o{ LAB_REPORTS : "performs"
    HOSPITALS ||--o{ UPLOADED_DOCUMENTS : "receives"
    HOSPITALS ||--o{ CONSENT : "requests"
    HOSPITALS ||--o{ ACCESS_LOGS : "records"

    USERS ||--o| DOCTORS : "authenticates"
    USERS ||--o| PATIENTS : "authenticates"
    USERS ||--o{ UPLOADED_DOCUMENTS : "uploads"
    USERS ||--o{ ACCESS_LOGS : "triggers"

    DOCTORS ||--o{ VISITS : "conducts"
    DOCTORS ||--o{ PRESCRIPTIONS : "prescribes"
    DOCTORS ||--o{ LAB_REPORTS : "verifies"
    DOCTORS ||--o{ UPLOADED_DOCUMENTS : "verifies"
    DOCTORS ||--o{ CONSENT : "requests"
    DOCTORS ||--o{ ACCESS_LOGS : "logged_for"

    PATIENTS ||--o{ VISITS : "attends"
    PATIENTS ||--o{ DIAGNOSES : "receives"
    PATIENTS ||--o{ PRESCRIPTIONS : "receives"
    PATIENTS ||--o{ ALLERGIES : "has"
    PATIENTS ||--o{ LAB_REPORTS : "has"
    PATIENTS ||--o{ UPLOADED_DOCUMENTS : "owns"
    PATIENTS ||--o{ CONSENT : "grants"
    PATIENTS ||--o{ ACCESS_LOGS : "subject_of"

    VISITS ||--o{ DIAGNOSES : "produces"
    VISITS ||--o{ PRESCRIPTIONS : "results_in"
    VISITS ||--o{ LAB_REPORTS : "links"
    VISITS ||--o{ UPLOADED_DOCUMENTS : "attaches"

    PRESCRIPTIONS ||--|{ PRESCRIPTION_MEDICINES : "contains"

    HOSPITALS {
        int hospital_id PK
        varchar hospital_code UK
        varchar name
        varchar district
        varchar state
        varchar address
        varchar phone
        enum hospital_type
        tinyint is_active
    }

    USERS {
        int user_id PK
        varchar username UK
        varchar email UK
        varchar password_hash
        enum role
        tinyint is_active
        datetime last_login
    }

    DOCTORS {
        int doctor_id PK
        int user_id FK, UK
        int hospital_id FK
        varchar full_name
        varchar specialization
        varchar license_number UK
        varchar phone
        tinyint is_active
    }

    PATIENTS {
        varchar patient_id PK "RHR-000001"
        int user_id FK, UK
        varchar full_name
        date dob
        int age
        enum gender
        varchar phone
        varchar address
        varchar emergency_contact
        enum blood_group
        int registered_hospital_id FK
    }

    VISITS {
        int visit_id PK
        varchar patient_id FK
        int doctor_id FK
        int hospital_id FK
        datetime visit_date
        text symptoms
        text treatment
        text notes
        tinyint is_critical
        enum sync_status
        varchar transaction_id UK
        enum source
    }

    DIAGNOSES {
        int diagnosis_id PK
        int visit_id FK
        varchar patient_id FK
        varchar diagnosis_name
        varchar icd_code
        enum severity
        text description
        tinyint is_chronic
        datetime diagnosed_at
    }

    PRESCRIPTIONS {
        int prescription_id PK
        int visit_id FK
        varchar patient_id FK
        int doctor_id FK
        int hospital_id FK
        datetime prescribed_date
        tinyint allergy_warning_acknowledged
        text allergy_warning_notes
        text instructions
    }

    PRESCRIPTION_MEDICINES {
        int item_id PK
        int prescription_id FK
        varchar medicine_name
        varchar dosage
        varchar frequency
        int duration_days
        varchar notes
    }

    ALLERGIES {
        int allergy_id PK
        varchar patient_id FK
        varchar allergen
        varchar reaction
        enum severity
        datetime recorded_at
    }

    LAB_REPORTS {
        int report_id PK
        varchar patient_id FK
        int visit_id FK
        int hospital_id FK
        varchar test_name
        varchar result_value
        varchar unit
        varchar normal_range
        tinyint is_abnormal
        date report_date
        int verified_by_doctor_id FK
    }

    UPLOADED_DOCUMENTS {
        int document_id PK
        varchar patient_id FK
        int visit_id FK
        int uploaded_by_user_id FK
        int hospital_id FK
        varchar original_filename
        varchar stored_filename UK
        char file_hash UK "SHA-256"
        longtext ocr_raw_text
        json ocr_parsed_json
        enum verification_status
        int verified_by_doctor_id FK
    }

    CONSENT {
        int consent_id PK
        varchar patient_id FK
        int hospital_id FK
        int requested_by_doctor_id FK
        enum status "pending|approved|rejected|revoked"
        varchar purpose
        datetime requested_date
        datetime granted_date
        date expiry_date
    }

    ACCESS_LOGS {
        int log_id PK
        int user_id FK
        int doctor_id FK
        int hospital_id FK
        varchar patient_id FK
        varchar action_type
        enum status
        tinyint is_emergency
        tinyint is_patient_notified
        tinyint patient_notified_read
        varchar reason
        varchar ip_address
        datetime created_at
    }
```

## Key Relationship Rules
- **1-to-1 / Optional 1-to-1:** `Users` ↔ `Doctors`, `Users` ↔ `Patients`
- **1-to-Many:**
  - `Patients` → `Visits`, `Diagnoses`, `Prescriptions`, `Allergies`, `Lab_Reports`, `Uploaded_Documents`, `Consent`, `Access_Logs`
  - `Hospitals` → `Doctors`, `Visits`, `Consent`, `Lab_Reports`, `Uploaded_Documents`
  - `Prescriptions` → `Prescription_Medicines` (eliminates repeating medicine groups for 1NF)
- **Referential Integrity:** All child tables use explicit `FOREIGN KEY` constraints (`ON DELETE RESTRICT`, `CASCADE`, or `SET NULL` as clinically appropriate).

