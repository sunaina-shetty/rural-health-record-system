-- ============================================================================
-- Unified Rural Health Record Management System
-- Synthetic Seed Data for Demonstration & SQL Query Lab
-- Password credentials (all real Werkzeug scrypt hashes):
--   Admin   : admin      / Admin@123
--   Doctors : dr.arjun   / Doctor@123  (PHC Rampur)
--             dr.meera   / Doctor@123  (CHC Sitapur)
--             dr.vikram  / Doctor@123  (District Hospital Kaveri)
--   Patients: ramesh     / Patient@123 (RHR-000001)
--             lakshmi    / Patient@123 (RHR-000002)
--             suresh     / Patient@123 (RHR-000003)
--             anita      / Patient@123 (RHR-000004)
--             mohan      / Patient@123 (RHR-000005)
-- ============================================================================

USE rural_health_db;

-- 1. Hospitals
INSERT INTO Hospitals (hospital_id, hospital_code, name, district, state, address, phone, hospital_type) VALUES
(1, 'HOSP-001', 'PHC Rampur', 'Sitapur', 'Uttar Pradesh', 'Main Bazaar Road, Rampur Village', '05862-210101', 'PHC'),
(2, 'HOSP-002', 'CHC Sitapur', 'Sitapur', 'Uttar Pradesh', 'Station Road, Sitapur Town', '05862-220202', 'CHC'),
(3, 'HOSP-003', 'District Hospital Kaveri', 'Kaveri Nagar', 'Uttar Pradesh', 'Civil Lines, Kaveri Nagar', '05862-230303', 'District Hospital'),
(4, 'HOSP-004', 'Sub-Center Devgaon', 'Sitapur', 'Uttar Pradesh', 'Panchayat Bhavan Lane, Devgaon', '05862-240404', 'Sub-Center');

-- 2. Users
INSERT INTO Users (user_id, username, email, password_hash, role, is_active) VALUES
(1, 'admin', 'admin@ruralhealth.gov.in', 'scrypt:32768:8:1$VkYtV5nV33Tofz1m$e140943ae946592bdac286c5182e64975176788e7987b9e04720c891b195413cd9f4a35ed78ddae0a101e0ca79158f096a648b084b16a745f536cc5b6ce1b871', 'admin', 1),
(2, 'dr.arjun', 'arjun.sharma@ruralhealth.gov.in', 'scrypt:32768:8:1$QbMYi9mFwZttjCBx$e6f4525df9516f631d8abed973ec20e925a655f008fc0070ed4c57b5a135073444c6acb385a42b9b30277bc4cd57571acb31b0da0eb8a8072b0c0e6046fa4b2b', 'doctor', 1),
(3, 'dr.meera', 'meera.nair@ruralhealth.gov.in', 'scrypt:32768:8:1$QbMYi9mFwZttjCBx$e6f4525df9516f631d8abed973ec20e925a655f008fc0070ed4c57b5a135073444c6acb385a42b9b30277bc4cd57571acb31b0da0eb8a8072b0c0e6046fa4b2b', 'doctor', 1),
(4, 'dr.vikram', 'vikram.patel@ruralhealth.gov.in', 'scrypt:32768:8:1$QbMYi9mFwZttjCBx$e6f4525df9516f631d8abed973ec20e925a655f008fc0070ed4c57b5a135073444c6acb385a42b9b30277bc4cd57571acb31b0da0eb8a8072b0c0e6046fa4b2b', 'doctor', 1),
(5, 'ramesh', 'ramesh.kumar@example.com', 'scrypt:32768:8:1$HvfpSjdzWUNJu6h0$882003338e1c2313997fb05b8624ac8ebbf1a201812f291a0f2081e25a350f5c5d52fa91f9411a1ae57f4ad212178bd8f021d22f5c4b8d49304e1700709e485c', 'patient', 1),
(6, 'lakshmi', 'lakshmi.devi@example.com', 'scrypt:32768:8:1$HvfpSjdzWUNJu6h0$882003338e1c2313997fb05b8624ac8ebbf1a201812f291a0f2081e25a350f5c5d52fa91f9411a1ae57f4ad212178bd8f021d22f5c4b8d49304e1700709e485c', 'patient', 1),
(7, 'suresh', 'suresh.yadav@example.com', 'scrypt:32768:8:1$HvfpSjdzWUNJu6h0$882003338e1c2313997fb05b8624ac8ebbf1a201812f291a0f2081e25a350f5c5d52fa91f9411a1ae57f4ad212178bd8f021d22f5c4b8d49304e1700709e485c', 'patient', 1),
(8, 'anita', 'anita.verma@example.com', 'scrypt:32768:8:1$HvfpSjdzWUNJu6h0$882003338e1c2313997fb05b8624ac8ebbf1a201812f291a0f2081e25a350f5c5d52fa91f9411a1ae57f4ad212178bd8f021d22f5c4b8d49304e1700709e485c', 'patient', 1),
(9, 'mohan', 'mohan.lal@example.com', 'scrypt:32768:8:1$HvfpSjdzWUNJu6h0$882003338e1c2313997fb05b8624ac8ebbf1a201812f291a0f2081e25a350f5c5d52fa91f9411a1ae57f4ad212178bd8f021d22f5c4b8d49304e1700709e485c', 'patient', 1);

