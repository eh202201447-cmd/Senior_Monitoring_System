if (typeof guardRole === "function") {
  guardRole("Admin", "/pages/auth/login.html");
}

const caregiverForm = document.getElementById("caregiverForm");
const assignmentForm = document.getElementById("assignmentForm");
const assignmentSenior = document.getElementById("assignmentSenior");
const assignmentCaregiver = document.getElementById("assignmentCaregiver");
const caregiverTableBody = document.getElementById("caregiverTableBody");
const assignmentTableBody = document.getElementById("assignmentTableBody");
const adminFeedback = document.getElementById("adminFeedback");
const credentialNotice = document.getElementById("credentialNotice");
const credentialEmail = document.getElementById("credentialEmail");
const credentialStatus = document.getElementById("credentialStatus");
const credentialPassword = document.getElementById("credentialPassword");
const copyCredentialPasswordBtn = document.getElementById("copyCredentialPasswordBtn");
const editCaregiverModalEl = document.getElementById("editCaregiverModal");
const editCaregiverForm = document.getElementById("editCaregiverForm");
const editCaregiverFullName = document.getElementById("editCaregiverFullName");
const editCaregiverContact = document.getElementById("editCaregiverContact");
const editCaregiverShift = document.getElementById("editCaregiverShift");

const editCaregiverModal = editCaregiverModalEl && typeof bootstrap !== "undefined"
  ? new bootstrap.Modal(editCaregiverModalEl)
  : null;

let editingCaregiverId = null;

function showFeedback(message, type = "warning") {
  adminFeedback.className = `alert alert-${type} mt-3`;
  adminFeedback.style.whiteSpace = "pre-line";
  adminFeedback.textContent = message;
  adminFeedback.classList.remove("d-none");
}

function hideFeedback() {
  adminFeedback.classList.add("d-none");
}

function hideCredentialNotice() {
  credentialNotice.classList.add("d-none");
  credentialEmail.textContent = "-";
  credentialStatus.textContent = "-";
  credentialPassword.textContent = "-";
  copyCredentialPasswordBtn.textContent = "Copy";
}

function showCredentialNotice(loginEmail, temporaryPassword, emailSent, emailError) {
  credentialEmail.textContent = loginEmail || "-";
  credentialPassword.textContent = temporaryPassword || "unavailable";
  credentialStatus.textContent = emailSent
    ? "Credentials were emailed to the caregiver."
    : `Email not sent: ${emailError || "Check SMTP settings."}`;
  copyCredentialPasswordBtn.textContent = "Copy";
  credentialNotice.classList.remove("d-none");
}

function fillSelectOptions(selectEl, rows, valueKey, labelKey, placeholder) {
  selectEl.innerHTML = `<option value="">${placeholder}</option>`;
  rows.forEach((row) => {
    const option = document.createElement("option");
    option.value = row[valueKey];
    option.textContent = row[labelKey];
    selectEl.appendChild(option);
  });
}

function formatDate(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function renderTableMessage(tableBody, message, colspan) {
  tableBody.innerHTML = `
    <tr>
      <td colspan="${colspan}" class="text-center text-muted py-3">${message}</td>
    </tr>
  `;
}

function buildFullName(firstName, middleName, lastName) {
  return [firstName, middleName, lastName].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

async function loadAssignmentOptions() {
  const [seniorsResponse, caregiversResponse] = await Promise.all([fetch("/api/seniors"), fetch("/api/caregivers")]);
  const seniors = await seniorsResponse.json();
  const caregivers = await caregiversResponse.json();

  if (!seniorsResponse.ok) {
    throw new Error(seniors.message || "Failed to load seniors.");
  }

  if (!caregiversResponse.ok) {
    throw new Error(caregivers.message || "Failed to load caregivers.");
  }

  fillSelectOptions(assignmentSenior, seniors, "SeniorID", "FullName", "Select senior");
  fillSelectOptions(assignmentCaregiver, caregivers, "CaregiverID", "FullName", "Select caregiver");
}

async function loadCaregivers() {
  const response = await fetch("/api/caregivers");
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load caregivers.");
  }

  if (!rows.length) {
    renderTableMessage(caregiverTableBody, "No caregivers yet.", 5);
    return;
  }

  caregiverTableBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>${row.FullName || "-"}</td>
          <td>${row.LoginEmail || "-"}</td>
          <td>${row.ContactNumber || "-"}</td>
          <td>${row.Shift || "-"}</td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-primary me-1" data-action="edit-caregiver" data-id="${row.CaregiverID}">Edit</button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete-caregiver" data-id="${row.CaregiverID}">Delete</button>
          </td>
        </tr>
      `
    )
    .join("");
}

async function loadAssignments() {
  const response = await fetch("/api/assignments");
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load assignments.");
  }

  if (!rows.length) {
    renderTableMessage(assignmentTableBody, "No assignments yet.", 6);
    return;
  }

  assignmentTableBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>${row.SeniorName || "-"}</td>
          <td>${row.EmergencyContact || "-"}</td>
          <td>${row.CaregiverName || "-"}</td>
          <td>${formatDate(row.AssignedAt)}</td>
          <td>${row.Notes || "-"}</td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-danger" data-action="unassign" data-id="${row.AssignmentID}">Unassign</button>
          </td>
        </tr>
      `
    )
    .join("");
}

