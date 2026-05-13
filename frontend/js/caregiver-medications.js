if (typeof guardRole === "function") {
  guardRole("Caregiver", "/pages/auth/login.html");
}

const currentUser = typeof getCurrentUser === "function" ? getCurrentUser() : null;

const feedback = document.getElementById("caregiverMedicationFeedback");
const seniorSelect = document.getElementById("medicationSeniorSelect");
const medicationTableBody = document.getElementById("medicationTableBody");

function showFeedback(message, type = "warning") {
  feedback.className = `alert alert-${type}`;
  feedback.textContent = message;
  feedback.classList.remove("d-none");
}

function hideFeedback() {
  feedback.classList.add("d-none");
}

function setLockedState(message) {
  seniorSelect.innerHTML = `<option value="">${message}</option>`;
  seniorSelect.disabled = true;
  medicationTableBody.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-3">No medication data available.</td></tr>`;
}

async function loadAssignedSeniors() {
  if (!currentUser || currentUser.Role !== "Caregiver" || !currentUser.CaregiverID) {
    setLockedState("Invalid caregiver session");
    throw new Error("Caregiver session is invalid. Please login again.");
  }

  const response = await fetch(`/api/caregiver-dashboard?caregiverId=${encodeURIComponent(currentUser.CaregiverID)}`);
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load assigned seniors.");
  }

  if (!rows.length) {
    setLockedState("No assigned seniors");
    return [];
  }

  seniorSelect.disabled = false;
  seniorSelect.innerHTML = rows.map((row) => `<option value="${row.SeniorID}">${row.FullName}</option>`).join("");
  return rows;
}

async function loadMedications(seniorId) {
  const response = await fetch(`/api/caregiver-medications?seniorId=${encodeURIComponent(seniorId)}`);
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load medications.");
  }

  if (!rows.length) {
    medicationTableBody.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-3">No medications found for this senior.</td></tr>`;
    return;
  }

  medicationTableBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>${row.MedName || "-"}</td>
          <td>${row.Dosage || "-"}</td>
          <td>${row.Frequency || "-"}</td>
          <td>${row.PrescribedBy || "-"}</td>
        </tr>
      `
    )
    .join("");
}

seniorSelect.addEventListener("change", async () => {
  try {
    await loadMedications(seniorSelect.value);
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function initPage() {
  try {
    hideFeedback();
    const rows = await loadAssignedSeniors();
    if (rows.length) {
      await loadMedications(rows[0].SeniorID);
    }
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initPage();