-- 3. Doctors
INSERT INTO Doctors (doctor_id, user_id, hospital_id, full_name, specialization, license_number, phone) VALUES
(1, 2, 1, 'Dr. Arjun Sharma', 'General Medicine', 'MCI-UP-2016-4102', '9811001101'),
(2, 3, 2, 'Dr. Meera Nair', 'Pediatrics & Community Health', 'MCI-UP-2018-5209', '9811001102'),
(3, 4, 3, 'Dr. Vikram Patel', 'Internal Medicine & Emergency', 'MCI-UP-2014-3198', '9811001103');

-- 4. Patients
INSERT INTO Patients (patient_id, user_id, full_name, dob, age, gender, phone, address, emergency_contact, blood_group, registered_hospital_id) VALUES
('RHR-000001', 5, 'Ramesh Kumar', '1984-05-12', 42, 'Male', '9876543210', 'Ward 3, Rampur Village, Sitapur', 'Sunita Kumar (Wife) - 9876543211', 'B+', 1),
('RHR-000002', 6, 'Lakshmi Devi', '1991-09-23', 35, 'Female', '9876543220', 'Near Temple, Devgaon, Sitapur', 'Mahesh Devi (Brother) - 9876543221', 'O+', 1),
('RHR-000003', 7, 'Suresh Yadav', '1970-02-14', 56, 'Male', '9876543230', 'Kisan Colony, Sitapur Town', 'Kiran Yadav (Son) - 9876543231', 'A+', 2),
('RHR-000004', 8, 'Anita Verma', '1998-11-04', 28, 'Female', '9876543240', 'Riverbank Road, Kaveri Nagar', 'Rajesh Verma (Father) - 9876543241', 'AB+', 3),
('RHR-000005', 9, 'Mohan Lal', '1962-07-30', 64, 'Male', '9876543250', 'Old School Lane, Rampur Village', 'Geeta Lal (Daughter) - 9876543251', 'O-', 1);

-- 5. Allergies
INSERT INTO Allergies (allergy_id, patient_id, allergen, reaction, severity) VALUES
(1, 'RHR-000001', 'Penicillin', 'Skin rash and mild swelling', 'severe'),
(2, 'RHR-000001', 'Sulfa', 'Hives and itching', 'moderate'),
(3, 'RHR-000002', 'Aspirin', 'Gastric irritation and wheezing', 'moderate'),
(4, 'RHR-000003', 'Ibuprofen', 'Shortness of breath', 'severe'),
(5, 'RHR-000005', 'Amoxicillin', 'Anaphylactic reaction', 'life-threatening');

