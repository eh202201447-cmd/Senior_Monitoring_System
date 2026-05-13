if (typeof guardRole === "function") {
  guardRole("Caregiver", "/pages/auth/login.html");
}

const currentUser = typeof getCurrentUser === "function" ? getCurrentUser() : null;

const feedback = document.getElementById("caregiverVisitFeedback");
const form = document.getElementById("visitForm");
const seniorSelect = document.getElementById("visitSeniorSelect");
const visitorNameSelect = document.getElementById("visitVisitorName");
const submitButton = form.querySelector("button[type='submit']");

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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
  visitorNameSelect.innerHTML = `<option value="">${message}</option>`;
  visitorNameSelect.disabled = true;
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
  visitorNameSelect.innerHTML = `<option value="">Select a senior first</option>`;
  visitorNameSelect.disabled = true;

  if (seniorSelect.value) {
    await loadEmergencyContact(seniorSelect.value);
  }
}

async function loadEmergencyContact(seniorId) {
  if (!seniorId) {
    visitorNameSelect.innerHTML = `<option value="">Select a senior first</option>`;
    visitorNameSelect.disabled = true;
    return;
  }

  try {
    const response = await fetch(`/api/seniors/${seniorId}`);
    const senior = await response.json();

    if (!response.ok) {
      throw new Error(senior.message || "Failed to load senior information.");
    }

    if (senior.EmergencyContact) {
      const safeContact = escapeHtml(senior.EmergencyContact);
      visitorNameSelect.innerHTML = `
        <option value="">Select emergency contact</option>
        <option value="${safeContact}" selected>${safeContact}</option>
      `;
      visitorNameSelect.disabled = false;
    } else {
      visitorNameSelect.innerHTML = `<option value="">No emergency contact available</option>`;
      visitorNameSelect.disabled = true;
    }
  } catch (error) {
    visitorNameSelect.innerHTML = `<option value="">Unable to load emergency contact</option>`;
    visitorNameSelect.disabled = true;
    console.error("Error loading emergency contact:", error);
  }
}

seniorSelect.addEventListener("change", (event) => {
  loadEmergencyContact(event.target.value);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const selectedVisitor = visitorNameSelect.value || null;
  let visitorName = selectedVisitor;
  let visitorContactNumber = null;

  if (selectedVisitor && selectedVisitor.includes(" - ")) {
    const splitIndex = selectedVisitor.lastIndexOf(" - ");
    visitorName = selectedVisitor.slice(0, splitIndex).trim() || null;
    visitorContactNumber = selectedVisitor.slice(splitIndex + 3).trim() || null;
  }

  const payload = {
    CaregiverID: Number(currentUser.CaregiverID),
    SeniorID: Number(seniorSelect.value),
    VisitorName: visitorName,
    VisitorContactNumber: visitorContactNumber,
    Remarks: document.getElementById("visitRemarks").value.trim(),
    FollowUpDate: document.getElementById("followUpDate").value || null,
    VisitStatus: document.getElementById("visitStatus").value,
  };

  try {
    const response = await fetch("/api/caregiver-visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Failed to save visit.");
    }

    form.reset();
    visitorNameSelect.innerHTML = `<option value="">Select a senior first</option>`;
    visitorNameSelect.disabled = true;
    showFeedback("Visit saved successfully.", "success");
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function initPage() {
  try {
    hideFeedback();
    await loadAssignedSeniors();
    await loadEmergencyContact(seniorSelect.value);
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initPage();