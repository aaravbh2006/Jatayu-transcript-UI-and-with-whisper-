import json
import ollama
import copy

# 1. Load the transcript
with open("transcript.txt", "r", encoding="utf-8") as f:
    transcript = f.read()

# 2. Define the complete Jeena Sikho default schema in Python (all fields default to null or [])
DEFAULT_SCHEMA = {
  "metadata": {
    "visitId": None,
    "visitType": None,
    "timestamp": None,
    "timezone": None,
    "provider": { "doctorName": None, "doctorId": None },
    "language": None,
    "source": None,
    "version": None,
    "transcriptKey": None
  },
  "doctorInfo": {
    "emailID": None,
    "doctorID": None,
    "branchID": None,
    "firstName": None,
    "lastName": None,
    "clinicName": None,
    "clinicLocation": None,
    "doctorSpecialization": None,
    "clinicPincode": None,
    "remarks": None
  },
  "patientInfo": {
    "patientID": None,
    "firstName": None,
    "lastName": None,
    "gender": None,
    "age": None,
    "language": None,
    "remarks": None
  },
  "patientPresentation": {
    "chiefComplaint": [],
    "symptoms": [],
    "hpi": [],
    "socialHistory": [],
    "pastMedicalHistory": [],
    "familyHistory": [],
    "remarks": None
  },
  "medications": {
    "currentMedication": None,
    "doctorNotes": None,
    "surgeryHistory": None,
    "currentMedicines": []
  },
  "systemicReview": {
    "diabetes": {
      "status": None,
      "yearsIfDiabetic": None,
      "notes": None
    },
    "bloodPressure": {
      "status": None,
      "remarks": None
    },
    "thyroid": {
      "status": None,
      "remarks": None
    },
    "allergy": {
      "types": [],
      "details": None
    }
  },
  "specializedHistory": {
    "gynaecHistory": {
      "cycle": None,
      "flow": None,
      "pain": None,
      "discharge": None,
      "pregnancy": None,
      "miscarriage": None,
      "remarks": None
    },
    "mentalHealth": {
      "symptoms": [],
      "anxietyDetails": None,
      "depressionDetails": None,
      "sleepDetails": None,
      "stressLevel": None,
      "doctorNotes": None
    },
    "systemicNotes": {
      "gastro": { "symptoms": [], "remarks": None },
      "respiratory": { "symptoms": [], "remarks": None },
      "cardiac": { "symptoms": [], "remarks": None },
      "nervous": { "symptoms": [], "remarks": None },
      "urinary": { "symptoms": [], "remarks": None }
    }
  },
  "physicalExamination": {
    "balanceMobility": {
      "sitting": None,
      "standing": None,
      "walking": None,
      "remarks": None
    },
    "pain": {
      "site": None,
      "scale": None,
      "characteristics": [],
      "locationNotes": None,
      "remarks": None
    },
    "painMapping": [],
    "asthaVidhaPariksha": {
      "tongue": None,
      "pulse": None,
      "eyes": None,
      "nails": None,
      "vataNotes": None,
      "pittaNotes": None,
      "kaphaNotes": None,
      "overallPrakriti": None,
      "remarks": None
    }
  },
  "investigations": {
    "radiology": { "findings": [], "remarks": None },
    "laboratory": { "tests": [], "testsPrescribed": None, "remarks": None },
    "diagnosis": {
      "provisional": None,
      "provisionalConfidence": None,
      "final": None,
      "finalConfidence": None,
      "remarks": None,
      "stamp": { "Std_Code": None, "Std_Name": None }
    }
  },
  "treatmentPlan": {
    "patientEducation": None,
    "prescribedMedicines": [],
    "diet": None,
    "lifestyle": None,
    "yogaPranayama": None,
    "treatmentNotes": None
  },
  "progressMonitoring": {
    "visitNumber": None,
    "followUpRequired": None,
    "followUpDate": None,
    "progressNotes": None,
    "comparisonWithPreviousVisit": None,
    "overallImprovement": None
  },
  "progressTracking": {
    "overallCompletion": None,
    "sectionCompletion": {
      "patientPresentation": None,
      "medications": None,
      "systemicReview": None,
      "specializedHistory": None,
      "physicalExamination": None,
      "investigations": None,
      "treatmentPlan": None,
      "progressMonitoring": None
    },
    "completedSections": None,
    "sectionStatus": {
      "patientPresentation": None,
      "medications": None,
      "systemicReview": None,
      "specializedHistory": None,
      "physicalExamination": None,
      "investigations": None,
      "treatmentPlan": None,
      "progressMonitoring": None
    }
  }
}

# The target JSON schema structure provided to the LLM to guide hierarchy
schema_definition = """
{
  "patientInfo": {
    "age": "number (years) or null"
  },
  "patientPresentation": {
    "chiefComplaint": [
      {
        "complaint": "string",
        "confidence": "number or null"
      }
    ],
    "symptoms": ["string"],
    "hpi": ["string"],
    "familyHistory": ["string"]
  },
  "medications": {
    "currentMedicines": [
      {
        "medicineName": "string",
        "medicineDosage": "string or null"
      }
    ]
  },
  "treatmentPlan": {
    "patientEducation": "string (place doctor's warnings & advice here)",
    "prescribedMedicines": [
      {
        "medicineName": "string",
        "medicineDosage": "string or null"
      }
    ]
  },
  "progressMonitoring": {
    "followUpRequired": "string enum: ['YES', 'NO']",
    "progressNotes": "string (place follow-up timeline details here)"
  }
}
"""

