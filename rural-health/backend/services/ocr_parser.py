"""
ocr_parser.py
Runs Tesseract OCR on an uploaded medical document image and attempts
heuristic extraction of:
  - Patient Name
  - Diagnosis
  - Medicines
  - Lab / Test Results

IMPORTANT: Extracted fields are strictly SUGGESTIONS for the doctor to review,
edit, and confirm before anything is saved as verified medical data.
"""
import os
import re
from PIL import Image, ImageOps, ImageFilter
import pytesseract
from config import Config

# Configure Tesseract executable path if explicitly provided and present
if Config.TESSERACT_CMD and os.path.exists(Config.TESSERACT_CMD):
    pytesseract.pytesseract.tesseract_cmd = Config.TESSERACT_CMD


def preprocess_image(image_path):
    """Lightweight preprocessing to improve OCR accuracy on rural clinic scans."""
    img = Image.open(image_path)
    img = ImageOps.grayscale(img)
    img = ImageOps.autocontrast(img)
    img = img.filter(ImageFilter.SHARPEN)
    return img


def run_ocr(image_path):
    """Run Tesseract OCR and return raw extracted text."""
    try:
        processed = preprocess_image(image_path)
        text = pytesseract.image_to_string(processed)
        return (text or "").strip()
    except pytesseract.TesseractNotFoundError as exc:
        raise RuntimeError(
            "Tesseract OCR executable not found. Please install Tesseract or set TESSERACT_CMD in .env."
        ) from exc


def parse_medical_text(raw_text):
    """
    Attempt to detect patient name, diagnosis, medicines, and lab/test results
    from OCR text using clean, readable regular expressions.
    """
    lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    parsed = {
        "patient_name": "",
        "diagnosis": "",
        "medicines": [],
        "test_results": [],
    }

    for line in lines:
        # Patient Name
        if not parsed["patient_name"]:
            m = re.match(
                r"^(?:patient\s*name|name|pt\.?\s*name)\s*[:\-]\s*(.+)$",
                line,
                re.IGNORECASE,
            )
            if m:
                parsed["patient_name"] = m.group(1).strip()
                continue

        # Diagnosis (tolerates occasional missing colon from noisy scans)
        m_diag = re.match(
            r"^(?:diagnosis|dx|impression|provisional\s*diagnosis|assessment)\s*(?:[:\-]\s*|\s+)(.+)$",
            line,
            re.IGNORECASE,
        )
        if m_diag:
            val = m_diag.group(1).strip()
            parsed["diagnosis"] = (
                f"{parsed['diagnosis']}; {val}" if parsed["diagnosis"] else val
            )
            continue

        # Medicines (e.g., "Tab. Paracetamol 500mg BD x 5 days", "Rx: Amoxicillin 250mg")
        if re.match(
            r"^(?:rx|med(?:icine)?s?|tab\.?|cap\.?|syp\.?|syrup|inj\.?)\b",
            line,
            re.IGNORECASE,
        ):
            cleaned = re.sub(r"^(?:rx|medicines?|meds?)\s*[:\-]?\s*", "", line, flags=re.IGNORECASE).strip()
            if cleaned:
                parsed["medicines"].append(cleaned)
            continue

        # Also catch dosage patterns like "Metformin 500 mg" or "Paracetamol500 mg"
        if re.search(r"\d+\s*(?:mg|mcg|ml|g|iu)\b", line, re.IGNORECASE) and not re.search(
            r"\b(?:hemoglobin|hb|glucose|sugar|bp|platelet|wbc|rbc|spo2|hba1c|creatinine)\b",
            line,
            re.IGNORECASE,
        ):
            cleaned_med = re.sub(r"^x\s+", "", line, flags=re.IGNORECASE).strip()
            if cleaned_med and cleaned_med not in parsed["medicines"]:
                parsed["medicines"].append(cleaned_med)
            continue

        # Lab / Test Results (e.g., "Hemoglobin: 10.2 g/dL", "Blood Glucose - 186 mg/dL", "BP: 140/90")
        m_test = re.match(
            r"^([A-Za-z][A-Za-z0-9\s\(\)\/]+?)\s*[:\-=]\s*([<>]?\d[\d\.,\/]*\s*(?:g\/dL|mg\/dL|%|\/uL|mmHg|bpm|°F|°C|mmol\/L)?|Positive|Negative|Normal|Abnormal)\b(.*)$",
            line,
            re.IGNORECASE,
        )
        if m_test:
            label = m_test.group(1).strip()
            if label.lower() not in ("date", "age", "phone", "id", "patient id", "rx", "reg no", "visit date"):
                parsed["test_results"].append(
                    {
                        "test_name": label,
                        "result_value": m_test.group(2).strip(),
                        "notes": m_test.group(3).strip(" -;"),
                    }
                )

    return parsed
