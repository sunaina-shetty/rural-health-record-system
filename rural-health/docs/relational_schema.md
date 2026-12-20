# Relational Schema & Normalization (`rural_health_db`)

## Normalization Summary
- **1NF (First Normal Form):** Every column stores atomic values. Repeating groups—such as multiple medicines in a prescription—are separated into `Prescription_Medicines` instead of comma-separated text columns.
- **2NF (Second Normal Form):** All tables use single-column primary keys (`hospital_id`, `user_id`, `doctor_id`, `patient_id`, `visit_id`, etc.), ensuring every non-key attribute fully depends on the entire primary key.
- **3NF (Third Normal Form):** No transitive dependencies remain:
  - Hospital details live only in `Hospitals` (referenced by `hospital_id`).
  - Doctor profile details live only in `Doctors` (referenced by `doctor_id`).
  - Authentication credentials live only in `Users` (referenced by `user_id`).
  - Patient identity lives only in `Patients` (referenced by `patient_id`).

## Relational Notation (PK = Primary Key, FK = Foreign Key, UQ = Unique)

1. **Hospitals** (`hospital_id` PK, `hospital_code` UQ, `name`, `district`, `state`, `address`, `phone`, `hospital_type`, `is_active`, `created_at`)
2. **Users** (`user_id` PK, `username` UQ, `email` UQ, `password_hash`, `role`, `is_active`, `last_login`, `created_at`)
3. **Doctors** (`doctor_id` PK, `user_id` FK→Users UQ, `hospital_id` FK→Hospitals, `full_name`, `specialization`, `license_number` UQ, `phone`, `is_active`, `created_at`)
4. **Patients** (`patient_id` PK, `user_id` FK→Users UQ NULL, `full_name`, `dob`, `age`, `gender`, `phone`, `address`, `emergency_contact`, `blood_group`, `registered_hospital_id` FK→Hospitals NULL, `created_at`, `updated_at`) — **UQ(`full_name`, `dob`, `phone`)**
5. **Visits** (`visit_id` PK, `patient_id` FK→Patients, `doctor_id` FK→Doctors, `hospital_id` FK→Hospitals, `visit_date`, `symptoms`, `treatment`, `notes`, `is_critical`, `sync_status`, `transaction_id` UQ, `source`, `created_at`)
6. **Diagnoses** (`diagnosis_id` PK, `visit_id` FK→Visits, `patient_id` FK→Patients, `diagnosis_name`, `icd_code`, `severity`, `description`, `is_chronic`, `diagnosed_at`)
7. **Prescriptions** (`prescription_id` PK, `visit_id` FK→Visits, `patient_id` FK→Patients, `doctor_id` FK→Doctors, `hospital_id` FK→Hospitals, `prescribed_date`, `allergy_warning_acknowledged`, `allergy_warning_notes`, `instructions`, `created_at`)
8. **Prescription_Medicines** (`item_id` PK, `prescription_id` FK→Prescriptions, `medicine_name`, `dosage`, `frequency`, `duration_days`, `notes`)
9. **Allergies** (`allergy_id` PK, `patient_id` FK→Patients, `allergen`, `reaction`, `severity`, `recorded_at`) — **UQ(`patient_id`, `allergen`)**
10. **Lab_Reports** (`report_id` PK, `patient_id` FK→Patients, `visit_id` FK→Visits NULL, `hospital_id` FK→Hospitals, `test_name`, `result_value`, `unit`, `normal_range`, `is_abnormal`, `report_date`, `verified_by_doctor_id` FK→Doctors NULL, `notes`, `created_at`)
11. **Uploaded_Documents** (`document_id` PK, `patient_id` FK→Patients, `visit_id` FK→Visits NULL, `uploaded_by_user_id` FK→Users, `hospital_id` FK→Hospitals NULL, `original_filename`, `stored_filename` UQ, `file_path`, `mime_type`, `file_size_bytes`, `file_hash` UQ, `ocr_raw_text`, `ocr_parsed_json`, `verification_status`, `verified_by_doctor_id` FK→Doctors NULL, `verified_at`, `uploaded_at`)
12. **Consent** (`consent_id` PK, `patient_id` FK→Patients, `hospital_id` FK→Hospitals, `requested_by_doctor_id` FK→Doctors NULL, `status`, `purpose`, `requested_date`, `granted_date`, `expiry_date`, `updated_at`)
13. **Access_Logs** (`log_id` PK, `user_id` FK→Users NULL, `doctor_id` FK→Doctors NULL, `hospital_id` FK→Hospitals NULL, `patient_id` FK→Patients NULL, `action_type`, `status`, `is_emergency`, `is_patient_notified`, `patient_notified_read`, `reason`, `ip_address`, `created_at`)

## Database Programmability Objects
| Type | Name | Purpose |
|---|---|---|
| View | `vw_patient_medical_summary` | Per-patient counts of visits, diagnoses, prescriptions, and allergies |
| View | `vw_hospital_visit_stats` | Hospital-level doctors, visits, unique patients, and critical visits |
| View | `vw_active_consents` | Currently valid, non-expired approved hospital consents |
| Trigger | `trg_patients_auto_id` | Auto-generates `RHR-000001` format ID when omitted on insert |
| Trigger | `trg_access_log_emergency_notify` | Automatically sets `is_patient_notified = 1` on emergency accesses |
| Trigger | `trg_consent_set_dates` | Auto-stamps `granted_date` and default 90-day expiry on approval |
| Procedure | `sp_get_patient_history_summary` | Returns chronological joined history for a given `patient_id` |
| Procedure | `sp_check_active_consent` | Returns effective consent decision (`AUTHORIZED`, `EXPIRED`, etc.) |

