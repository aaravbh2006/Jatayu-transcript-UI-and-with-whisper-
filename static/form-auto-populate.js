/**
 * Form Auto-Populate Service - CANONICAL NESTED SCHEMA ONLY
 * Completely refactored to use ONLY the canonical nested schema from jeenasikho-draft-structure_New.json
 * NO backward compatibility with old flat schema
 * @version 3.0.0 - Canonical schema only
 */

const FormAutoPopulateService = (() => {
  "use strict";

  console.log("[FormAutoPopulate] Service initializing - Canonical schema only");

  // ========================================
  // 1. HELPERS
  // ========================================

  /**
   * Safe nested value retrieval using dot notation
   * @param {Object} obj - Object to traverse
   * @param {string} path - Dot-separated path (e.g., "medications.medicineTable")
   * @param {*} fallback - Default value if path not found
   * @returns {*} Value at path or fallback
   */
  const getNestedValue = (obj, path, fallback = "") => {
    if (!obj || typeof obj !== "object") return fallback;
    if (!path) return fallback;
    const keys = path.split(".");
    let value = obj;
    for (const key of keys) {
      value = value?.[key];
      if (value === undefined) return fallback;
    }
    return value ?? fallback;
  };

  /**
   * Ensure canonical placement of fields (e.g. branchID under doctorInfo).
   * Moves patientInfo.branchID/branchId → doctorInfo.branchID.
   */
  const normalizeCanonicalSchema = (data) => {
    if (!data || typeof data !== "object") return data;

    const patientInfo = data.patientInfo || {};
    data.patientInfo = patientInfo;
    const doctorInfo = data.doctorInfo || {};
    data.doctorInfo = doctorInfo;

    const legacyBranch =
      patientInfo.branchID !== undefined
        ? patientInfo.branchID
        : patientInfo.branchId !== undefined
          ? patientInfo.branchId
          : null;

    if (legacyBranch != null && legacyBranch !== "") {
      delete patientInfo.branchID;
      delete patientInfo.branchId;
      if (!doctorInfo.branchID) {
        doctorInfo.branchID = legacyBranch;
      }
    }

    if (doctorInfo.branchId && !doctorInfo.branchID) {
      doctorInfo.branchID = doctorInfo.branchId;
      delete doctorInfo.branchId;
    }

    return data;
  };

  const getTargetWindow = () => {
    if (document.getElementById("chiefComplaint")) {
      return window;
    }
    const frame = document.getElementById("dataFrame");
    if (frame && frame.contentWindow) {
      return frame.contentWindow;
    }
    return window;
  };

  const getTargetDocument = () => {
    const targetWindow = getTargetWindow();
    return targetWindow.document || document;
  };

  // ========================================
  // 2. CANONICAL FIELD MAPPINGS
  // ========================================
  // Schema Path → Form Field ID
  const CANONICAL_FIELD_MAPPINGS = {
    // Patient Presentation
    "patientPresentation.chiefComplaint": "chiefComplaint",
    "patientPresentation.symptoms": "symptoms",
    "patientPresentation.hpi": "hpi",
    "patientPresentation.socialHistory": "socialHistory",
    "patientPresentation.pastMedicalHistory": "pastMedicalHistory",
    "patientPresentation.familyHistory": "familyHistory",
    "patientPresentation.remarks": "presentationRemarks",

    // Progress Monitoring → Follow-Up sidebar
    "progressMonitoring.followUpDate": "followUpDate",
    "progressMonitoring.progressNotes": "followUpRemarks",
    "progressMonitoring.visitNumber": "visitNumber",

    // Medications
    "medications.currentMedication": "currentMedicationPill",
    "medications.doctorNotes": "doctorNotes",
    "medications.surgeryHistory": "surgeryHistory",

    // Systemic Review
    "systemicReview.diabetes.status": "diabetesPill",
    "systemicReview.diabetes.yearsIfDiabetic": "diabetesYears",
    "systemicReview.diabetes.notes": "diabetesNotes",
    "systemicReview.bloodPressure.status": "bpStatusPill",
    "systemicReview.bloodPressure.remarks": "bpRemarks",
    "systemicReview.thyroid.status": "thyroidPill",
    "systemicReview.thyroid.remarks": "thyroidRemarks",
    "systemicReview.allergy.types": "allergyPill",
    "systemicReview.allergy.details": "allergyDetails",

    // Specialized History - Gynaec
    "specializedHistory.gynaecHistory.cycle": "gynaecCyclePill",
    "specializedHistory.gynaecHistory.flow": "gynaecFlowPill",
    "specializedHistory.gynaecHistory.pain": "gynaecPain",
    "specializedHistory.gynaecHistory.discharge": "gynaecDischarge",
    "specializedHistory.gynaecHistory.pregnancy": "gynaecPregnancy",
    "specializedHistory.gynaecHistory.miscarriage": "gynaecMiscarriage",
    "specializedHistory.gynaecHistory.remarks": "gynaecRemarks",

    // Specialized History - Mental Health
    "specializedHistory.mentalHealth.symptoms": "mentalHealthPills",
    "specializedHistory.mentalHealth.anxietyDetails": "anxietyDetails",
    "specializedHistory.mentalHealth.depressionDetails": "depressionDetails",
    "specializedHistory.mentalHealth.sleepDetails": "sleepDetails",
    "specializedHistory.mentalHealth.stressLevel": "stressLevelPill",
    "specializedHistory.mentalHealth.doctorNotes": "mentalHealthRemarks",

    // Specialized History - Systemic Notes
    "specializedHistory.systemicNotes.gastro.symptoms": "gastroPills",
    "specializedHistory.systemicNotes.gastro.remarks": "gastroRemarks",
    "specializedHistory.systemicNotes.respiratory.symptoms": "respiratoryPills",
    "specializedHistory.systemicNotes.respiratory.remarks": "respiratoryRemarks",
    "specializedHistory.systemicNotes.cardiac.symptoms": "cardiacPills",
    "specializedHistory.systemicNotes.cardiac.remarks": "cardiacRemarks",
    "specializedHistory.systemicNotes.nervous.symptoms": "nervousPills",
    "specializedHistory.systemicNotes.nervous.remarks": "nervousRemarks",
    "specializedHistory.systemicNotes.urinary.symptoms": "urinaryPills",
    "specializedHistory.systemicNotes.urinary.remarks": "urinaryRemarks",

    // Physical Examination - Balance/Mobility
    "physicalExamination.balanceMobility.sitting": "sittingPill",
    "physicalExamination.balanceMobility.standing": "standingPill",
    "physicalExamination.balanceMobility.walking": "walkingPill",
    "physicalExamination.balanceMobility.remarks": "balanceRemarks",

    // Physical Examination - Pain
    "physicalExamination.pain.site": "painSite",
    "physicalExamination.pain.locationNotes": "painLocationNotes",

    // Physical Examination - Ashta Vidha Pariksha
    "physicalExamination.asthaVidhaPariksha.tongue": "tongue",
    "physicalExamination.asthaVidhaPariksha.pulse": "pulse",
    "physicalExamination.asthaVidhaPariksha.eyes": "eyes",
    "physicalExamination.asthaVidhaPariksha.nails": "nails",
    "physicalExamination.asthaVidhaPariksha.vataNotes": "vataNotes",
    "physicalExamination.asthaVidhaPariksha.pittaNotes": "pittaNotes",
    "physicalExamination.asthaVidhaPariksha.kaphaNotes": "kaphaNotes",
    "physicalExamination.asthaVidhaPariksha.overallPrakriti": "overallPrakriti",

    // Investigations - Radiology
    "investigations.radiology.findings": "radiologyPills",
    "investigations.radiology.remarks": "radiologyRemarks",

    // Investigations - Laboratory
    "investigations.laboratory.tests": "labTestsPills",
    "investigations.laboratory.testsPrescribed": "labTestsPrescribed",

    // Investigations - Diagnosis
    "investigations.diagnosis.provisional": "provisionalDiagnosis",
    "investigations.diagnosis.final": "finalDiagnosis",

    // Treatment Plan
    "treatmentPlan.patientEducation": "patientEducation",
    "treatmentPlan.diet": "dietAdvice",
    "treatmentPlan.lifestyle": "lifestyleChanges",
    "treatmentPlan.yogaPranayama": "yogaPranayama",
    "treatmentPlan.treatmentNotes": "treatmentNotes",
  };

  const GENDER_ENUM = ["Male", "Female", "Other"];

  const formatValueToText = (value) => {
    if (value === undefined || value === null || value === "") return "";
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === "object" && item !== null) {
            return item.complaint || item.type || item.name || item.text || "";
          }
          return String(item);
        })
        .filter(Boolean)
        .join("\n");
    }
    if (typeof value === "object") return "";
    return String(value);
  };

  /**
   * Gender ONLY from patientInfo.gender — never from transcript
   */
  const normalizeGender = (raw) => {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    for (const option of GENDER_ENUM) {
      if (option.toLowerCase() === trimmed.toLowerCase()) return option;
    }
    return null;
  };

  const populateGender = (summary) => {
    const doc = getTargetDocument();
    const rawGender = getNestedValue(summary, "patientInfo.gender", null);
    const gender = normalizeGender(rawGender);
    if (!gender) return { genderSet: false };

    const select = doc.getElementById("gender");
    if (!select) return { genderSet: false };

    select.value = gender;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    console.log(`[FormAutoPopulate] ✓ Gender from patientInfo.gender: ${gender}`);
    return { genderSet: true, gender };
  };

  /**
   * Build composite values for top-card data-populate keys
   */
  const buildTopCardValueMap = (summary) => {
    const pi = summary.patientInfo || {};
    const di = summary.doctorInfo || {};
    const md = summary.metadata || {};
    const inv = summary.investigations || {};
    const tp = summary.treatmentPlan || {};
    const vitals = summary.vitals || {};

    const firstName = pi.firstName || "";
    const lastName = pi.lastName || "";
    const fullName = [firstName, lastName].filter(Boolean).join(" ");

    const metaParts = [];
    if (pi.patientID) metaParts.push(`ID: ${pi.patientID}`);
    if (pi.age !== undefined && pi.age !== null && pi.age !== "") {
      metaParts.push(`Age: ${pi.age} Years`);
    }
    if (pi.gender) metaParts.push(`Gender: ${pi.gender}`);

    const doctorName = [di.firstName, di.lastName].filter(Boolean).join(" ");

    let timestampDisplay = md.timestamp || "";
    if (timestampDisplay && typeof timestampDisplay === "string") {
      try {
        const d = new Date(timestampDisplay);
        if (!isNaN(d.getTime())) {
          timestampDisplay = d.toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
        }
      } catch {
        /* keep raw */
      }
    }

    const map = {
      "patientInfo.fullName": fullName || null,
      "patientInfo.meta": metaParts.length ? metaParts.join(" • ") : null,
      "patientInfo.patientID": pi.patientID || null,
      "doctorInfo.branchID": di.branchID || di.branchId || null,
      "patientInfo.remarks": pi.remarks || null,
      "patientInfo.language": pi.language || null,
      "metadata.visitId": md.visitId || null,
      "metadata.visitType": md.visitType || null,
      "metadata.timestamp": timestampDisplay || null,
      "doctorInfo.fullName": doctorName || null,
      "doctorInfo.clinicName": di.clinicName || null,
      "investigations.diagnosis.final": inv.diagnosis?.final || null,
      "investigations.diagnosis.provisional": inv.diagnosis?.provisional || null,
      "treatmentPlan.treatmentNotes": tp.treatmentNotes || null,
      "vitals.bloodPressure":
        vitals.bloodPressure || vitals.bp || vitals.BP || null,
      "vitals.sugarLevel":
        vitals.sugarLevel || vitals.bloodSugar || vitals.glucose || null,
      "vitals.temperature": vitals.temperature || vitals.temp || null,
      "vitals.heartRate": vitals.heartRate || vitals.pulse || vitals.hr || null,
    };

    return map;
  };

  const populateTopCards = (summary) => {
    const doc = getTargetDocument();
    const valueMap = buildTopCardValueMap(summary);
    let populated = 0;

    doc.querySelectorAll("[data-populate]").forEach((el) => {
      const key = el.dataset.populate;
      let val = valueMap[key];
      if (val === undefined || val === null || val === "") {
        val = getNestedValue(summary, key, null);
        if (typeof val === "object") val = formatValueToText(val) || null;
      }
      if (val !== undefined && val !== null && val !== "") {
        el.textContent = String(val);
        populated++;
      }
    });

    console.log(`[FormAutoPopulate] ✓ Top cards: ${populated} values set`);
    return { topCardsPopulated: populated };
  };

  // ========================================
  // 3. FIELD POPULATION
  // ========================================

  /**
   * Populate textarea/input fields from canonical schema
   */
  const populateFields = (summary) => {
    const doc = getTargetDocument();
    let fieldsPopulated = 0;
    const errors = [];

    const testId = "chiefComplaint";
    const testElement = doc.getElementById(testId);
    if (!testElement) {
      console.warn(`[FormAutoPopulate] WARNING: Test element #${testId} not found. DOM context issue?`);
    }

    for (const [schemaPath, fieldId] of Object.entries(CANONICAL_FIELD_MAPPINGS)) {
      if (fieldId.includes("Pill")) continue;

      const value = getNestedValue(summary, schemaPath);
      if (value === undefined || value === null || value === "") continue;

      const textValue = formatValueToText(value);
      if (!textValue) continue;

      try {
        const field = doc.getElementById(fieldId);
        if (field) {
          field.value = textValue;
          field.dispatchEvent(new Event("input", { bubbles: true }));
          field.dispatchEvent(new Event("change", { bubbles: true }));
          fieldsPopulated++;
          console.log(`[FormAutoPopulate] ✓ ${fieldId}`);
        } else {
          errors.push(`${fieldId} not found`);
        }
      } catch (e) {
        errors.push(`${fieldId}: ${e.message}`);
      }
    }

    if (errors.length > 0) {
      console.warn(`[FormAutoPopulate] ${errors.length} field errors:`, errors.join(", "));
    }

    return { fieldsPopulated, errors };
  };

  // ========================================
  // 4. VITALS POPULATION
  // ========================================

  /**
   * Parse BP from "150/92" format to { systolic, diastolic }
   */
  const parseBP = (bpText) => {
    if (!bpText || typeof bpText !== "string") return null;
    const match = bpText.match(/(\d+)\s*\/\s*(\d+)/);
    if (!match) return null;
    return {
      systolic: parseInt(match[1], 10),
      diastolic: parseInt(match[2], 10),
    };
  };

  /**
   * Populate vitals (extension key summary.vitals — not in core schema yet)
   */
  const populateVitals = (summary) => {
    const vitals = summary.vitals;
    if (!vitals || typeof vitals !== "object") {
      return { vitalsPopulated: 0 };
    }
    const keys = ["bloodPressure", "sugarLevel", "temperature", "heartRate"];
    let count = 0;
    keys.forEach((k) => {
      const el = getTargetDocument().querySelector(`[data-populate="vitals.${k}"]`);
      if (el && el.textContent && el.textContent !== "—") count++;
    });
    return { vitalsPopulated: count };
  };

  const normalizePainMarksForUi = (marks) => {
    if (!Array.isArray(marks)) return [];
    return marks
      .map((item, idx) => {
        if (!item || typeof item !== "object") return null;
        if (item.view && (item.xPercent !== undefined || item.xPct !== undefined)) {
          return {
            ...item,
            id: item.id || `mark_${idx}`,
            xPercent: item.xPercent ?? item.xPct ?? 50,
            yPercent: item.yPercent ?? item.yPct ?? 50,
            markerType: item.markerType || item.type || "pain",
          };
        }
        const loc = item.location || item.site || "";
        const label = item.type || item.label || `Mark ${idx + 1}`;
        let view = "back";
        let bodyZone = "center-lower";
        let xPercent = 50;
        let yPercent = 72;
        const ll = loc.toLowerCase();
        if (ll.includes("left") && ll.includes("lower")) {
          bodyZone = "left-lower";
          xPercent = 28;
        } else if (ll.includes("right") && ll.includes("lower")) {
          bodyZone = "right-lower";
          xPercent = 72;
        }
        return {
          id: item.id || `mark_${idx}`,
          view,
          markerType: "pain",
          bodyZone,
          bodyHalf: bodyZone.includes("left") ? "left" : bodyZone.includes("right") ? "right" : "center",
          bodyVertical: bodyZone.includes("upper") ? "upper" : "lower",
          xPercent,
          yPercent,
          bilateralSymmetry: false,
          notes: `${label}: ${loc}`.trim(),
        };
      })
      .filter(Boolean);
  };

  const populatePainMapping = (summary) => {
    const doc = getTargetDocument();
    const rawMarks = getNestedValue(summary, "physicalExamination.painMapping", []);
    const pain = summary.physicalExamination?.pain || {};
    const marks = normalizePainMarksForUi(rawMarks);

    if (!marks.length) return { painMarksPopulated: 0 };

    const marksField = doc.getElementById("painMarks");
    if (marksField) {
      marksField.value = JSON.stringify(marks);
      marksField.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const painSite = doc.getElementById("painSite");
    if (painSite && pain.site && !painSite.value) {
      painSite.value = pain.site;
      painSite.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const painNotes = doc.getElementById("painLocationNotes");
    if (painNotes) {
      const noteLines = marks.map((m) => m.notes).filter(Boolean);
      const combined = [pain.locationNotes, noteLines.join("\n")].filter(Boolean).join("\n");
      if (combined && !painNotes.value) {
        painNotes.value = combined;
        painNotes.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (pain.locationNotes && !painNotes.value) {
        painNotes.value = pain.locationNotes;
        painNotes.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    const targetWindow = getTargetWindow();
    targetWindow.ClinicalUI?.applyPainMarksFromStorage?.();

    console.log(`[FormAutoPopulate] ✓ Pain mapping: ${marks.length} marks`);
    return { painMarksPopulated: marks.length };
  };

  const populateFollowUp = (summary) => {
    const doc = getTargetDocument();
    const pm = summary.progressMonitoring || {};
    let populated = 0;

    const dateEl = doc.getElementById("followUpDate");
    if (dateEl && pm.followUpDate) {
      dateEl.value = pm.followUpDate;
      dateEl.dispatchEvent(new Event("change", { bubbles: true }));
      populated++;
    }

    const remarksEl = doc.getElementById("followUpRemarks");
    if (remarksEl) {
      const parts = [
        pm.progressNotes,
        pm.comparisonWithPreviousVisit,
        pm.overallImprovement ? `Overall: ${pm.overallImprovement}` : "",
        pm.followUpRequired === "YES" ? "Follow-up required" : "",
      ].filter(Boolean);
      if (parts.length) {
        remarksEl.value = parts.join("\n");
        remarksEl.dispatchEvent(new Event("change", { bubbles: true }));
        populated++;
      }
    }

    const visitEl = doc.getElementById("visitNumber");
    if (visitEl && pm.visitNumber) {
      visitEl.value = String(pm.visitNumber);
      visitEl.dispatchEvent(new Event("change", { bubbles: true }));
      populated++;
    }

    doc.querySelectorAll('[data-populate="progressMonitoring.followUpDate"]').forEach((el) => {
      if (pm.followUpDate) el.textContent = pm.followUpDate;
    });

    return { followUpPopulated: populated };
  };

  const populatePatientFiles = (summary) => {
    const doc = getTargetDocument();
    const list = doc.getElementById("patientFilesList");
    if (!list) return { filesPopulated: 0 };

    const files = summary.patientFiles || summary.patientInfo?.files || [];
    if (!Array.isArray(files) || !files.length) return { filesPopulated: 0 };

    list.innerHTML = "";
    files.forEach((file) => {
      const name =
        typeof file === "string" ? file : file.name || file.fileName || "File";
      const size =
        typeof file === "object" && file.size ? file.size : file.fileSize || "";
      const li = doc.createElement("li");
      li.innerHTML = `<span class="file-name">${escapeHtml(name)}</span><span class="file-size">${escapeHtml(size)}</span>`;
      list.appendChild(li);
    });

    return { filesPopulated: files.length };
  };

  const populateDietPlan = (summary) => {
    const doc = getTargetDocument();
    const container = doc.getElementById("dietPlanSummary");
    if (!container) return { dietPopulated: 0 };

    const dietPlan = summary.dietPlan;
    const dietText = getNestedValue(summary, "treatmentPlan.diet", "");

    if (dietPlan && typeof dietPlan === "object") {
      const parts = [];
      if (dietPlan.schedule) parts.push(`<p><strong>Schedule:</strong> ${escapeHtml(String(dietPlan.schedule))}</p>`);
      if (dietPlan.items) parts.push(`<p>${escapeHtml(String(dietPlan.items))}</p>`);
      if (dietPlan.notes) parts.push(`<p><em>${escapeHtml(String(dietPlan.notes))}</em></p>`);
      if (parts.length) {
        container.innerHTML = parts.join("");
        return { dietPopulated: 1 };
      }
    }

    if (dietText) {
      container.innerHTML = `<p>${escapeHtml(dietText)}</p>`;
      return { dietPopulated: 1 };
    }

    return { dietPopulated: 0 };
  };

  const populateTherapies = (summary) => {
    const therapies = summary.therapies;
    if (!Array.isArray(therapies) || !therapies.length) {
      return { therapiesPopulated: 0 };
    }

    const targetWindow = getTargetWindow();
    if (targetWindow.ClinicalUI?.setTherapies) {
      targetWindow.ClinicalUI.setTherapies(therapies);
      console.log(`[FormAutoPopulate] ✓ Therapies: ${therapies.length}`);
      return { therapiesPopulated: therapies.length };
    }
    return { therapiesPopulated: 0 };
  };

  const escapeHtml = (str) => {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  };

  // ========================================
  // 5. MEDICINE TABLE POPULATION
  // ========================================

  /**
   * Filter invalid medicine rows (garbage from backend)
   */
  const isValidMedicine = (med) => {
    if (!med || typeof med !== "object") return false;
    const invalidPatterns = [
      "strength not mentioned",
      "route not mentioned",
      "frequency not mentioned",
      "duration not mentioned",
    ];
    const name = med.medicineName?.toLowerCase() || "";
    return !invalidPatterns.some((pattern) => name.includes(pattern));
  };

  /**
   * Populate current medicines table from medications.currentMedicines
   */
  const populateMedicineTable = (summary) => {
    const doc = getTargetDocument();
    // Debug: show what the LLM actually returned for medications
    const rawMeds = summary?.medications;
    console.log("[FormAutoPopulate] DEBUG medications object:", JSON.stringify(rawMeds, null, 2));
    console.log("[FormAutoPopulate] DEBUG treatmentPlan.prescribedMedicines:", JSON.stringify(summary?.treatmentPlan?.prescribedMedicines, null, 2));
    const medicines = getNestedValue(summary, "medications.currentMedicines", []);
    console.log("[FormAutoPopulate] DEBUG resolved currentMedicines:", JSON.stringify(medicines, null, 2));

    if (!Array.isArray(medicines) || medicines.length === 0) {
      console.log("[FormAutoPopulate] No current medicines in medications.currentMedicines");
      return { medicinesPopulated: 0 };
    }

    const validMedicines = medicines.filter(isValidMedicine);

    if (validMedicines.length === 0) {
      console.log("[FormAutoPopulate] All medicines filtered out (invalid entries)");
      return { medicinesPopulated: 0 };
    }

    try {
      const targetWindow = getTargetWindow();
      if (targetWindow.ClinicalUI?.appendMedicineRowsStructured) {
        targetWindow.ClinicalUI.appendMedicineRowsStructured(validMedicines);
        console.log(`[FormAutoPopulate] ✓ Populated ${validMedicines.length} current medicines from medications.currentMedicines`);
        return { medicinesPopulated: validMedicines.length };
      }

      const table = doc.getElementById("medicineTable");
      if (table) {
        const tbody = table.querySelector("tbody") || table;
        validMedicines.forEach((med) => {
          const row = doc.createElement("tr");
          row.innerHTML = `<td><input value="${escapeHtml(med.medicineName || "")}"></td><td><input value="${escapeHtml(med.medicineDosage || "")}"></td><td><input value="${escapeHtml(med.medicineFrequency || "")}"></td><td><input value="${escapeHtml(med.medicineTiming || "")}"></td><td><input value="${escapeHtml(med.medicineDuration || "")}"></td>`;
          tbody.appendChild(row);
        });
        console.log(`[FormAutoPopulate] ✓ Populated ${validMedicines.length} current medicines (fallback DOM)`);
        return { medicinesPopulated: validMedicines.length };
      }
      return { medicinesPopulated: 0 };
    } catch (e) {
      console.error("[FormAutoPopulate] Current medicine population error:", e.message);
      return { medicinesPopulated: 0 };
    }
  };

  /**
   * Populate treatment medicines table from treatmentPlan.prescribedMedicines
   */
  const populateTreatmentMedicines = (summary) => {
    const doc = getTargetDocument();
    const medicines = getNestedValue(summary, "treatmentPlan.prescribedMedicines", []);

    if (!Array.isArray(medicines) || medicines.length === 0) {
      console.log("[FormAutoPopulate] No prescribed medicines in treatmentPlan.prescribedMedicines");
      return { treatmentMedicinesPopulated: 0 };
    }

    const validMedicines = medicines.filter(isValidMedicine);

    if (validMedicines.length === 0) {
      console.log("[FormAutoPopulate] All treatment medicines filtered out (invalid entries)");
      return { treatmentMedicinesPopulated: 0 };
    }

    try {
      const targetWindow = getTargetWindow();
      if (targetWindow.ClinicalUI?.appendTreatmentMedicineRowsStructured) {
        targetWindow.ClinicalUI.appendTreatmentMedicineRowsStructured(validMedicines);
        console.log(`[FormAutoPopulate] ✓ Populated ${validMedicines.length} prescribed medicines from treatmentPlan.prescribedMedicines`);
        return { treatmentMedicinesPopulated: validMedicines.length };
      }

      const table = doc.getElementById("treatmentMedicineTable");
      if (table) {
        const tbody = table.querySelector("tbody") || table;
        validMedicines.forEach((med) => {
          const row = doc.createElement("tr");
          row.innerHTML = `<td><input value="${escapeHtml(med.medicineName || "")}"></td><td><input value="${escapeHtml(med.medicineDosage || "")}"></td><td><input value="${escapeHtml(med.medicineFrequency || "")}"></td><td><input value="${escapeHtml(med.medicineTiming || "")}"></td><td><input value="${escapeHtml(med.medicineDuration || "")}"></td>`;
          tbody.appendChild(row);
        });
        console.log(`[FormAutoPopulate] ✓ Populated ${validMedicines.length} prescribed medicines (fallback DOM)`);
        return { treatmentMedicinesPopulated: validMedicines.length };
      }
      return { treatmentMedicinesPopulated: 0 };
    } catch (e) {
      console.error("[FormAutoPopulate] Prescribed medicine population error:", e.message);
      return { treatmentMedicinesPopulated: 0 };
    }
  };

  // ========================================
  // 6. PILL ACTIVATION
  // ========================================

  const SINGLE_SELECT_EXACT_GROUPS = new Set([
    "currentMedication",
    "diabetes",
    "bloodPressure",
    "thyroid",
    "stressLevel",
    "balanceSitting",
    "balanceStanding",
    "balanceWalking",
    "painScale",
    "gynaecCycle",
    "gynaecFlow",
  ]);

  const activatePill = (group, value, options = {}) => {
    if (!group || value === undefined || value === null || value === "") return false;
    const strVal = String(value).trim();
    if (!strVal || strVal === "None") return false;

    const doc = getTargetDocument();
    let pills = doc.querySelectorAll(`[data-group="${group}"].pill`);
    if (pills.length === 0) {
      pills = doc.querySelectorAll(`[data-group="${group}"]`);
    }
    if (pills.length === 0) return false;

    const valueLower = strVal.toLowerCase();
    const exactOnly =
      options.exactOnly !== undefined
        ? options.exactOnly
        : SINGLE_SELECT_EXACT_GROUPS.has(group);
    const isSingleSelect = SINGLE_SELECT_EXACT_GROUPS.has(group);

    let bestMatch = null;

    for (const pill of pills) {
      const pillValue = (pill.dataset.value || pill.textContent || "").toLowerCase().trim();
      if (pillValue === valueLower) {
        bestMatch = pill;
        break;
      }
      if (!exactOnly) {
        if (pillValue.startsWith(valueLower)) {
          bestMatch = pill;
        } else if (!bestMatch && pillValue.includes(valueLower)) {
          bestMatch = pill;
        }
      }
    }

    if (!bestMatch) return false;

    try {
      if (isSingleSelect) {
        const container = bestMatch.parentElement;
        if (container) {
          container.querySelectorAll(`[data-group="${group}"].pill`).forEach((p) => {
            p.classList.remove("selected");
          });
        }
      }
      bestMatch.classList.add("selected");
      bestMatch.dispatchEvent(
        new CustomEvent("pillSelected", {
          detail: { group, value: bestMatch.dataset.value, selected: true },
          bubbles: true,
        })
      );
      console.log(`[FormAutoPopulate] ✓ Pill: ${group}=${strVal}`);
      return true;
    } catch (e) {
      bestMatch.classList.add("selected");
      return false;
    }
  };

  /**
   * Populate pills from canonical schema
   */
  const populatePills = (summary) => {
    let pillsActivated = 0;
    const errors = [];

    console.log("[FormAutoPopulate] Activating pills from canonical schema...");

    try {
      let currentMedication = getNestedValue(summary, "medications.currentMedication");
      if (!currentMedication || currentMedication === "NO") {
        const meds = getNestedValue(summary, "medications.currentMedicines", []);
        if (Array.isArray(meds) && meds.length > 0) currentMedication = "YES";
      }
      if (currentMedication) {
        if (activatePill("currentMedication", currentMedication)) pillsActivated++;
      }
    } catch (e) {
      errors.push(`Error activating medication pills: ${e.message}`);
    }

    try {
      let diabetesStatus = getNestedValue(summary, "systemicReview.diabetes.status");
      if (!diabetesStatus || diabetesStatus === "NO") {
        const years = getNestedValue(summary, "systemicReview.diabetes.yearsIfDiabetic");
        if (years && String(years).trim()) diabetesStatus = "YES";
      }
      if (diabetesStatus) {
        if (activatePill("diabetes", diabetesStatus)) pillsActivated++;
      }

      const bpStatus = getNestedValue(summary, "systemicReview.bloodPressure.status");
      if (bpStatus) {
        if (activatePill("bloodPressure", bpStatus)) pillsActivated++;
      }

      const thyroidStatus = getNestedValue(summary, "systemicReview.thyroid.status");
      if (thyroidStatus) {
        if (activatePill("thyroid", thyroidStatus)) pillsActivated++;
      }

      const allergyTypes = getNestedValue(summary, "systemicReview.allergy.types", []);
      if (Array.isArray(allergyTypes)) {
        for (const allergy of allergyTypes) {
          const allergyVal = typeof allergy === "object" && allergy !== null ? allergy.type : allergy;
          if (allergyVal && allergyVal !== "Nil") {
            if (activatePill("allergy", allergyVal)) pillsActivated++;
          }
        }
      }
    } catch (e) {
      errors.push(`Error activating systemic review pills: ${e.message}`);
    }

    try {
      const gynaecCycle = getNestedValue(summary, "specializedHistory.gynaecHistory.cycle");
      if (gynaecCycle) {
        if (activatePill("gynaecCycle", gynaecCycle)) pillsActivated++;
      }
      const gynaecFlow = getNestedValue(summary, "specializedHistory.gynaecHistory.flow");
      if (gynaecFlow) {
        if (activatePill("gynaecFlow", gynaecFlow)) pillsActivated++;
      }
    } catch (e) {
      errors.push(`Error activating gynaec pills: ${e.message}`);
    }

    try {
      const mentalHealthSymptoms = getNestedValue(summary, "specializedHistory.mentalHealth.symptoms", []);
      if (Array.isArray(mentalHealthSymptoms)) {
        for (const symptom of mentalHealthSymptoms) {
          if (symptom) {
            if (activatePill("mentalHealth", symptom)) pillsActivated++;
          }
        }
      }

      const stressLevel = getNestedValue(summary, "specializedHistory.mentalHealth.stressLevel");
      if (stressLevel && stressLevel !== "None") {
        if (activatePill("stressLevel", stressLevel)) pillsActivated++;
      }

      const gastroSymptoms = getNestedValue(summary, "specializedHistory.systemicNotes.gastro.symptoms", []);
      if (Array.isArray(gastroSymptoms)) {
        for (const symptom of gastroSymptoms) {
          if (symptom && symptom !== "Nil") {
            if (activatePill("gastro", symptom)) pillsActivated++;
          }
        }
      }

      const respiratorySymptoms = getNestedValue(summary, "specializedHistory.systemicNotes.respiratory.symptoms", []);
      if (Array.isArray(respiratorySymptoms)) {
        for (const symptom of respiratorySymptoms) {
          if (symptom && symptom !== "Nil") {
            if (activatePill("respiratory", symptom)) pillsActivated++;
          }
        }
      }

      const cardiacSymptoms = getNestedValue(summary, "specializedHistory.systemicNotes.cardiac.symptoms", []);
      if (Array.isArray(cardiacSymptoms)) {
        for (const symptom of cardiacSymptoms) {
          if (symptom && symptom !== "Nil") {
            if (activatePill("cardiac", symptom)) pillsActivated++;
          }
        }
      }

      const nervousSymptoms = getNestedValue(summary, "specializedHistory.systemicNotes.nervous.symptoms", []);
      if (Array.isArray(nervousSymptoms)) {
        for (const symptom of nervousSymptoms) {
          if (symptom && symptom !== "Nil") {
            if (activatePill("nervous", symptom)) pillsActivated++;
          }
        }
      }

      const urinarySymptoms = getNestedValue(summary, "specializedHistory.systemicNotes.urinary.symptoms", []);
      if (Array.isArray(urinarySymptoms)) {
        for (const symptom of urinarySymptoms) {
          if (symptom && symptom !== "Nil") {
            if (activatePill("urinary", symptom)) pillsActivated++;
          }
        }
      }
    } catch (e) {
      errors.push(`Error activating specialized history pills: ${e.message}`);
    }

    try {
      const sitting = getNestedValue(summary, "physicalExamination.balanceMobility.sitting");
      if (sitting) {
        if (activatePill("balanceSitting", sitting)) pillsActivated++;
      }

      const standing = getNestedValue(summary, "physicalExamination.balanceMobility.standing");
      if (standing) {
        if (activatePill("balanceStanding", standing)) pillsActivated++;
      }

      const walking = getNestedValue(summary, "physicalExamination.balanceMobility.walking");
      if (walking) {
        if (activatePill("balanceWalking", walking)) pillsActivated++;
      }

      const painScaleVal = getNestedValue(summary, "physicalExamination.pain.scale");
      if (painScaleVal !== undefined && painScaleVal !== null && painScaleVal !== "") {
        if (activatePill("painScale", String(painScaleVal))) pillsActivated++;
      }

      const painCharacteristics = getNestedValue(summary, "physicalExamination.pain.characteristics", []);
      if (Array.isArray(painCharacteristics)) {
        for (const characteristic of painCharacteristics) {
          if (characteristic) {
            if (activatePill("painCharacteristics", characteristic)) pillsActivated++;
          }
        }
      }
    } catch (e) {
      errors.push(`Error activating physical examination pills: ${e.message}`);
    }

    try {
      let radiologyFindings = getNestedValue(summary, "investigations.radiology.findings", []);
      if (!Array.isArray(radiologyFindings) || radiologyFindings.length === 0) {
        radiologyFindings = getNestedValue(summary, "radiology", []);
      }

      if (typeof radiologyFindings === "string" && radiologyFindings.trim()) {
        radiologyFindings = radiologyFindings.split(",").map((f) => f.trim()).filter((f) => f);
      }

      if (radiologyFindings && typeof radiologyFindings === "object" && !Array.isArray(radiologyFindings)) {
        radiologyFindings = Object.keys(radiologyFindings).filter(
          (key) => radiologyFindings[key] === true || radiologyFindings[key] === "true"
        );
      }

      console.log("[FormAutoPopulate] Radiology findings data found:", radiologyFindings);
      if (Array.isArray(radiologyFindings)) {
        const hasNil = radiologyFindings.some((f) => f && String(f).toLowerCase().trim() === "nil");

        if (hasNil) {
          if (activatePill("radiology", "Nil")) pillsActivated++;
        } else {
          for (const finding of radiologyFindings) {
            if (finding && finding !== "Nil") {
              if (activatePill("radiology", finding)) pillsActivated++;
            }
          }
          const doc = getTargetDocument();
          const nilPill = doc.querySelector('[data-group="radiology"][data-value="Nil"]');
          if (nilPill) {
            nilPill.classList.remove("selected");
          }
        }
      }

      let labTests = getNestedValue(summary, "investigations.laboratory.tests", []);
      if (!Array.isArray(labTests) || labTests.length === 0) {
        labTests =
          getNestedValue(summary, "investigations.labTests.tests", []) ||
          getNestedValue(summary, "labTests", []);
      }

      if (typeof labTests === "string" && labTests.trim()) {
        labTests = labTests.split(",").map((t) => t.trim()).filter((t) => t);
      }

      if (labTests && typeof labTests === "object" && !Array.isArray(labTests)) {
        labTests = Object.keys(labTests).filter(
          (key) => labTests[key] === true || labTests[key] === "true"
        );
      }

      console.log("[FormAutoPopulate] Laboratory tests data found:", labTests);
      if (Array.isArray(labTests)) {
        const hasNil = labTests.some((t) => t && String(t).toLowerCase().trim() === "nil");

        if (hasNil) {
          if (activatePill("labTests", "Nil")) pillsActivated++;
        } else {
          const labTestNormalization = {
            "complete blood count": "Blood",
            cbc: "Blood",
            "blood test": "Blood",
            "urine routine": "Urine",
            "urine routine for examination": "Urine",
            "urine test": "Urine",
            "urine culture": "Culture",
            culture: "Culture",
          };
          for (const test of labTests) {
            if (test && test !== "Nil") {
              const testLower = (test || "").toString().toLowerCase().trim();
              const normalized = labTestNormalization[testLower] || test;
              if (activatePill("labTests", normalized)) pillsActivated++;
            }
          }
          const doc = getTargetDocument();
          const nilPill = doc.querySelector('[data-group="labTests"][data-value="Nil"]');
          if (nilPill) {
            nilPill.classList.remove("selected");
          }
        }
      }
    } catch (e) {
      errors.push(`Error activating investigation pills: ${e.message}`);
    }

    if (errors.length > 0) {
      console.warn("[FormAutoPopulate] Pill activation errors:", errors);
    }

    console.log(`[FormAutoPopulate] ✓ Activated ${pillsActivated} pills`);
    return { pillsActivated, errors };
  };

  // ========================================
  // 7. MAIN POPULATE FUNCTION
  // ========================================

  /**
   * Main function: Auto-populate form from canonical schema
   */
  const populate = (summary, options) => {
    options = options || {};

    console.log("[FormAutoPopulate] Populate called with canonical schema");

    normalizeCanonicalSchema(summary);

    const doc = getTargetDocument();
    const testElement = doc.getElementById("chiefComplaint");
    options._attempts = options._attempts || 0;
    const MAX_ATTEMPTS = 30;
    const RETRY_MS = 200;

    if (!testElement) {
      if (options._attempts < MAX_ATTEMPTS) {
        options._attempts++;
        console.warn(
          `[FormAutoPopulate] Test element #chiefComplaint not found (attempt ${options._attempts}/${MAX_ATTEMPTS}). Retrying in ${RETRY_MS}ms...`
        );
        setTimeout(() => populate(summary, options), RETRY_MS);
        return;
      }
      console.warn(
        "[FormAutoPopulate] Test element #chiefComplaint still not found after retries. Continuing with best-effort population."
      );
    }

    const results = {
      success: true,
      timestamp: new Date().toISOString(),
      fields: { fieldsPopulated: 0, errors: [] },
      medicines: { medicinesPopulated: 0 },
      treatmentMedicines: { treatmentMedicinesPopulated: 0 },
      vitals: { vitalsPopulated: 0 },
      pills: { pillsActivated: 0, errors: [] },
    };

    try {
      Object.assign(results, populateTopCards(summary));
      Object.assign(results.fields, populateFields(summary));
      Object.assign(results, populateGender(summary));
      Object.assign(results.pills, populatePills(summary));
      Object.assign(results.medicines, populateMedicineTable(summary));
      Object.assign(results.treatmentMedicines, populateTreatmentMedicines(summary));
      Object.assign(results.vitals, populateVitals(summary));
      Object.assign(results, populatePainMapping(summary));
      Object.assign(results, populateFollowUp(summary));
      Object.assign(results, populateTherapies(summary));
      Object.assign(results, populatePatientFiles(summary));
      Object.assign(results, populateDietPlan(summary));

      const transcriptText = options.transcript || "";
      if (transcriptText) {
        const transcriptEl = doc.getElementById("doctorTranscript");
        if (transcriptEl) {
          transcriptEl.value = transcriptText;
          transcriptEl.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }

      const targetWindow = getTargetWindow();
      targetWindow.ClinicalUI?.applyProgressTrackingFromSchema?.(summary);
      targetWindow.ClinicalUI?.refreshProgress?.();

      console.log("[FormAutoPopulate] ✓ Population complete", results);

      if (options.onComplete) {
        options.onComplete(results);
      }

      return results;
    } catch (e) {
      console.error("[FormAutoPopulate] Error:", e.message);
      results.success = false;
      results.error = e.message;
      if (options.onError) options.onError(e);
      return results;
    }
  };

  // ========================================
  // 8. PUBLIC API
  // ========================================

  return {
    populate,
    normalizeCanonicalSchema,
    getNestedValue,
    parseBP,
    activatePill,
    populateFields,
    populateGender,
    populateTopCards,
    populateMedicineTable,
    populateTreatmentMedicines,
    populatePills,
    populateVitals,
    populateTherapies,
    populatePatientFiles,
    populateDietPlan,
    populateFollowUp,
    populatePainMapping,
    CANONICAL_FIELD_MAPPINGS,
  };
})();

if (typeof window !== "undefined") {
  window.FormAutoPopulateService = FormAutoPopulateService;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = FormAutoPopulateService;
}