async function editCaregiver(id) {
  const caregiversResponse = await fetch("/api/caregivers");
  const caregivers = await caregiversResponse.json();
  const caregiver = caregivers.find((item) => Number(item.CaregiverID) === Number(id));

  if (!caregiver) {
    showFeedback("Caregiver not found.", "danger");
    return;
  }

  if (!editCaregiverModal) {
    showFeedback("Edit modal is unavailable right now.", "danger");
    return;
  }

  editingCaregiverId = Number(caregiver.CaregiverID);
  editCaregiverFullName.value = caregiver.FullName || "";
  editCaregiverContact.value = caregiver.ContactNumber || "";
  editCaregiverShift.value = ["Morning", "Afternoon", "Night"].includes(caregiver.Shift) ? caregiver.Shift : "Morning";
  editCaregiverModal.show();
}

editCaregiverForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!editingCaregiverId) {
    showFeedback("No caregiver selected for editing.", "danger");
    return;
  }

  const fullName = editCaregiverFullName.value.trim();
  const contactNumber = editCaregiverContact.value.trim();
  const shift = editCaregiverShift.value;

  if (!fullName) {
    showFeedback("Full name is required.", "warning");
    return;
  }

  if (!["Morning", "Afternoon", "Night"].includes(shift)) {
    showFeedback("Invalid shift. Use Morning, Afternoon, or Night.", "warning");
    return;
  }

  try {
    const response = await fetch(`/api/caregivers/${editingCaregiverId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        FullName: fullName,
        ContactNumber: contactNumber,
        Shift: shift,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Failed to update caregiver.");
    }

    editCaregiverModal.hide();
    editingCaregiverId = null;
    showFeedback("Caregiver updated successfully.", "success");
    await refreshAdminLists();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

async function deleteCaregiver(id) {
  const confirmed = window.confirm("Delete this caregiver?");
  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/caregivers/${id}`, { method: "DELETE" });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to delete caregiver.");
    }

    showFeedback("Caregiver deleted successfully.", "success");
    await refreshAdminLists();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

async function unassignCaregiver(id) {
  const confirmed = window.confirm("Remove this caregiver assignment?");
  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/assignments/${id}`, { method: "DELETE" });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to remove assignment.");
    }

    showFeedback("Assignment removed successfully.", "success");
    await refreshAdminLists();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

async function refreshAdminLists() {
  await Promise.all([loadCaregivers(), loadAssignmentOptions(), loadAssignments()]);
}

caregiverForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideCredentialNotice();

  const payload = {
    FirstName: document.getElementById("caregiverFirstName").value.trim(),
    MiddleName: document.getElementById("caregiverMiddleName").value.trim(),
    LastName: document.getElementById("caregiverLastName").value.trim(),
    LoginEmail: document.getElementById("caregiverEmail").value.trim(),
    ContactNumber: document.getElementById("caregiverContact").value.trim(),
    Shift: document.getElementById("caregiverShift").value,
  };

  try {
    const response = await fetch("/api/caregivers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to add caregiver.");
    }

    caregiverForm.reset();
    const emailLine = data.EmailSent
      ? "Login credentials were emailed to the caregiver."
      : `Email was not sent. ${data.EmailError || "Check SMTP settings."}`;
    const passwordLine = data.TemporaryPassword ? `Temporary password: ${data.TemporaryPassword}` : "Temporary password: unavailable";
    showFeedback(`Caregiver added successfully.\n${emailLine}\n${passwordLine}`, "success");
    showCredentialNotice(data.LoginEmail, data.TemporaryPassword, data.EmailSent, data.EmailError);
    await loadAssignmentOptions();
    await loadCaregivers();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

assignmentForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    SeniorID: Number(assignmentSenior.value),
    CaregiverID: Number(assignmentCaregiver.value),
    Notes: document.getElementById("assignmentNotes").value.trim(),
  };

  try {
    const response = await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to create assignment.");
    }

    assignmentForm.reset();
    showFeedback("Caregiver assigned to senior successfully.", "success");
    await refreshAdminLists();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

copyCredentialPasswordBtn.addEventListener("click", async () => {
  const passwordToCopy = credentialPassword.textContent;

  if (!passwordToCopy || passwordToCopy === "-" || passwordToCopy === "unavailable") {
    return;
  }

  try {
    await navigator.clipboard.writeText(passwordToCopy);
    copyCredentialPasswordBtn.textContent = "Copied";
  } catch (_error) {
    copyCredentialPasswordBtn.textContent = "Copy failed";
  }
});

caregiverTableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const { action, id } = button.dataset;

  if (action === "edit-caregiver") {
    await editCaregiver(id);
  }

  if (action === "delete-caregiver") {
    await deleteCaregiver(id);
  }
});

assignmentTableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action='unassign']");
  if (!button) {
    return;
  }

  await unassignCaregiver(button.dataset.id);
});

async function initAdminPage() {
  try {
    hideFeedback();
    hideCredentialNotice();
    await Promise.all([loadCaregivers(), loadAssignmentOptions(), loadAssignments()]);
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initAdminPage();