-- 6. Visits
INSERT INTO Visits (visit_id, patient_id, doctor_id, hospital_id, visit_date, symptoms, treatment, notes, is_critical, sync_status, transaction_id, source) VALUES
(1, 'RHR-000001', 1, 1, '2026-08-10 09:30:00', 'High fever, chills, body ache for 3 days', 'Antimalarial course and oral rehydration', 'Follow up in 5 days if fever persists', 0, 'online', 'TXN-SEED-0001', 'consultation'),
(2, 'RHR-000001', 2, 2, '2026-10-05 11:15:00', 'Persistent dry cough and mild breathlessness', 'Bronchodilator inhaler and steam inhalation', 'Referred from PHC Rampur with patient consent', 0, 'online', 'TXN-SEED-0002', 'consultation'),
(3, 'RHR-000002', 1, 1, '2026-09-12 10:00:00', 'Fatigue, dizziness, pale conjunctiva', 'Iron and folic acid supplementation for 60 days', 'Advised dietary iron intake', 0, 'online', 'TXN-SEED-0003', 'consultation'),
(4, 'RHR-000003', 2, 2, '2026-09-20 14:20:00', 'Increased thirst, frequent urination, blurred vision', 'Metformin therapy and blood sugar monitoring', 'Low sugar diet counseling provided', 0, 'online', 'TXN-SEED-0004', 'consultation'),
(5, 'RHR-000003', 3, 3, '2026-11-18 16:45:00', 'Chest tightness, elevated blood pressure 170/105', 'Stabilized BP with antihypertensive IV and observation', 'Marked critical for emergency reference', 1, 'online', 'TXN-SEED-0005', 'consultation'),
(6, 'RHR-000004', 3, 3, '2026-10-22 10:30:00', 'Severe headache, fever, joint pain', 'Supportive fluids, paracetamol, platelet watch', 'Suspected dengue; CBC repeated', 0, 'online', 'TXN-SEED-0006', 'consultation'),
(7, 'RHR-000005', 1, 1, '2026-11-02 08:45:00', 'Severe wheezing, oxygen saturation 91%', 'Nebulization and systemic steroid taper', 'High-risk asthma history; avoid Amoxicillin', 1, 'online', 'TXN-SEED-0007', 'consultation'),
(8, 'RHR-000002', 2, 2, '2026-12-01 12:10:00', 'Follow-up for anemia and mild weakness', 'Continue iron tablets, repeat hemoglobin in 1 month', 'Synced from rural camp visit', 0, 'synced', 'TXN-SEED-0008', 'offline_sync'),
(9, 'RHR-000001', 1, 1, '2026-12-10 09:50:00', 'Seasonal cold, mild sore throat', 'Warm saline gargle, Paracetamol', 'Routine outpatient visit', 0, 'online', 'TXN-SEED-0009', 'consultation');

-- 7. Diagnoses
INSERT INTO Diagnoses (diagnosis_id, visit_id, patient_id, diagnosis_name, icd_code, severity, description, is_chronic, diagnosed_at) VALUES
(1, 1, 'RHR-000001', 'Malaria (Plasmodium vivax)', 'B51.9', 'moderate', 'Confirmed via rapid diagnostic antigen test', 0, '2026-08-10 09:40:00'),
(2, 2, 'RHR-000001', 'Acute Bronchitis', 'J20.9', 'moderate', 'Mild wheeze heard bilaterally', 0, '2026-10-05 11:30:00'),
(3, 3, 'RHR-000002', 'Iron Deficiency Anemia', 'D50.9', 'moderate', 'Hemoglobin 9.4 g/dL on screening', 1, '2026-09-12 10:15:00'),
(4, 4, 'RHR-000003', 'Type 2 Diabetes Mellitus', 'E11.9', 'moderate', 'Fasting glucose 186 mg/dL, HbA1c 8.1%', 1, '2026-09-20 14:40:00'),
(5, 5, 'RHR-000003', 'Hypertensive Crisis', 'I16.9', 'critical', 'Acute elevation requiring emergency monitoring', 1, '2026-11-18 17:00:00'),
(6, 6, 'RHR-000004', 'Dengue Fever (Suspected)', 'A90', 'moderate', 'Platelet count mildly reduced at 112,000', 0, '2026-10-22 10:45:00'),
(7, 7, 'RHR-000005', 'Severe Bronchial Asthma', 'J45.50', 'critical', 'Acute exacerbation triggered by crop dust', 1, '2026-11-02 09:00:00'),
(8, 8, 'RHR-000002', 'Anemia - Improving', 'D50.9', 'mild', 'Hemoglobin improved to 10.6 g/dL', 1, '2026-12-01 12:20:00'),
(9, 9, 'RHR-000001', 'Upper Respiratory Tract Infection', 'J06.9', 'mild', 'Viral URTI, no bacterial signs', 0, '2026-12-10 10:00:00');

