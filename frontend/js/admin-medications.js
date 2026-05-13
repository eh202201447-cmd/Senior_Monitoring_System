if (typeof guardRole === "function") {
  guardRole("Admin", "/pages/auth/login.html");
}

const medicationForm = document.getElementById("medicationForm");
const medSenior = document.getElementById("medSenior");
const medicationTableBody = document.getElementById("medicationTableBody");
const medicationFeedback = document.getElementById("medicationFeedback");
const editMedicationModalEl = document.getElementById("editMedicationModal");
const editMedicationForm = document.getElementById("editMedicationForm");
const editMedSenior = document.getElementById("editMedSenior");
const editMedName = document.getElementById("editMedName");
const editMedDosage = document.getElementById("editMedDosage");
const editMedFrequency = document.getElementById("editMedFrequency");
const editMedPrescribedBy = document.getElementById("editMedPrescribedBy");

const MEDICATION_CATALOG = [
  { name: "Amlodipine", dosage: "5mg", defaultFrequency: "Once daily" },
  { name: "Metformin", dosage: "500mg", defaultFrequency: "Twice daily" },
  { name: "Multivitamins", dosage: "1 tablet", defaultFrequency: "Once daily" },
  { name: "Losartan", dosage: "50mg", defaultFrequency: "Once daily" },
  { name: "Atorvastatin", dosage: "10mg", defaultFrequency: "Once daily" },
  { name: "Clopidogrel", dosage: "75mg", defaultFrequency: "Once daily" },
  { name: "Vitamin C", dosage: "500mg", defaultFrequency: "Once daily" },
];

const FREQUENCY_OPTIONS = [
  "Once daily",
  "Twice daily",
  "Three times daily",
  "Every other day",
  "Weekly",
  "As needed",
];

const editMedicationModal = editMedicationModalEl && typeof bootstrap !== "undefined"
  ? new bootstrap.Modal(editMedicationModalEl)
  : null;

let editingMedicationId = null;

function showFeedback(message, type = "warning") {
  medicationFeedback.className = `alert alert-${type} mt-3`;
  medicationFeedback.textContent = message;
  medicationFeedback.classList.remove("d-none");
}

function hideFeedback() {
  medicationFeedback.classList.add("d-none");
}

function renderTableMessage(message) {
  medicationTableBody.innerHTML = `
    <tr>
      <td colspan="6" class="text-center text-muted py-3">${message}</td>
    </tr>
  `;
}

function fillSeniorOptions(rows) {
  medSenior.innerHTML = `<option value="">Select senior</option>`;
  rows.forEach((row) => {
    const option = document.createElement("option");
    option.value = row.SeniorID;
    option.textContent = row.FullName;
    medSenior.appendChild(option);
  });
}

function fillMedicationOptions(selectElement) {
  selectElement.innerHTML = `<option value="">Select medication</option>`;
  MEDICATION_CATALOG.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.name;
    option.textContent = item.name;
    selectElement.appendChild(option);
  });
}

function fillFrequencyOptions(selectElement) {
  selectElement.innerHTML = `<option value="">Select frequency</option>`;
  FREQUENCY_OPTIONS.forEach((item) => {
    const option = document.createElement("option");
    option.value = item;
    option.textContent = item;
    selectElement.appendChild(option);
  });
}

function ensureMedicationOption(selectElement, medicationName) {
  if (!medicationName) {
    return;
  }

  const existingOption = Array.from(selectElement.options).some((option) => option.value === medicationName);
  if (existingOption) {
    return;
  }

  const option = document.createElement("option");
  option.value = medicationName;
  option.textContent = medicationName;
  selectElement.appendChild(option);
}

function getMedicationDetails(medicationName) {
  return MEDICATION_CATALOG.find((item) => item.name === medicationName) || null;
}

function syncMedicationFields(medicationSelect, dosageInput, frequencySelect) {
  const details = getMedicationDetails(medicationSelect.value);
  dosageInput.value = details ? details.dosage : "";

  if (details && details.defaultFrequency) {
    frequencySelect.value = details.defaultFrequency;
  }
}

function fillEditSeniorOptions(rows) {
  editMedSenior.innerHTML = `<option value="">Select senior</option>`;
  rows.forEach((row) => {
    const option = document.createElement("option");
    option.value = row.SeniorID;
    option.textContent = row.FullName;
    editMedSenior.appendChild(option);
  });
}