user_prompt = f"""Read this transcript of a doctor-patient conversation and extract the clinical facts into a JSON object matching the schema below.

DIRECTIONS:
1. ONLY EXTRACT EXPLICIT DETAILS: Extract patient age, symptoms, complaints, medicines, doctor warnings, and follow-ups.
2. MATCH HIERARCHY: Your JSON output must match the structure of the JSON Schema below.
3. OMIT UNMENTIONED KEYS: Do NOT output keys or sections that are not discussed in the transcript (e.g. do not output patient names, doctor names, clinic location, BP, or diabetes).
4. CONVERSATIONAL MAPPING RULES:
   - Pain Triggers & Triggers: (e.g., "gets worse when climbing stairs") -> Place in `patientPresentation.symptoms` or `patientPresentation.hpi`.
   - Doctor Warnings: (e.g., "avoid strenuous activity", "go to emergency immediately if pain gets worse") -> Place in `treatmentPlan.patientEducation`.
   - Follow-up: (e.g., "come back in 2 days") -> Set `progressMonitoring.followUpRequired` to "YES" and write the details in `progressMonitoring.progressNotes`.

Transcript:
{transcript}

JSON Schema:
{schema_definition}

Provide ONLY the valid JSON response. No explanations, no markdown formatting, no backticks.
"""

print("Sending request to Ollama...")
response = ollama.chat(
    model="llama3.2:3b",
    messages=[
        {
            "role": "system",
            "content": (
                "You are a medical data extraction assistant. You must respond with only a valid JSON object. "
                "No explanations, no markdown, no backticks. Only output JSON keys for items explicitly "
                "discussed in the transcript using the matching schema hierarchy. Omit unmentioned fields entirely. "
                "Do not hallucinate names, dates, locations, or advice."
            )
        },
        {
            "role": "user",
            "content": user_prompt
        }
    ],
    format="json"
)

raw_content = response["message"]["content"]

# 4. Parse the LLM's output
extracted_data = {}
try:
    extracted_data = json.loads(raw_content)
    print("Successfully parsed extracted JSON from LLM!")
    print("\n--- Raw Extracted Data from LLM ---")
    print(json.dumps(extracted_data, indent=2))
    print("-----------------------------------\n")
except Exception as e:
    print(f"Warning: Response from LLM was not valid JSON: {e}")
    print(f"Raw Output: {raw_content}")

# 5. Programmatic Deep Merge function
def deep_merge(target, source):
    """Recursively merges source dict keys into target dict."""
    for key, value in source.items():
        if key in target:
            if isinstance(target[key], dict) and isinstance(value, dict):
                deep_merge(target[key], value)
            elif isinstance(target[key], list) and isinstance(value, list):
                target[key] = value
            else:
                target[key] = value

# Merge the extracted data into our full, clean schema
final_summary = copy.deepcopy(DEFAULT_SCHEMA)
deep_merge(final_summary, extracted_data)

# 6. Strict Post-Processing (Scrub any persistent name/place hallucinations)
def scrub_values(data):
    if isinstance(data, dict):
        for key, value in list(data.items()):
            if isinstance(value, str) and value.lower() in ["null", "none", "nil", "not mentioned"]:
                data[key] = None
            elif isinstance(value, (dict, list)):
                scrub_values(value)
    elif isinstance(data, list):
        for i, item in enumerate(data):
            if isinstance(item, str) and item.lower() in ["null", "none", "nil", "not mentioned"]:
                data[i] = None
            elif isinstance(item, (dict, list)):
                scrub_values(item)

scrub_values(final_summary)

hallucination_placeholders = ["john", "doe", "john doe", "smith", "dr. smith", "doctor smith", "12345", "drsmith@example.com"]

if final_summary["patientInfo"]["firstName"] and final_summary["patientInfo"]["firstName"].lower() in hallucination_placeholders:
    final_summary["patientInfo"]["firstName"] = None
if final_summary["patientInfo"]["lastName"] and final_summary["patientInfo"]["lastName"].lower() in hallucination_placeholders:
    final_summary["patientInfo"]["lastName"] = None
if final_summary["patientInfo"]["gender"] and final_summary["patientInfo"]["gender"] not in ["Male", "Female", "Other"]:
    final_summary["patientInfo"]["gender"] = None

provider = final_summary["metadata"]["provider"]
if provider and isinstance(provider, dict):
    if provider.get("doctorName") and provider["doctorName"].lower() in hallucination_placeholders:
        provider["doctorName"] = None
    if provider.get("doctorId") and provider["doctorId"].lower() in hallucination_placeholders:
        provider["doctorId"] = None

if final_summary["doctorInfo"]["firstName"] and final_summary["doctorInfo"]["firstName"].lower() in hallucination_placeholders:
    final_summary["doctorInfo"]["firstName"] = None

# branchID belongs under doctorInfo, not patientInfo (migrate legacy LLM output)
_legacy_branch = (
    final_summary["patientInfo"].pop("branchID", None)
    or final_summary["patientInfo"].pop("branchId", None)
)
if _legacy_branch and not final_summary["doctorInfo"].get("branchID"):
    final_summary["doctorInfo"]["branchID"] = _legacy_branch

# Save final clean output
with open("output_summary.json", "w", encoding="utf-8") as f:
    json.dump(final_summary, f, indent=2)

print("Saved output to output_summary.json")