-- 8. Prescriptions
INSERT INTO Prescriptions (prescription_id, visit_id, patient_id, doctor_id, hospital_id, prescribed_date, allergy_warning_acknowledged, instructions) VALUES
(1, 1, 'RHR-000001', 1, 1, '2026-08-10 09:45:00', 0, 'Take after meals with plenty of clean water'),
(2, 2, 'RHR-000001', 2, 2, '2026-10-05 11:35:00', 0, 'Use inhaler only when coughing or short of breath'),
(3, 3, 'RHR-000002', 1, 1, '2026-09-12 10:20:00', 0, 'Take iron tablet with lemon water, avoid tea for 1 hour'),
(4, 4, 'RHR-000003', 2, 2, '2026-09-20 14:45:00', 0, 'Monitor fasting blood sugar weekly'),
(5, 5, 'RHR-000003', 3, 3, '2026-11-18 17:15:00', 0, 'Strict low-salt diet and daily BP log'),
(6, 7, 'RHR-000005', 1, 1, '2026-11-02 09:10:00', 0, 'Keep rescue inhaler accessible at all times'),
(7, 9, 'RHR-000001', 1, 1, '2026-12-10 10:05:00', 0, 'Rest and warm fluids');

-- 9. Prescription_Medicines
INSERT INTO Prescription_Medicines (prescription_id, medicine_name, dosage, frequency, duration_days, notes) VALUES
(1, 'Chloroquine', '250 mg', 'Twice daily', 3, 'Complete full course'),
(1, 'Paracetamol', '500 mg', 'Every 6 hours if fever', 5, 'Max 4 tablets/day'),
(2, 'Salbutamol Inhaler', '100 mcg', '2 puffs as needed', 14, 'Rinse mouth after use'),
(2, 'Cetirizine', '10 mg', 'Once at bedtime', 5, 'May cause drowsiness'),
(3, 'Ferrous Sulfate', '200 mg', 'Once daily', 60, 'After lunch'),
(3, 'Folic Acid', '5 mg', 'Once daily', 60, 'Morning'),
(4, 'Metformin', '500 mg', 'Twice daily', 30, 'With breakfast and dinner'),
(5, 'Amlodipine', '5 mg', 'Once daily', 30, 'Morning'),
(5, 'Telmisartan', '40 mg', 'Once daily', 30, 'Morning'),
(6, 'Budesonide Inhaler', '200 mcg', 'Twice daily', 30, 'Preventive therapy'),
(6, 'Prednisolone', '20 mg', 'Once daily', 5, 'Tapering course'),
(7, 'Paracetamol', '500 mg', 'Twice daily', 3, 'If mild fever or pain');

-- 10. Lab_Reports
INSERT INTO Lab_Reports (patient_id, visit_id, hospital_id, test_name, result_value, unit, normal_range, is_abnormal, report_date, verified_by_doctor_id, notes) VALUES
('RHR-000001', 1, 1, 'Malaria Rapid Antigen (Pv)', 'Positive', '', 'Negative', 1, '2026-08-10', 1, 'Confirmed P. vivax'),
('RHR-000002', 3, 1, 'Hemoglobin', '9.4', 'g/dL', '12.0 - 15.5', 1, '2026-09-12', 1, 'Moderate anemia'),
('RHR-000002', 8, 2, 'Hemoglobin', '10.6', 'g/dL', '12.0 - 15.5', 1, '2026-12-01', 2, 'Improving trend'),
('RHR-000003', 4, 2, 'Fasting Blood Glucose', '186', 'mg/dL', '70 - 100', 1, '2026-09-20', 2, 'High fasting glucose'),
('RHR-000003', 4, 2, 'HbA1c', '8.1', '%', '4.0 - 5.6', 1, '2026-09-20', 2, 'Uncontrolled diabetes'),
('RHR-000004', 6, 3, 'Platelet Count', '112000', '/uL', '150000 - 450000', 1, '2026-10-22', 3, 'Monitor daily'),
('RHR-000005', 7, 1, 'SpO2 Oxygen Saturation', '91', '%', '95 - 100', 1, '2026-11-02', 1, 'Improved to 97% post-nebulization');

