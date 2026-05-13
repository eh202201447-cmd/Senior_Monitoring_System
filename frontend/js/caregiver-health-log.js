if (typeof guardRole === "function") {
  guardRole("Caregiver", "/pages/auth/login.html");
}

const currentUser = typeof getCurrentUser === "function" ? getCurrentUser() : null;

const feedback = document.getElementById("caregiverHealthFeedback");
const form = document.getElementById("healthLogForm");
const seniorSelect = document.getElementById("healthSeniorSelect");
const submitButton = form.querySelector("button[type='submit']");
const healthLogTableBody = document.getElementById("healthLogTableBody");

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
  submitButton.disabled = true;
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
    return;
  }

  seniorSelect.disabled = false;
  submitButton.disabled = false;
  seniorSelect.innerHTML = rows.map((row) => `<option value="${row.SeniorID}">${row.FullName}</option>`).join("");
}

async function loadHealthLogs() {
  try {
    const response = await fetch(`/api/caregiver-health-logs?caregiverId=${encodeURIComponent(currentUser.CaregiverID)}`);
    const logs = await response.json();

    if (!response.ok) {
      throw new Error(logs.message || "Failed to load health logs.");
    }

    if (!logs.length) {
      healthLogTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">No health logs yet.</td></tr>`;
      return;
    }

    healthLogTableBody.innerHTML = logs
      .map(
        (log) => `
          <tr>
            <td>${log.SeniorName || "-"}</td>
            <td>${log.HeartRate ? `${log.HeartRate} bpm` : "-"}</td>
            <td>${log.BloodPressure || "-"}</td>
            <td>${log.Temperature ? `${log.Temperature}°C` : "-"}</td>
            <td>${log.Notes || "-"}</td>
            <td>${log.LogTimestamp ? new Date(log.LogTimestamp).toLocaleString() : "-"}</td>
          </tr>
        `
      )
      .join("");
  } catch (error) {
    healthLogTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-3">Error loading logs.</td></tr>`;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    CaregiverID: Number(currentUser.CaregiverID),
    SeniorID: Number(seniorSelect.value),
    HeartRate: Number(document.getElementById("heartRate").value),
    BloodPressure: document.getElementById("bloodPressure").value.trim(),
    Temperature: Number(document.getElementById("temperature").value),
    Notes: document.getElementById("healthNotes").value.trim(),
  };

  try {
    const response = await fetch("/api/caregiver-health-logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Failed to save health log.");
    }

    form.reset();
    showFeedback("Health log saved successfully.", "success");
    await loadHealthLogs();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function initPage() {
  try {
    hideFeedback();
    await loadAssignedSeniors();
    await loadHealthLogs();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initPage();