async function loadSeniors() {
  const response = await fetch("/api/seniors");
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load seniors.");
  }

  fillSeniorOptions(rows);
  fillEditSeniorOptions(rows);
}

async function loadMedications() {
  const response = await fetch("/api/medications");
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load medications.");
  }

  if (!rows.length) {
    renderTableMessage("No medications yet.");
    return;
  }

  medicationTableBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>${row.SeniorName || "-"}</td>
          <td>${row.MedName || "-"}</td>
          <td>${row.Dosage || "-"}</td>
          <td>${row.Frequency || "-"}</td>
          <td>${row.PrescribedBy || "-"}</td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-primary me-1" data-action="edit" data-id="${row.MedID}">Edit</button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${row.MedID}">Delete</button>
          </td>
        </tr>
      `
    )
    .join("");
}

async function refreshMedicationData() {
  await Promise.all([loadSeniors(), loadMedications()]);
}

async function editMedication(id) {
  if (!editMedicationModal) {
    showFeedback("Edit modal is unavailable right now.", "danger");
    return;
  }

  const response = await fetch("/api/medications");
  const medications = await response.json();

  if (!response.ok) {
    throw new Error(medications.message || "Failed to load medication details.");
  }

  const row = medications.find((item) => Number(item.MedID) === Number(id));
  if (!row) {
    showFeedback("Medication record not found.", "danger");
    return;
  }

  editingMedicationId = Number(row.MedID);
  ensureMedicationOption(editMedName, row.MedName);
  editMedSenior.value = String(row.SeniorID || "");
  editMedName.value = row.MedName || "";
  editMedDosage.value = row.Dosage || "";
  editMedFrequency.value = row.Frequency || "";
  editMedPrescribedBy.value = row.PrescribedBy || "";
  editMedicationModal.show();
}

editMedicationForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!editingMedicationId) {
    showFeedback("No medication selected for editing.", "danger");
    return;
  }

  const seniorId = Number(editMedSenior.value);
  const medName = editMedName.value.trim();
  const dosage = editMedDosage.value.trim();
  const frequency = editMedFrequency.value.trim();
  const prescribedBy = editMedPrescribedBy.value.trim();

  if (!Number.isInteger(seniorId) || seniorId <= 0 || !medName) {
    showFeedback("Senior and medication name are required.", "warning");
    return;
  }

  try {
    const updateResponse = await fetch(`/api/medications/${editingMedicationId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        SeniorID: seniorId,
        MedName: medName,
        Dosage: dosage,
        Frequency: frequency,
        PrescribedBy: prescribedBy,
      }),
    });

    const updateData = await updateResponse.json();
    if (!updateResponse.ok) {
      throw new Error(updateData.message || "Failed to update medication.");
    }

    editMedicationModal.hide();
    editingMedicationId = null;
    showFeedback("Medication updated successfully.", "success");
    await loadMedications();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function deleteMedication(id) {
  const confirmed = window.confirm("Delete this medication record?");
  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/medications/${id}`, { method: "DELETE" });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to delete medication.");
    }

    showFeedback("Medication deleted successfully.", "success");
    await loadMedications();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

medicationForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    SeniorID: Number(medSenior.value),
    MedName: document.getElementById("medName").value.trim(),
    Dosage: document.getElementById("medDosage").value.trim(),
    Frequency: document.getElementById("medFrequency").value.trim(),
    PrescribedBy: document.getElementById("medPrescribedBy").value.trim(),
  };

  try {
    const response = await fetch("/api/medications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Failed to add medication.");
    }

    medicationForm.reset();
    showFeedback("Medication added successfully.", "success");
    await loadMedications();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

medicationTableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  if (button.dataset.action === "edit") {
    await editMedication(button.dataset.id);
  }

  if (button.dataset.action === "delete") {
    await deleteMedication(button.dataset.id);
  }
});

async function initPage() {
  try {
    hideFeedback();
    await refreshMedicationData();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initPage();

fillMedicationOptions(document.getElementById("medName"));
fillFrequencyOptions(document.getElementById("medFrequency"));
fillMedicationOptions(editMedName);
fillFrequencyOptions(editMedFrequency);

document.getElementById("medName").addEventListener("change", () => {
  syncMedicationFields(document.getElementById("medName"), document.getElementById("medDosage"), document.getElementById("medFrequency"));
});

editMedName.addEventListener("change", () => {
  syncMedicationFields(editMedName, editMedDosage, editMedFrequency);
});
