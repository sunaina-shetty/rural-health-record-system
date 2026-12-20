-- ============================================================================
-- Unified Rural Health Record Management System
-- Database Schema (MySQL 8.0) - Normalized to 1NF, 2NF, and 3NF
-- Exact 13 Core Tables + Views + Triggers + Stored Procedures
-- ============================================================================

CREATE DATABASE IF NOT EXISTS rural_health_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE rural_health_db;

-- Disable FK checks only while dropping existing objects in clean setup
SET FOREIGN_KEY_CHECKS = 0;

DROP VIEW IF EXISTS vw_active_consents;
DROP VIEW IF EXISTS vw_hospital_visit_stats;
DROP VIEW IF EXISTS vw_patient_medical_summary;

DROP PROCEDURE IF EXISTS sp_check_active_consent;
DROP PROCEDURE IF EXISTS sp_get_patient_history_summary;

DROP TABLE IF EXISTS Access_Logs;
DROP TABLE IF EXISTS Consent;
DROP TABLE IF EXISTS Uploaded_Documents;
DROP TABLE IF EXISTS Lab_Reports;
DROP TABLE IF EXISTS Allergies;
DROP TABLE IF EXISTS Prescription_Medicines;
DROP TABLE IF EXISTS Prescriptions;
DROP TABLE IF EXISTS Diagnoses;
DROP TABLE IF EXISTS Visits;
DROP TABLE IF EXISTS Patients;
DROP TABLE IF EXISTS Doctors;
DROP TABLE IF EXISTS Users;
DROP TABLE IF EXISTS Hospitals;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. Hospitals
-- Stores rural health facilities (PHC, CHC, District Hospital, Sub-Center).
-- ----------------------------------------------------------------------------
CREATE TABLE Hospitals (
  hospital_id    INT AUTO_INCREMENT PRIMARY KEY,
  hospital_code  VARCHAR(20) NOT NULL UNIQUE,
  name           VARCHAR(150) NOT NULL,
  district       VARCHAR(100) NOT NULL,
  state          VARCHAR(100) NOT NULL,
  address        VARCHAR(255) NOT NULL,
  phone          VARCHAR(20) NOT NULL,
  hospital_type  ENUM('PHC', 'CHC', 'District Hospital', 'Sub-Center') NOT NULL DEFAULT 'PHC',
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_hospitals_district (district),
  INDEX idx_hospitals_type (hospital_type)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 2. Users
-- Authentication credentials and role-based access control.
-- ----------------------------------------------------------------------------
CREATE TABLE Users (
  user_id        INT AUTO_INCREMENT PRIMARY KEY,
  username       VARCHAR(80) NOT NULL UNIQUE,
  email          VARCHAR(120) NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('admin', 'doctor', 'patient') NOT NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  last_login     DATETIME NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_active (is_active)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 3. Doctors
-- Links doctor user accounts to assigned hospitals.
-- ----------------------------------------------------------------------------
CREATE TABLE Doctors (
  doctor_id      INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL UNIQUE,
  hospital_id    INT NOT NULL,
  full_name      VARCHAR(120) NOT NULL,
  specialization VARCHAR(100) NOT NULL,
  license_number VARCHAR(60) NOT NULL UNIQUE,
  phone          VARCHAR(20) NOT NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_doctors_user
    FOREIGN KEY (user_id) REFERENCES Users(user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_doctors_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_doctors_hospital (hospital_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 4. Patients
-- Unique Patient ID format: RHR-000001 (auto-generated via trigger or service).
-- Duplicate check enforced with UNIQUE(full_name, dob, phone).
-- ----------------------------------------------------------------------------
CREATE TABLE Patients (
  patient_id             VARCHAR(20) PRIMARY KEY,
  user_id                INT NULL UNIQUE,
  full_name              VARCHAR(120) NOT NULL,
  dob                    DATE NOT NULL,
  age                    INT NOT NULL CHECK (age >= 0 AND age <= 130),
  gender                 ENUM('Male', 'Female', 'Other') NOT NULL,
  phone                  VARCHAR(20) NOT NULL,
  address                VARCHAR(255) NOT NULL,
  emergency_contact      VARCHAR(120) NOT NULL,
  blood_group            ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-') NOT NULL,
  registered_hospital_id INT NULL,
  created_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_patients_user
    FOREIGN KEY (user_id) REFERENCES Users(user_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_patients_hospital
    FOREIGN KEY (registered_hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT uq_patient_identity UNIQUE (full_name, dob, phone),
  INDEX idx_patients_phone (phone),
  INDEX idx_patients_name (full_name),
  INDEX idx_patients_blood_group (blood_group)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 5. Visits
-- Stores every patient consultation. transaction_id prevents offline duplicates.
-- ----------------------------------------------------------------------------
CREATE TABLE Visits (
  visit_id       INT AUTO_INCREMENT PRIMARY KEY,
  patient_id     VARCHAR(20) NOT NULL,
  doctor_id      INT NOT NULL,
  hospital_id    INT NOT NULL,
  visit_date     DATETIME NOT NULL,
  symptoms       TEXT NOT NULL,
  treatment      TEXT NULL,
  notes          TEXT NULL,
  is_critical    TINYINT(1) NOT NULL DEFAULT 0,
  sync_status    ENUM('online', 'synced', 'pending', 'failed') NOT NULL DEFAULT 'online',
  transaction_id VARCHAR(80) NOT NULL UNIQUE,
  source         ENUM('consultation', 'ocr', 'offline_sync') NOT NULL DEFAULT 'consultation',
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_visits_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_visits_doctor
    FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_visits_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_visits_patient_date (patient_id, visit_date),
  INDEX idx_visits_hospital (hospital_id),
  INDEX idx_visits_doctor (doctor_id),
  INDEX idx_visits_date (visit_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 6. Diagnoses
-- Normalized diagnoses linked to a Visit and Patient.
-- ----------------------------------------------------------------------------
CREATE TABLE Diagnoses (
  diagnosis_id   INT AUTO_INCREMENT PRIMARY KEY,
  visit_id       INT NOT NULL,
  patient_id     VARCHAR(20) NOT NULL,
  diagnosis_name VARCHAR(200) NOT NULL,
  icd_code       VARCHAR(20) NULL,
  severity       ENUM('mild', 'moderate', 'severe', 'critical') NOT NULL DEFAULT 'moderate',
  description    TEXT NULL,
  is_chronic     TINYINT(1) NOT NULL DEFAULT 0,
  diagnosed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_diagnoses_visit
    FOREIGN KEY (visit_id) REFERENCES Visits(visit_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_diagnoses_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_diagnoses_patient (patient_id),
  INDEX idx_diagnoses_name (diagnosis_name),
  INDEX idx_diagnoses_severity (severity)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 7. Prescriptions
-- Prescription header linked to a Visit, Patient, Doctor, and Hospital.
-- ----------------------------------------------------------------------------
CREATE TABLE Prescriptions (
  prescription_id              INT AUTO_INCREMENT PRIMARY KEY,
  visit_id                     INT NOT NULL,
  patient_id                   VARCHAR(20) NOT NULL,
  doctor_id                    INT NOT NULL,
  hospital_id                  INT NOT NULL,
  prescribed_date              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  allergy_warning_acknowledged TINYINT(1) NOT NULL DEFAULT 0,
  allergy_warning_notes        TEXT NULL,
  instructions                 TEXT NULL,
  created_at                   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_prescriptions_visit
    FOREIGN KEY (visit_id) REFERENCES Visits(visit_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_prescriptions_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_prescriptions_doctor
    FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_prescriptions_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_prescriptions_patient (patient_id),
  INDEX idx_prescriptions_visit (visit_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 8. Prescription_Medicines
-- 1NF/2NF compliant repeating group table: multiple medicines per prescription.
-- ----------------------------------------------------------------------------
CREATE TABLE Prescription_Medicines (
  item_id         INT AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT NOT NULL,
  medicine_name   VARCHAR(150) NOT NULL,
  dosage          VARCHAR(80) NOT NULL,
  frequency       VARCHAR(80) NOT NULL,
  duration_days   INT NOT NULL CHECK (duration_days > 0),
  notes           VARCHAR(255) NULL,
  CONSTRAINT fk_pm_prescription
    FOREIGN KEY (prescription_id) REFERENCES Prescriptions(prescription_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX idx_pm_medicine_name (medicine_name),
  INDEX idx_pm_prescription (prescription_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 9. Allergies
-- Tracks patient allergies for automated prescription safety checks.
-- ----------------------------------------------------------------------------
CREATE TABLE Allergies (
  allergy_id  INT AUTO_INCREMENT PRIMARY KEY,
  patient_id  VARCHAR(20) NOT NULL,
  allergen    VARCHAR(120) NOT NULL,
  reaction    VARCHAR(200) NULL,
  severity    ENUM('mild', 'moderate', 'severe', 'life-threatening') NOT NULL DEFAULT 'moderate',
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_allergies_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT uq_patient_allergen UNIQUE (patient_id, allergen),
  INDEX idx_allergies_patient (patient_id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 10. Lab_Reports
-- Structured laboratory test results linked to patient & optional visit.
-- ----------------------------------------------------------------------------
CREATE TABLE Lab_Reports (
  report_id             INT AUTO_INCREMENT PRIMARY KEY,
  patient_id            VARCHAR(20) NOT NULL,
  visit_id              INT NULL,
  hospital_id           INT NOT NULL,
  test_name             VARCHAR(150) NOT NULL,
  result_value          VARCHAR(120) NOT NULL,
  unit                  VARCHAR(40) NULL,
  normal_range          VARCHAR(80) NULL,
  is_abnormal           TINYINT(1) NOT NULL DEFAULT 0,
  report_date           DATE NOT NULL,
  verified_by_doctor_id INT NULL,
  notes                 TEXT NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_lab_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lab_visit
    FOREIGN KEY (visit_id) REFERENCES Visits(visit_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_lab_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_lab_doctor
    FOREIGN KEY (verified_by_doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_lab_patient_date (patient_id, report_date),
  INDEX idx_lab_test_name (test_name)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 11. Uploaded_Documents
-- Original scans/images & OCR output. file_hash (SHA-256) blocks duplicates.
-- OCR text is never trusted until doctor sets verification_status='verified'.
-- ----------------------------------------------------------------------------
CREATE TABLE Uploaded_Documents (
  document_id           INT AUTO_INCREMENT PRIMARY KEY,
  patient_id            VARCHAR(20) NOT NULL,
  visit_id              INT NULL,
  uploaded_by_user_id   INT NOT NULL,
  hospital_id           INT NULL,
  original_filename     VARCHAR(255) NOT NULL,
  stored_filename       VARCHAR(255) NOT NULL UNIQUE,
  file_path             VARCHAR(500) NOT NULL,
  mime_type             VARCHAR(100) NOT NULL,
  file_size_bytes       INT NOT NULL,
  file_hash             CHAR(64) NOT NULL UNIQUE,
  ocr_raw_text          LONGTEXT NULL,
  ocr_parsed_json       JSON NULL,
  verification_status   ENUM('pending_review', 'verified', 'rejected') NOT NULL DEFAULT 'pending_review',
  verified_by_doctor_id INT NULL,
  verified_at           DATETIME NULL,
  uploaded_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_doc_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_doc_visit
    FOREIGN KEY (visit_id) REFERENCES Visits(visit_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_doc_uploader
    FOREIGN KEY (uploaded_by_user_id) REFERENCES Users(user_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_doc_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_doc_verifier
    FOREIGN KEY (verified_by_doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_docs_patient (patient_id),
  INDEX idx_docs_status (verification_status)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 12. Consent
-- Inter-hospital data sharing permissions controlled by the patient.
-- ----------------------------------------------------------------------------
CREATE TABLE Consent (
  consent_id             INT AUTO_INCREMENT PRIMARY KEY,
  patient_id             VARCHAR(20) NOT NULL,
  hospital_id            INT NOT NULL,
  requested_by_doctor_id INT NULL,
  status                 ENUM('pending', 'approved', 'rejected', 'revoked') NOT NULL DEFAULT 'pending',
  purpose                VARCHAR(255) NULL,
  requested_date         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  granted_date           DATETIME NULL,
  expiry_date            DATE NULL,
  updated_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_consent_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_consent_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_consent_doctor
    FOREIGN KEY (requested_by_doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_consent_lookup (patient_id, hospital_id, status, expiry_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 13. Access_Logs
-- Full audit trail: logins, logouts, views, denials, emergency accesses,
-- consent changes, uploads, syncs, and in-app patient notifications.
-- ----------------------------------------------------------------------------
CREATE TABLE Access_Logs (
  log_id                INT AUTO_INCREMENT PRIMARY KEY,
  user_id               INT NULL,
  doctor_id             INT NULL,
  hospital_id           INT NULL,
  patient_id            VARCHAR(20) NULL,
  action_type           VARCHAR(50) NOT NULL,
  status                ENUM('success', 'denied', 'failed') NOT NULL DEFAULT 'success',
  is_emergency          TINYINT(1) NOT NULL DEFAULT 0,
  is_patient_notified   TINYINT(1) NOT NULL DEFAULT 0,
  patient_notified_read TINYINT(1) NOT NULL DEFAULT 0,
  reason                VARCHAR(500) NULL,
  ip_address            VARCHAR(64) NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_log_user
    FOREIGN KEY (user_id) REFERENCES Users(user_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_log_doctor
    FOREIGN KEY (doctor_id) REFERENCES Doctors(doctor_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_log_hospital
    FOREIGN KEY (hospital_id) REFERENCES Hospitals(hospital_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_log_patient
    FOREIGN KEY (patient_id) REFERENCES Patients(patient_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_logs_patient_time (patient_id, created_at),
  INDEX idx_logs_action_time (action_type, created_at),
  INDEX idx_logs_emergency (is_emergency),
  INDEX idx_logs_hospital (hospital_id)
) ENGINE=InnoDB;

-- ============================================================================
-- VIEWS (Used by Dashboards & SQL Query Lab)
-- ============================================================================

CREATE VIEW vw_patient_medical_summary AS
SELECT
  p.patient_id,
  p.full_name,
  p.age,
  p.gender,
  p.blood_group,
  p.phone,
  h.name AS registered_hospital,
  COUNT(DISTINCT v.visit_id) AS total_visits,
  COUNT(DISTINCT d.diagnosis_id) AS total_diagnoses,
  COUNT(DISTINCT pr.prescription_id) AS total_prescriptions,
  COUNT(DISTINCT a.allergy_id) AS total_allergies,
  MAX(v.visit_date) AS last_visit_date
FROM Patients p
LEFT JOIN Hospitals h ON p.registered_hospital_id = h.hospital_id
LEFT JOIN Visits v ON p.patient_id = v.patient_id
LEFT JOIN Diagnoses d ON p.patient_id = d.patient_id
LEFT JOIN Prescriptions pr ON p.patient_id = pr.patient_id
LEFT JOIN Allergies a ON p.patient_id = a.patient_id
GROUP BY
  p.patient_id, p.full_name, p.age, p.gender, p.blood_group, p.phone, h.name;

CREATE VIEW vw_hospital_visit_stats AS
SELECT
  h.hospital_id,
  h.hospital_code,
  h.name AS hospital_name,
  h.hospital_type,
  h.district,
  COUNT(DISTINCT doc.doctor_id) AS total_doctors,
  COUNT(DISTINCT v.visit_id) AS total_visits,
  COUNT(DISTINCT v.patient_id) AS unique_patients,
  SUM(CASE WHEN v.is_critical = 1 THEN 1 ELSE 0 END) AS critical_visits
FROM Hospitals h
LEFT JOIN Doctors doc ON h.hospital_id = doc.hospital_id AND doc.is_active = 1
LEFT JOIN Visits v ON h.hospital_id = v.hospital_id
GROUP BY h.hospital_id, h.hospital_code, h.name, h.hospital_type, h.district;

CREATE VIEW vw_active_consents AS
SELECT
  c.consent_id,
  c.patient_id,
  p.full_name AS patient_name,
  c.hospital_id,
  h.name AS hospital_name,
  c.status,
  c.granted_date,
  c.expiry_date,
  DATEDIFF(c.expiry_date, CURDATE()) AS days_remaining
FROM Consent c
INNER JOIN Patients p ON c.patient_id = p.patient_id
INNER JOIN Hospitals h ON c.hospital_id = h.hospital_id
WHERE c.status = 'approved'
  AND (c.expiry_date IS NULL OR c.expiry_date >= CURDATE());

-- ============================================================================
-- TRIGGERS
-- ============================================================================
DELIMITER $$

-- Auto-generate unique Patient ID (RHR-000001) when omitted or empty
CREATE TRIGGER trg_patients_auto_id
BEFORE INSERT ON Patients
FOR EACH ROW
BEGIN
  DECLARE next_num INT DEFAULT 1;
  IF NEW.patient_id IS NULL OR TRIM(NEW.patient_id) = '' THEN
    SELECT COALESCE(MAX(CAST(SUBSTRING(patient_id, 5) AS UNSIGNED)), 0) + 1
      INTO next_num
      FROM Patients
      WHERE patient_id REGEXP '^RHR-[0-9]+$';
    SET NEW.patient_id = CONCAT('RHR-', LPAD(next_num, 6, '0'));
  END IF;
END$$

-- Auto-flag patient notification whenever an emergency access log is inserted
CREATE TRIGGER trg_access_log_emergency_notify
BEFORE INSERT ON Access_Logs
FOR EACH ROW
BEGIN
  IF NEW.is_emergency = 1 OR NEW.action_type = 'emergency_access' THEN
    SET NEW.is_emergency = 1;
    SET NEW.is_patient_notified = 1;
  END IF;
END$$

-- Auto-stamp granted_date and default 90-day expiry when consent is approved
CREATE TRIGGER trg_consent_set_dates
BEFORE UPDATE ON Consent
FOR EACH ROW
BEGIN
  IF NEW.status = 'approved' AND OLD.status <> 'approved' THEN
    IF NEW.granted_date IS NULL THEN
      SET NEW.granted_date = NOW();
    END IF;
    IF NEW.expiry_date IS NULL THEN
      SET NEW.expiry_date = DATE_ADD(CURDATE(), INTERVAL 90 DAY);
    END IF;
  END IF;
END$$

-- ============================================================================
-- STORED PROCEDURES (Used by SQL Query Lab & DBMS Verification)
-- ============================================================================

CREATE PROCEDURE sp_get_patient_history_summary(IN p_patient_id VARCHAR(20))
BEGIN
  SELECT
    v.visit_id,
    v.visit_date,
    h.name AS hospital_name,
    doc.full_name AS doctor_name,
    v.symptoms,
    COALESCE(d.diagnosis_name, 'Not recorded') AS diagnosis_name,
    COALESCE(d.severity, 'mild') AS severity,
    v.treatment,
    v.source,
    v.sync_status
  FROM Visits v
  INNER JOIN Hospitals h ON v.hospital_id = h.hospital_id
  INNER JOIN Doctors doc ON v.doctor_id = doc.doctor_id
  LEFT JOIN Diagnoses d ON v.visit_id = d.visit_id
  WHERE v.patient_id = p_patient_id
  ORDER BY v.visit_date DESC;
END$$

CREATE PROCEDURE sp_check_active_consent(
  IN p_patient_id VARCHAR(20),
  IN p_hospital_id INT
)
BEGIN
  SELECT
    consent_id,
    patient_id,
    hospital_id,
    status,
    granted_date,
    expiry_date,
    CASE
      WHEN status = 'approved' AND (expiry_date IS NULL OR expiry_date >= CURDATE())
        THEN 'AUTHORIZED'
      WHEN status = 'approved' AND expiry_date < CURDATE()
        THEN 'EXPIRED'
      ELSE UPPER(status)
    END AS effective_access
  FROM Consent
  WHERE patient_id = p_patient_id
    AND hospital_id = p_hospital_id
  ORDER BY consent_id DESC
  LIMIT 1;
END$$

DELIMITER ;

