/**
 * Clinical UI Manager
 * Handles pills, medicine table, pain mapping, progress tracking
 * Exports: window.ClinicalUI
 */

const ClinicalUI = (() => {
  "use strict";

  // Debounce timer for progress recalculation
  let progressDebounceTimer = null;

  /**
   * PILLS MANAGEMENT
   */

  /**
   * Manage single-select pills
   * Clears siblings, applies .selected class
   */
  function selectSinglePill(pillElement) {
    if (!pillElement || !pillElement.dataset.group) return;

    const group = pillElement.dataset.group;
    const container = pillElement.parentElement;

    if (!container) return;

    // Clear other pills in same group
    const siblings = container.querySelectorAll(
      `[data-group="${group}"].pill`
    );
    siblings.forEach((sib) => sib.classList.remove("selected"));

    // Select this pill
    pillElement.classList.add("selected");

    // Dispatch change event
    dispatchPillChangeEvent(pillElement, group);

    // Trigger progress recalculation
    refreshProgress();
  }

  /**
   * Manage multi-select pills
   * Toggles .selected class
   */
  function toggleMultiPill(pillElement) {
    if (!pillElement || !pillElement.dataset.group) return;

    pillElement.classList.toggle("selected");

    // Dispatch change event
    dispatchPillChangeEvent(pillElement, pillElement.dataset.group);

    // Trigger progress recalculation
    refreshProgress();
  }

  /**
   * Dispatch custom change event on pill selection
   */
  function dispatchPillChangeEvent(pillElement, group) {
    if (!pillElement || !group) return;

    const event = new CustomEvent("pillSelected", {
      detail: {
        group,
        value: pillElement.dataset.value,
        label: pillElement.textContent,
        selected: pillElement.classList.contains("selected"),
      },
      bubbles: true,
      cancelable: true,
    });

    pillElement.dispatchEvent(event);
  }

  /**
   * Get selected pills from a group
   */
  function getSelectedPills(group) {
    if (!group) return [];

    const doc = getTargetDocument();
    if (!doc) return [];

    const pills = doc.querySelectorAll(`[data-group="${group}"].pill.selected`);
    return Array.from(pills).map((p) => ({
      value: p.dataset.value,
      label: p.textContent,
    }));
  }

  /**
   * Clear pills selection
   */
  function clearPillSelection(group) {
    if (!group) return;

    const doc = getTargetDocument();
    if (!doc) return;

    const pills = group
      ? doc.querySelectorAll(`[data-group="${group}"].pill.selected`)
      : doc.querySelectorAll(".pill.selected");

    pills.forEach((p) => p.classList.remove("selected"));
  }

  /**
   * MEDICINE TABLE MANAGEMENT
   */

  /**
   * Parse and append medicine rows to table
   * Deduplicate before append; never overwrite clinician data
   * Keep minimum 1 empty row
   */
  function appendMedicineRows(medicinesInput) {
    const doc = getTargetDocument();
    if (!doc) return;

    const table = doc.getElementById("medicineTable");
    if (!table) return;

    const tbody = table.querySelector("tbody");
    if (!tbody) return;

    // Parse medicines using SchemaNormalizer
    const SchemaNorm = getTargetWindow().SchemaNormalizer;
    if (!SchemaNorm) {
      console.warn("SchemaNormalizer not available");
      return;
    }

    const medicines = SchemaNorm.parseMedicines(medicinesInput);
    if (!medicines.length) return;

    // Get existing medicines for deduplication
    const existingMedicines = getExistingMedicines(tbody);

    // Filter duplicates
    const toAdd = medicines.filter((med) => !isDuplicateMedicine(med, existingMedicines));

    if (!toAdd.length) return;

    // Append rows
    toAdd.forEach((med) => {
      addMedicineRow(tbody, med);
    });

    // Ensure minimum 1 empty row
    ensureMinimumEmptyRow(tbody);

    // Trigger progress recalculation
    refreshProgress();
  }

  /**
   * Parse and append treatment medicine rows to treatment table (Card 7)
   * This populates prescribed medicines from VoiceDocAI
   * Deduplicate before append; never overwrite clinician data
   * Keep minimum 1 empty row
   */
  function appendTreatmentMedicineRows(medicinesInput) {
    const doc = getTargetDocument();
    if (!doc) return;

    const table = doc.getElementById("treatmentMedicineTable");
    if (!table) {
      console.warn("Treatment medicine table (treatmentMedicineTable) not found");
      return;
    }

    const tbody = table.querySelector("tbody");
    if (!tbody) return;

    // Parse medicines using SchemaNormalizer
    const SchemaNorm = getTargetWindow().SchemaNormalizer;
    if (!SchemaNorm) {
      console.warn("SchemaNormalizer not available");
      return;
    }

    const medicines = SchemaNorm.parseMedicines(medicinesInput);
    if (!medicines.length) {
      console.log("No medicines extracted from input");
      return;
    }

    // Get existing medicines for deduplication
    const existingMedicines = getExistingMedicines(tbody);

    // Filter duplicates
    const toAdd = medicines.filter((med) => !isDuplicateMedicine(med, existingMedicines));

    if (!toAdd.length) {
      console.log("No new treatment medicines to add (all duplicates)");
      return;
    }

    console.log(`[VoiceDocAI] Adding ${toAdd.length} treatment medicines to Card 7 (Prescribed Medicines)`);

    // Append rows
    toAdd.forEach((med) => {
      addMedicineRow(tbody, med);
    });

    // Ensure minimum 1 empty row
    ensureMinimumEmptyRow(tbody);

    // Trigger progress recalculation
    refreshProgress();
  }

  /**
   * Get existing medicines from table
   */
  function getExistingMedicines(tbody) {
    const medicines = [];
    const rows = tbody.querySelectorAll("tr");

    rows.forEach((row) => {
      const nameInput = row.querySelector('input[data-field="name"]');
      if (nameInput && nameInput.value.trim()) {
        medicines.push({
          name: nameInput.value.trim().toLowerCase(),
          dosage: (row.querySelector('input[data-field="dosage"]')?.value || "").trim().toLowerCase(),
        });
      }
    });

    return medicines;
  }

  /**
   * Check if medicine is duplicate
   */
  function isDuplicateMedicine(newMed, existing) {
    const newName = (newMed.name || "").trim().toLowerCase();
    const newDosage = (newMed.dosage || "").trim().toLowerCase();

    return existing.some(
      (ex) => ex.name === newName && ex.dosage === newDosage
    );
  }

  /**
   * Add medicine row to table
   */
  function addMedicineRow(tbody, medicine) {
    const row = document.createElement("tr");

    const fields = ["name", "dosage", "frequency", "timing", "duration"];

    fields.forEach((field) => {
      const cell = document.createElement("td");
      const input = document.createElement("input");

      input.type = "text";
      input.placeholder = field.charAt(0).toUpperCase() + field.slice(1);
      input.dataset.field = field;
      input.value = medicine[field] || "";

      // Dispatch change event on input
      input.addEventListener("input", () => {
        input.dispatchEvent(new Event("change", { bubbles: true }));
        refreshProgress();
      });

      cell.appendChild(input);
      row.appendChild(cell);
    });

    // Add delete button
    const deleteCell = document.createElement("td");
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => {
      deleteMedicineRow(row, tbody);
    });

    deleteCell.appendChild(deleteBtn);
    row.appendChild(deleteCell);

    tbody.appendChild(row);
  }

  /**
   * Delete medicine row (keep minimum 1)
   */
  function deleteMedicineRow(row, tbody) {
    const rows = tbody.querySelectorAll("tr");

    // Keep minimum 1 row
    if (rows.length <= 1) {
      // Clear the row instead
      row
        .querySelectorAll("input")
        .forEach((input) => {
          input.value = "";
        });
      return;
    }

    row.remove();
    ensureMinimumEmptyRow(tbody);
    refreshProgress();
  }

  /**
   * Ensure at least 1 empty row at bottom
   */
  function ensureMinimumEmptyRow(tbody) {
    const rows = tbody.querySelectorAll("tr");
    let hasEmpty = false;

    for (const row of rows) {
      const inputs = row.querySelectorAll("input");
      let isEmpty = true;

      for (const input of inputs) {
        if (input.value.trim()) {
          isEmpty = false;
          break;
        }
      }

      if (isEmpty) {
        hasEmpty = true;
        break;
      }
    }

    if (!hasEmpty) {
      const newRow = document.createElement("tr");
      const fields = ["name", "dosage", "frequency", "timing", "duration"];

      fields.forEach(() => {
        const cell = document.createElement("td");
        const input = document.createElement("input");
        input.type = "text";
        input.placeholder = "Add medicine";
        input.addEventListener("input", () => {
          input.dispatchEvent(new Event("change", { bubbles: true }));
          ensureMinimumEmptyRow(tbody);
          refreshProgress();
        });

        cell.appendChild(input);
        newRow.appendChild(cell);
      });

      // Add delete button placeholder
      const deleteCell = document.createElement("td");
      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => {
        deleteMedicineRow(newRow, tbody);
      });

      deleteCell.appendChild(deleteBtn);
      newRow.appendChild(deleteCell);

      tbody.appendChild(newRow);
    }
  }

  /**
   * PAIN MAPPING
   */

  /**
   * Body zoning system: 8 zones (left/center/right × upper/middle/lower)
   */
  const BODY_ZONES = {
    "left-upper": { xRange: [0, 33.33], yRange: [0, 33.33] },
    "left-middle": { xRange: [0, 33.33], yRange: [33.33, 66.67] },
    "left-lower": { xRange: [0, 33.33], yRange: [66.67, 100] },
    "center-upper": { xRange: [33.33, 66.67], yRange: [0, 33.33] },
    "center-middle": { xRange: [33.33, 66.67], yRange: [33.33, 66.67] },
    "center-lower": { xRange: [33.33, 66.67], yRange: [66.67, 100] },
    "right-upper": { xRange: [66.67, 100], yRange: [0, 33.33] },
    "right-middle": { xRange: [66.67, 100], yRange: [33.33, 66.67] },
    "right-lower": { xRange: [66.67, 100], yRange: [66.67, 100] },
  };

  /**
   * Body regions vocabulary (for detailed mapping)
   */
  const BODY_REGIONS = {
    head: "head",
    neck: "neck",
    left_shoulder: "left_shoulder",
    right_shoulder: "right_shoulder",
    left_elbow: "left_elbow",
    right_elbow: "right_elbow",
    left_wrist: "left_wrist",
    right_wrist: "right_wrist",
    chest: "chest",
    abdomen: "abdomen",
    pelvis: "pelvis",
    left_hip: "left_hip",
    right_hip: "right_hip",
    upper_back: "upper_back",
    lower_back: "lower_back",
    lumbar: "lumbar",
    thoracic: "thoracic",
    cervical: "cervical",
    left_knee: "left_knee",
    right_knee: "right_knee",
    left_ankle: "left_ankle",
    right_ankle: "right_ankle",
  };

  /**
   * Calculate body zone from coordinates
   */
  function calculateBodyZone(xPct, yPct) {
    for (const [zone, range] of Object.entries(BODY_ZONES)) {
      if (
        xPct >= range.xRange[0] &&
        xPct <= range.xRange[1] &&
        yPct >= range.yRange[0] &&
        yPct <= range.yRange[1]
      ) {
        return zone;
      }
    }
    return "center-middle"; // Default
  }

  /**
   * Detect if mark has bilateral symmetry (same location on both sides)
   */
  function hasBilateralSymmetry(marks, newMark) {
    const view = newMark.view;
    const zone = newMark.bodyZone;

    // Check if there's a mark with opposite symmetry
    const opposite = zone
      .replace("left-", "right-")
      .replace("right-", "left-");

    return marks.some(
      (m) =>
        m.view === view &&
        m.bodyZone === opposite &&
        m.type === newMark.type
    );
  }

  /**
   * Initialize pain mapping SVG handlers
   */
  function initPainMapping() {
    const doc = getTargetDocument();
    if (!doc) return;

    const frontSvg = doc.getElementById("painMappingFront");
    const backSvg = doc.getElementById("painMappingBack");

    if (frontSvg) {
      setupPainSvgHandlers(frontSvg, "front");
    }

    if (backSvg) {
      setupPainSvgHandlers(backSvg, "back");
    }
  }

  /**
   * Setup click handlers for pain SVG
   */
  function setupPainSvgHandlers(svg, view) {
    svg.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Get active mark type
      const doc = getTargetDocument();
      const activeType = doc.querySelector(".pain-mark-type.active");
      if (!activeType) return;

      const markType = activeType.textContent.trim().toLowerCase();

      // Get click coordinates as percentage
      const rect = svg.getBoundingClientRect();
      const svgRect = svg.getBoundingClientRect();
      const xPct = ((e.clientX - svgRect.left) / svgRect.width) * 100;
      const yPct = ((e.clientY - svgRect.top) / svgRect.height) * 100;

      // Add mark
      addPainMark(view, markType, xPct, yPct);
      updatePainMarkDisplay(svg, view);
    });

    // Remove mark on marker click
    svg.addEventListener("click", (e) => {
      if (e.target.classList.contains("pain-marker")) {
        e.preventDefault();
        e.stopPropagation();

        const markId = e.target.dataset.markId;
        removePainMark(markId);
        updatePainMarkDisplay(svg, view);
      }
    });
  }

  /**
   * Add pain mark to JSON storage with enhanced metadata
   */
  function addPainMark(view, type, xPct, yPct) {
    const doc = getTargetDocument();
    const marksField = doc.getElementById("painMarks");

    if (!marksField) return;

    let marks = [];
    try {
      marks = JSON.parse(marksField.value || "[]");
    } catch {
      marks = [];
    }

    // Calculate body zone and metadata
    const bodyZone = calculateBodyZone(xPct, yPct);
    const markId = `mark_${Date.now()}_${Math.random()}`;

    const newMark = {
      id: markId,
      view,
      markerType: type,
      bodyZone,
      bodyHalf: bodyZone.includes("left-")
        ? "left"
        : bodyZone.includes("right-")
        ? "right"
        : "center",
      bodyVertical: bodyZone.includes("upper")
        ? "upper"
        : bodyZone.includes("lower")
        ? "lower"
        : "middle",
      quadrant: bodyZone.replace(/-/g, "-"),
      xPercent: Math.round(xPct * 10) / 10,
      yPercent: Math.round(yPct * 10) / 10,
      bilateralSymmetry: false,
    };

    // Check for bilateral symmetry
    newMark.bilateralSymmetry = hasBilateralSymmetry(marks, newMark);

    marks.push(newMark);

    marksField.value = JSON.stringify(marks);
    marksField.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /**
   * Remove pain mark
   */
  function removePainMark(markId) {
    const doc = getTargetDocument();
    const marksField = doc.getElementById("painMarks");

    if (!marksField) return;

    let marks = [];
    try {
      marks = JSON.parse(marksField.value || "[]");
    } catch {
      marks = [];
    }

    marks = marks.filter((m) => m.id !== markId);
    marksField.value = JSON.stringify(marks);
    marksField.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /**
   * Update pain mark visual display on SVG
   */
  function updatePainMarkDisplay(svg, view) {
    const doc = getTargetDocument();
    const marksField = doc.getElementById("painMarks");

    if (!marksField) return;

    let marks = [];
    try {
      marks = JSON.parse(marksField.value || "[]");
    } catch {
      marks = [];
    }

    // Clear existing markers
    svg.querySelectorAll(".pain-marker").forEach((m) => m.remove());

    // Filter marks for this view
    const viewMarks = marks.filter((m) => m.view === view);

    // Add markers
    viewMarks.forEach((mark) => {
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      marker.classList.add("pain-marker");
      marker.dataset.markId = mark.id;
      // Support both old (xPct/yPct) and new (xPercent/yPercent) field names
      const xPct = mark.xPercent || mark.xPct || 0;
      const yPct = mark.yPercent || mark.yPct || 0;
      marker.cx.baseVal.value = (xPct / 100) * svg.width.baseVal.value;
      marker.cy.baseVal.value = (yPct / 100) * svg.height.baseVal.value;
      marker.r.baseVal.value = 8;

      // Set color based on type
      const typeColors = {
        pain: "#ef5350",
        tenderness: "#ff9800",
        swelling: "#ff9800",
        numbness: "#2196f3",
      };

      marker.setAttribute("fill", typeColors[mark.markerType] || typeColors[mark.type] || "#999");
      marker.setAttribute("stroke", "white");
      marker.setAttribute("stroke-width", "2");
      marker.setAttribute("cursor", "pointer");

      svg.appendChild(marker);
    });

    // Update count
    updatePainMarkCount();
  }

  /**
   * Update pain mark count display
   */
  function updatePainMarkCount() {
    const doc = getTargetDocument();
    const marksField = doc.getElementById("painMarks");
    const countElement = doc.querySelector(".pain-count");

    if (!countElement || !marksField) return;

    let marks = [];
    try {
      marks = JSON.parse(marksField.value || "[]");
    } catch {
      marks = [];
    }

    countElement.textContent = `${marks.length} mark${marks.length !== 1 ? "s" : ""} placed`;
  }

  /**
   * Clear all pain marks
   */
  function clearPainMarks() {
    const doc = getTargetDocument();
    const marksField = doc.getElementById("painMarks");

    if (marksField) {
      marksField.value = "[]";
      marksField.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const frontSvg = doc.getElementById("painMappingFront");
    const backSvg = doc.getElementById("painMappingBack");

    if (frontSvg) {
      frontSvg.querySelectorAll(".pain-marker").forEach((m) => m.remove());
    }

    if (backSvg) {
      backSvg.querySelectorAll(".pain-marker").forEach((m) => m.remove());
    }

    updatePainMarkCount();
    refreshProgress();
  }

  /**
   * PROGRESS TRACKING
   */

  /**
   * Calculate section completion percentage
   */
  function calculateSectionProgress(sectionId) {
    const doc = getTargetDocument();
    if (!doc) return 0;

    const section = doc.querySelector(`[data-section="${sectionId}"]`);
    if (!section) return 0;

    const inputs = section.querySelectorAll(
      'input:not([type="hidden"]), textarea, select'
    );
    if (inputs.length === 0) return 0;

    let filled = 0;
    inputs.forEach((input) => {
      if (input.value && input.value.trim()) {
        filled++;
      }
    });

    return Math.round((filled / inputs.length) * 100);
  }

  /**
   * Calculate overall completion percentage
   */
  function calculateOverallProgress() {
    const doc = getTargetDocument();
    if (!doc) return 0;

    const sections = doc.querySelectorAll("[data-section]");
    if (sections.length === 0) return 0;

    let totalProgress = 0;
    sections.forEach((section) => {
      const sectionId = section.dataset.section;
      totalProgress += calculateSectionProgress(sectionId);
    });

    return Math.round(totalProgress / sections.length);
  }

  /**
   * Update stepper and progress bars
   */
  function updateProgressDisplay() {
    const doc = getTargetDocument();
    if (!doc) return;

    const overallPercent = calculateOverallProgress();

    // Update overall completion bar
    const completionPercent = doc.querySelector(".completion-percent");
    if (completionPercent) {
      completionPercent.textContent = `${overallPercent}%`;
    }

    const progressBarFill = doc.querySelector(".progress-bar-small-fill");
    if (progressBarFill) {
      progressBarFill.style.width = `${overallPercent}%`;
    }

    // Update card progress bars
    const cards = doc.querySelectorAll("[data-section]");
    cards.forEach((card) => {
      const sectionId = card.dataset.section;
      const percent = calculateSectionProgress(sectionId);

      const progressBar = card.querySelector(".progress-bar-fill");
      if (progressBar) {
        progressBar.style.width = `${percent}%`;
      }

      const progressLabel = card.querySelector(".progress-label");
      if (progressLabel) {
        progressLabel.textContent = `${percent}%`;
      }

      // Update card badge status
      const badge = card.querySelector(".card-badge");
      if (badge) {
        badge.classList.remove("not-started", "in-progress", "completed");
        if (percent === 0) {
          badge.classList.add("not-started");
          badge.textContent = "Not Started";
        } else if (percent === 100) {
          badge.classList.add("completed");
          badge.textContent = "Completed";
        } else {
          badge.classList.add("in-progress");
          badge.textContent = "In Progress";
        }
      }
    });

    // Update stepper
    updateStepperDisplay();
  }

  /**
   * Update 8-step stepper display
   */
  function updateStepperDisplay() {
    const doc = getTargetDocument();
    if (!doc) return;

    // Map sections to stepper steps
    const stepMap = [
      "patient-presentation",
      "medications",
      "systemic-review",
      "specialized-history",
      "physical-examination",
      "investigations",
      "treatment-plan",
      "final-completion",
    ];

    const steps = doc.querySelectorAll(".stepper-step");

    steps.forEach((step, index) => {
      const stepNum = index + 1;
      const sectionId = stepMap[index];
      let percent = 0;

      if (sectionId) {
        percent = calculateSectionProgress(sectionId);
      }

      // Update circle
      const circle = step.querySelector(".stepper-circle");
      if (circle) {
        circle.textContent = stepNum;
      }

      // Update status
      step.classList.remove("not-started", "in-progress", "completed");
      if (percent === 0) {
        step.classList.add("not-started");
      } else if (percent === 100) {
        step.classList.add("completed");
      } else {
        step.classList.add("in-progress");
      }

      // Update status label
      const status = step.querySelector(".stepper-status");
      if (status) {
        if (percent === 0) {
          status.textContent = "Not Started";
        } else if (percent === 100) {
          status.textContent = "Completed";
        } else {
          status.textContent = "In Progress";
        }
      }
    });
  }

  /**
   * Refresh progress with debounce
   */
  function refreshProgress() {
    if (progressDebounceTimer) {
      clearTimeout(progressDebounceTimer);
    }

    progressDebounceTimer = setTimeout(() => {
      updateProgressDisplay();
    }, 100);
  }

  /**
   * UTILITY FUNCTIONS
   */

  /**
   * Get target document (iframe or parent)
   */
  function getTargetDocument() {
    try {
      if (typeof document !== "undefined") {
        return document;
      }
    } catch (e) {
      // Silently ignore
    }
    return null;
  }

  /**
   * Get target window (iframe or parent)
   */
  function getTargetWindow() {
    try {
      if (typeof window !== "undefined") {
        return window;
      }
    } catch (e) {
      // Silently ignore
    }
    return null;
  }

  /**
   * Initialize all UI components
   */
  function init() {
    const doc = getTargetDocument();
    if (!doc) return;

    // Setup pain mapping
    initPainMapping();

    // Setup pain mark type selection
    const markTypes = doc.querySelectorAll(".pain-mark-type");
    markTypes.forEach((type) => {
      type.addEventListener("click", () => {
        markTypes.forEach((t) => t.classList.remove("active"));
        type.classList.add("active");
      });
    });

    // Setup Clear All button
    const clearAllBtn = doc.querySelector(".pain-clear-all");
    if (clearAllBtn) {
      clearAllBtn.addEventListener("click", clearPainMarks);
    }

    // Guard: Only bind pill and add-row listeners once
    if (!window.__clinicalUIBound) {
      window.__clinicalUIBound = true;

      // Setup pill interactions with event delegation (uses document for global scope)
      document.addEventListener("click", (e) => {
        const pill = e.target.closest(".pill");
        if (!pill || !pill.dataset.group) return;
        
        // Determine if single or multi select based on data-group
        const isSingleSelect = isSingleSelectGroup(pill.dataset.group);
        if (isSingleSelect) {
          selectSinglePill(pill);
        } else {
          toggleMultiPill(pill);
        }
      });

      // Setup Add Row button for medicine tables (event delegation for both)
      document.addEventListener("click", (e) => {
        if (e.target && e.target.classList.contains("add-row-btn")) {
          // Find medicine table wrapper (button is sibling, not child)
          const formGroup = e.target.closest(".form-group");
          const tableWrapper = formGroup ? formGroup.querySelector(".medicine-table-wrapper") : null;
          if (tableWrapper) {
            const tbody = tableWrapper.querySelector("table tbody");
            if (tbody) {
              addMedicineRow(tbody, {});
              ensureMinimumEmptyRow(tbody);
              refreshProgress();
            }
          }
        }
      });
    }

    // Initial progress calculation
    updateProgressDisplay();
  }

  /**
   * Check if group is single-select
   */
  function isSingleSelectGroup(group) {
    const singleSelectGroups = [
      "currentMedication",
      "diabetes",
      "bloodPressure",
      "thyroid",
      "stressLevel",
      "balanceSitting",
      "balanceStanding",
      "balanceWalking",
      "painScale",
      "radiology",
      "labTests",
      "dosha",
    ];
    return singleSelectGroups.includes(group);
  }

  /**
   * Append pre-parsed medicine objects to the current medicines table (Card 2).
   * Called by FormAutoPopulateService.populateMedicineTable().
   * @param {Array} medicines - Array of { medicineName, medicineDosage, medicineFrequency, medicineTiming, medicineDuration }
   */
  function appendMedicineRowsStructured(medicines) {
    const doc = getTargetDocument();
    if (!doc) return;
    const table = doc.getElementById("medicineTable");
    if (!table) return;
    const tbody = table.querySelector("tbody");
    if (!tbody) return;

    const existing = getExistingMedicines(tbody);
    const toAdd = medicines.filter((med) => {
      const name = (med.medicineName || "").trim().toLowerCase();
      const dosage = (med.medicineDosage || "").trim().toLowerCase();
      return !existing.some((ex) => ex.name === name && ex.dosage === dosage);
    });

    toAdd.forEach((med) => {
      addMedicineRow(tbody, {
        name:      med.medicineName      || "",
        dosage:    med.medicineDosage    || "",
        frequency: med.medicineFrequency || "",
        timing:    med.medicineTiming    || "",
        duration:  med.medicineDuration  || "",
      });
    });

    ensureMinimumEmptyRow(tbody);
    refreshProgress();
  }

  /**
   * Append pre-parsed medicine objects to the treatment medicines table (Card 7).
   * Called by FormAutoPopulateService.populateTreatmentMedicines().
   * @param {Array} medicines - Array of { medicineName, medicineDosage, medicineFrequency, medicineTiming, medicineDuration }
   */
  function appendTreatmentMedicineRowsStructured(medicines) {
    const doc = getTargetDocument();
    if (!doc) return;
    const table = doc.getElementById("treatmentMedicineTable");
    if (!table) return;
    const tbody = table.querySelector("tbody");
    if (!tbody) return;

    const existing = getExistingMedicines(tbody);
    const toAdd = medicines.filter((med) => {
      const name = (med.medicineName || "").trim().toLowerCase();
      const dosage = (med.medicineDosage || "").trim().toLowerCase();
      return !existing.some((ex) => ex.name === name && ex.dosage === dosage);
    });

    toAdd.forEach((med) => {
      addMedicineRow(tbody, {
        name:      med.medicineName      || "",
        dosage:    med.medicineDosage    || "",
        frequency: med.medicineFrequency || "",
        timing:    med.medicineTiming    || "",
        duration:  med.medicineDuration  || "",
      });
    });

    ensureMinimumEmptyRow(tbody);
    refreshProgress();
  }

  /**
   * Public API
   */
  return {
    init,
    selectSinglePill,
    toggleMultiPill,
    getSelectedPills,
    clearPillSelection,
    appendMedicineRows,
    appendMedicineRowsStructured,
    appendTreatmentMedicineRows,
    appendTreatmentMedicineRowsStructured,
    clearPainMarks,
    updateProgressDisplay,
    refreshProgress,
    initPainMapping,
  };
})();

// Attach to window for iframe access
if (typeof window !== "undefined") {
  window.ClinicalUI = ClinicalUI;

  // Auto-initialize on DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      ClinicalUI.init();
    });
  } else {
    ClinicalUI.init();
  }
}

// Support CommonJS if needed
if (typeof module !== "undefined" && module.exports) {
  module.exports = ClinicalUI;
}