-- 11. Consent (shows approved, pending, revoked, and expired scenarios!)
INSERT INTO Consent (consent_id, patient_id, hospital_id, requested_by_doctor_id, status, purpose, requested_date, granted_date, expiry_date) VALUES
(1, 'RHR-000001', 1, 1, 'approved', 'Primary care registration & treatment', '2026-08-01 09:00:00', '2026-08-01 09:05:00', DATE_ADD(CURDATE(), INTERVAL 180 DAY)),
(2, 'RHR-000001', 2, 2, 'approved', 'Follow-up bronchitis consultation at CHC Sitapur', '2026-10-04 10:00:00', '2026-10-04 12:00:00', DATE_ADD(CURDATE(), INTERVAL 60 DAY)),
(3, 'RHR-000001', 3, 3, 'pending', 'Specialist review of respiratory history', '2026-12-15 09:00:00', NULL, NULL),
(4, 'RHR-000002', 1, 1, 'approved', 'Routine anemia care', '2026-09-10 09:00:00', '2026-09-10 09:10:00', DATE_ADD(CURDATE(), INTERVAL 120 DAY)),
(5, 'RHR-000002', 2, 2, 'approved', 'Outreach follow-up lab check', '2026-11-28 11:00:00', '2026-11-28 15:00:00', DATE_ADD(CURDATE(), INTERVAL 90 DAY)),
(6, 'RHR-000003', 2, 2, 'approved', 'Diabetes management', '2026-09-18 10:00:00', '2026-09-18 10:30:00', DATE_ADD(CURDATE(), INTERVAL 120 DAY)),
(7, 'RHR-000003', 3, 3, 'approved', 'Hypertension follow-up', '2026-11-18 16:40:00', '2026-11-19 09:00:00', DATE_ADD(CURDATE(), INTERVAL 90 DAY)),
(8, 'RHR-000004', 3, 3, 'approved', 'Dengue outpatient follow-up', '2026-10-22 10:00:00', '2026-10-22 10:05:00', DATE_ADD(CURDATE(), INTERVAL 150 DAY)),
(9, 'RHR-000005', 1, 1, 'approved', 'Asthma primary care', '2026-11-01 08:00:00', '2026-11-01 08:05:00', DATE_ADD(CURDATE(), INTERVAL 180 DAY)),
(10, 'RHR-000005', 2, 2, 'revoked', 'Previous camp review (revoked by patient)', '2026-06-01 10:00:00', '2026-06-01 10:15:00', '2026-09-01');

-- 12. Access_Logs (including one realistic emergency access example)
INSERT INTO Access_Logs (user_id, doctor_id, hospital_id, patient_id, action_type, status, is_emergency, is_patient_notified, reason, ip_address, created_at) VALUES
(2, 1, 1, 'RHR-000001', 'record_view', 'success', 0, 0, 'Routine consultation review', '127.0.0.1', '2026-12-10 09:48:00'),
(3, 2, 2, 'RHR-000001', 'record_view', 'success', 0, 0, 'Approved consent review', '127.0.0.1', '2026-10-05 11:12:00'),
(4, 3, 3, 'RHR-000001', 'record_denied', 'denied', 0, 0, 'No active consent for District Hospital Kaveri', '127.0.0.1', '2026-12-15 08:55:00'),
(4, 3, 3, 'RHR-000003', 'emergency_access', 'success', 1, 1, 'Patient arrived with chest tightness and BP 170/105; urgent allergy check needed', '127.0.0.1', '2026-11-18 16:42:00'),
(1, NULL, NULL, NULL, 'login', 'success', 0, 0, 'Admin dashboard login', '127.0.0.1', '2026-12-18 09:00:00'),
(3, 2, 2, 'RHR-000002', 'offline_sync', 'success', 0, 0, 'Synced visit TXN-SEED-0008 from camp laptop', '127.0.0.1', '2026-12-01 12:15:00');

