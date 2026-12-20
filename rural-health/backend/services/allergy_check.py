"""
allergy_check.py
Checks prescribed medicines against the patient's recorded allergies.
Includes common drug-class cross-sensitivity keywords so warnings catch real risks
(e.g., Penicillin allergy warning on Amoxicillin/Ampicillin).
"""
import db

CROSS_REACTIVITY_GROUPS = {
    "penicillin": ["penicillin", "amoxicillin", "ampicillin", "augmentin", "piperacillin", "cloxacillin"],
    "sulfa": ["sulfa", "sulfamethoxazole", "cotrimoxazole", "bactrim", "sulfasalazine"],
    "nsaid": ["aspirin", "ibuprofen", "diclofenac", "naproxen", "nsaid", "combiflam", "aceclofenac"],
    "aspirin": ["aspirin", "ecosprin", "disprin", "ibuprofen"],
    "ibuprofen": ["ibuprofen", "brufen", "combiflam", "aspirin", "diclofenac"],
    "amoxicillin": ["amoxicillin", "penicillin", "ampicillin", "augmentin"],
    "cephalosporin": ["cefixime", "ceftriaxone", "cephalexin", "cefuroxime"],
}


def check_patient_allergies(patient_id, medicines):
    """
    Compare a list of medicine dicts (or strings) against patient's Allergies rows.
    Returns a list of matched warning dicts.
    """
    allergies = db.fetch_all(
        """
        SELECT allergy_id, allergen, reaction, severity
        FROM Allergies
        WHERE patient_id = %s
        """,
        (patient_id,),
    )
    if not allergies:
        return []

    warnings = []
    seen = set()

    for med in medicines:
        med_name = (med.get("medicine_name", "") if isinstance(med, dict) else str(med)).strip()
        med_lower = med_name.lower()
        if not med_lower:
            continue

        for allergy in allergies:
            allergen = (allergy.get("allergen") or "").strip()
            allergen_lower = allergen.lower()
            if not allergen_lower:
                continue

            matched = False
            match_reason = ""

            # Direct substring match either way
            if allergen_lower in med_lower or med_lower in allergen_lower:
                matched = True
                match_reason = f"Direct match with recorded allergy '{allergen}'"
            else:
                # Cross-reactivity drug class check
                for group_key, members in CROSS_REACTIVITY_GROUPS.items():
                    if group_key in allergen_lower or any(m in allergen_lower for m in members):
                        if any(m in med_lower for m in members):
                            matched = True
                            match_reason = f"Cross-reactivity risk with recorded allergy '{allergen}'"
                            break

            dedup_key = (med_lower, allergen_lower)
            if matched and dedup_key not in seen:
                seen.add(dedup_key)
                warnings.append(
                    {
                        "medicine_name": med_name,
                        "allergen": allergen,
                        "severity": allergy["severity"],
                        "reaction": allergy.get("reaction") or "Possible allergic reaction",
                        "reason": match_reason,
                    }
                )

    return warnings

