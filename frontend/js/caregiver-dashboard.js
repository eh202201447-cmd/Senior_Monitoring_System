if (typeof guardRole === "function") {
  guardRole("Caregiver", "/pages/auth/login.html");
}

const currentUser = typeof getCurrentUser === "function" ? getCurrentUser() : null;

const loggedInCaregiverName = document.getElementById("loggedInCaregiverName");
const refreshButton = document.getElementById("refreshButton");
const assignedSeniorTableBody = document.getElementById("assignedSeniorTableBody");
const alertTableBody = document.getElementById("alertTableBody");
const caregiverFeedback = document.getElementById("caregiverFeedback");
const assignedCountEl = document.getElementById("assignedCount");
const criticalCountEl = document.getElementById("criticalCount");
const averageHeartRateEl = document.getElementById("averageHeartRate");

let activeCaregiverId = null;

function showFeedback(message, type = "warning") {
  caregiverFeedback.className = `alert alert-${type} mt-3`;
  caregiverFeedback.textContent = message;
  caregiverFeedback.classList.remove("d-none");
}

function hideFeedback() {
  caregiverFeedback.classList.add("d-none");
}

function formatDateTime(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function setLockedState(message) {
  activeCaregiverId = null;
  loggedInCaregiverName.textContent = message;
  refreshButton.disabled = true;
  assignedSeniorTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">No assigned seniors to display.</td></tr>`;
  alertTableBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No alerts to show.</td></tr>`;
  assignedCountEl.textContent = "0";
  criticalCountEl.textContent = "0";
  averageHeartRateEl.textContent = "No data";
}

async function loadCaregiverIdentity() {
  if (!currentUser || currentUser.Role !== "Caregiver" || !currentUser.CaregiverID) {
    setLockedState("Invalid caregiver session");
    throw new Error("Caregiver session is invalid. Please login again.");
  }

  const response = await fetch("/api/caregivers");
  const caregivers = await response.json();

  if (!response.ok) {
    throw new Error(caregivers.message || "Failed to load caregiver profile.");
  }

  const ownRecord = caregivers.find((caregiver) => Number(caregiver.CaregiverID) === Number(currentUser.CaregiverID));

  if (!ownRecord) {
    setLockedState("Caregiver account not found");
    throw new Error("Caregiver account was not found. Please contact admin.");
  }

  activeCaregiverId = Number(ownRecord.CaregiverID);
  loggedInCaregiverName.textContent = `Hi, ${ownRecord.FullName || "Unknown caregiver"}!`;
  refreshButton.disabled = false;
}

async function loadDashboard() {
  const caregiverId = activeCaregiverId;

  if (!caregiverId) {
    throw new Error("No caregiver session available. Please login again.");
  }

  const response = await fetch(`/api/caregiver-dashboard?caregiverId=${encodeURIComponent(caregiverId)}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Failed to load caregiver dashboard.");
  }

  assignedCountEl.textContent = data.length;
  criticalCountEl.textContent = data.filter((row) => row.AlertLevel === "Critical").length;
  const heartRates = data.map((row) => Number(row.HeartRate)).filter((value) => Number.isFinite(value));
  averageHeartRateEl.textContent = heartRates.length
    ? `${Math.round(heartRates.reduce((sum, value) => sum + value, 0) / heartRates.length)} bpm`
    : "No data";

  if (!data.length) {
    assignedSeniorTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">No assigned seniors found.</td></tr>`;
    alertTableBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No alerts to show.</td></tr>`;
    return;
  }

  assignedSeniorTableBody.innerHTML = data
    .map(
      (row) => `
        <tr>
          <td>${row.FullName || "-"}</td>
          <td>${row.Age || "-"}</td>
          <td><span class="badge text-bg-${row.AlertLevel === "Critical" ? "danger" : row.AlertLevel === "Monitoring" ? "warning" : "success"}">${row.Status || "Stable"}</span></td>
          <td>${row.HeartRate ? `${row.HeartRate} bpm` : "No log"}</td>
          <td>${formatDateTime(row.LastUpdated)}</td>
          <td>${row.AlertLevel || "Stable"}</td>
        </tr>
      `
    )
    .join("");

  alertTableBody.innerHTML = data
    .filter((row) => row.AlertLevel === "Critical" || row.AlertLevel === "Monitoring")
    .map(
      (row) => `
        <tr>
          <td>${row.FullName || "-"}</td>
          <td>${row.Status || "Stable"}</td>
          <td>${row.HeartRate ? `${row.HeartRate} bpm` : "No log"}</td>
          <td>${formatDateTime(row.LastUpdated)}</td>
          <td><span class="badge text-bg-${row.AlertLevel === "Critical" ? "danger" : "warning"}">${row.AlertLevel}</span></td>
        </tr>
      `
    )
    .join("");

  if (!alertTableBody.innerHTML) {
    alertTableBody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No alerts to show.</td></tr>`;
  }
}

refreshButton.addEventListener("click", async () => {
  try {
    hideFeedback();
    await loadDashboard();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function initCaregiverDashboard() {
  try {
    hideFeedback();
    await loadCaregiverIdentity();
    await loadDashboard();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initCaregiverDashboard();