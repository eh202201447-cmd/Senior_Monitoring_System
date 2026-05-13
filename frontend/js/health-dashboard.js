if (typeof guardRole === "function") {
  guardRole("Admin", "/pages/auth/login.html");
}

const tableBody = document.getElementById("healthTableBody");
const searchInput = document.getElementById("search");
const statusFilter = document.getElementById("statusFilter");
const dashboardFeedback = document.getElementById("dashboardFeedback");
const editSeniorModalEl = document.getElementById("editSeniorModal");
const editSeniorForm = document.getElementById("editSeniorForm");
const editSeniorFirstName = document.getElementById("editSeniorFirstName");
const editSeniorMiddleName = document.getElementById("editSeniorMiddleName");
const editSeniorLastName = document.getElementById("editSeniorLastName");
const editEmergencyContactName = document.getElementById("editEmergencyContactName");
const editEmergencyContactNumber = document.getElementById("editEmergencyContactNumber");
const editSeniorStatus = document.getElementById("editSeniorStatus");
const deleteSeniorModalEl = document.getElementById("deleteSeniorModal");
const confirmDeleteSeniorBtn = document.getElementById("confirmDeleteSeniorBtn");
const statusChartCanvas = document.getElementById("statusChart");
const heartRateChartCanvas = document.getElementById("heartRateChart");

const editSeniorModal = editSeniorModalEl && typeof bootstrap !== "undefined"
  ? new bootstrap.Modal(editSeniorModalEl)
  : null;

const deleteSeniorModal = deleteSeniorModalEl && typeof bootstrap !== "undefined"
  ? new bootstrap.Modal(deleteSeniorModalEl)
  : null;

let records = [];
let editingSeniorId = null;
let deletingSeniorId = null;
let statusChart = null;
let heartRateChart = null;

function formatDateTime(value) {
  if (!value) {
    return "No logs yet";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function showFeedback(message, type = "warning") {
  dashboardFeedback.className = `alert alert-${type} mt-3`;
  dashboardFeedback.textContent = message;
  dashboardFeedback.classList.remove("d-none");
}

function hideFeedback() {
  dashboardFeedback.classList.add("d-none");
}

function getStatusBadge(status, badge) {
  const badgeClass = badge || (status === "Critical" ? "danger" : status === "Monitoring" ? "warning" : "success");
  return `<span class="badge text-bg-${badgeClass}">${status || "Stable"}</span>`;
}

function splitFullName(fullName) {
  const normalized = String(fullName || "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { firstName: "", middleName: "", lastName: "" };
  }

  const parts = normalized.split(" ");
  if (parts.length === 1) {
    return { firstName: parts[0], middleName: "", lastName: "" };
  }

  if (parts.length === 2) {
    return { firstName: parts[0], middleName: "", lastName: parts[1] };
  }

  const firstName = parts.shift() || "";
  const lastName = parts.pop() || "";
  const middleName = parts.join(" ");
  return { firstName, middleName, lastName };
}

function buildFullName(firstName, middleName, lastName) {
  return [firstName, middleName, lastName].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function splitEmergencyContact(emergencyContact) {
  const normalized = String(emergencyContact || "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { contactName: "", contactNumber: "" };
  }

  const [left, right] = normalized.split(" - ");
  if (right !== undefined) {
    return { contactName: left.trim(), contactNumber: right.trim() };
  }

  if (/\d/.test(normalized)) {
    return { contactName: "", contactNumber: normalized };
  }

  return { contactName: normalized, contactNumber: "" };
}

function buildEmergencyContact(contactName, contactNumber) {
  return [contactName, contactNumber].filter(Boolean).join(" - ").replace(/\s+/g, " ").trim();
}

function renderRows() {
  if (!records.length) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-muted py-4">No records found.</td>
      </tr>
    `;
    renderCharts([]);
    return;
  }

  tableBody.innerHTML = records
    .map(
      (record) => `
        <tr>
          <td>${record.FullName || "-"}</td>
          <td>${record.CurrentCaregiverName || "Unassigned"}</td>
          <td>${record.HeartRate ? `${record.HeartRate} bpm` : "No logs yet"}</td>
          <td>${record.BloodPressure || "No logs yet"}</td>
          <td>${formatDateTime(record.LastUpdated)}</td>
          <td>${getStatusBadge(record.Status, record.StatusBadge)}</td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-primary me-1" data-action="edit" data-id="${record.SeniorID}">Edit</button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${record.SeniorID}">Delete</button>
          </td>
        </tr>
      `
    )
    .join("");

  renderCharts(records);
}

function destroyCharts() {
  if (statusChart) {
    statusChart.destroy();
    statusChart = null;
  }

  if (heartRateChart) {
    heartRateChart.destroy();
    heartRateChart = null;
  }
}

function renderCharts(rows) {
  if (typeof Chart === "undefined" || !statusChartCanvas || !heartRateChartCanvas) {
    return;
  }

  destroyCharts();

  const statusCounts = { Stable: 0, Monitoring: 0, Critical: 0 };
  rows.forEach((row) => {
    const key = row.Status || "Stable";
    if (statusCounts[key] === undefined) {
      statusCounts[key] = 0;
    }
    statusCounts[key] += 1;
  });

  statusChart = new Chart(statusChartCanvas, {
    type: "doughnut",
    data: {
      labels: Object.keys(statusCounts),
      datasets: [
        {
          data: Object.values(statusCounts),
          backgroundColor: ["#22c55e", "#f59e0b", "#ef4444"],
          borderWidth: 1,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      plugins: {
        legend: { position: "bottom" },
      },
      maintainAspectRatio: false,
      cutout: "60%",
    },
  });

  const heartRateRows = rows
    .filter((row) => Number(row.HeartRate) > 0)
    .sort((a, b) => Number(b.HeartRate) - Number(a.HeartRate))
    .slice(0, 8);

  heartRateChart = new Chart(heartRateChartCanvas, {
    type: "bar",
    data: {
      labels: heartRateRows.map((row) => row.FullName || "Unknown"),
      datasets: [
        {
          label: "Heart Rate (bpm)",
          data: heartRateRows.map((row) => Number(row.HeartRate) || 0),
          backgroundColor: "rgba(59, 130, 246, 0.75)",
          borderColor: "rgba(37, 99, 235, 1)",
          borderWidth: 1,
          borderRadius: 8,
        },
      ],
    },
    options: {
      plugins: {
        legend: { display: false },
      },
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: { stepSize: 10 },
          title: {
            display: true,
            text: "bpm",
          },
        },
        x: {
          ticks: {
            maxRotation: 0,
            minRotation: 0,
          },
        },
      },
    },
  });
}

async function loadRecords() {
  const params = new URLSearchParams();
  const search = searchInput.value.trim();
  const status = statusFilter.value.trim();

  if (search) {
    params.set("search", search);
  }

  if (status) {
    params.set("status", status);
  }

  try {
    hideFeedback();
    const queryString = params.toString() ? `?${params.toString()}` : "";
    const response = await fetch(`/api/health${queryString}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to load records.");
    }

    records = data;
    renderRows();
  } catch (error) {
    records = [];
    renderRows();
    showFeedback(error.message, "danger");
  }
}

async function deleteSenior(id) {
  try {
    const response = await fetch(`/api/seniors/${id}`, { method: "DELETE" });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to delete record.");
    }

    await loadRecords();
    return true;
  } catch (error) {
    showFeedback(error.message, "danger");
    return false;
  }
}

async function editSenior(id) {
  const record = records.find((item) => Number(item.SeniorID) === Number(id));
  if (!record) {
    return;
  }

  if (!editSeniorModal) {
    showFeedback("Edit modal is unavailable right now.", "danger");
    return;
  }

  editingSeniorId = Number(record.SeniorID);
  const nameParts = splitFullName(record.FullName);
  const emergencyContactParts = splitEmergencyContact(record.EmergencyContact);
  editSeniorFirstName.value = nameParts.firstName;
  editSeniorMiddleName.value = nameParts.middleName;
  editSeniorLastName.value = nameParts.lastName;
  editEmergencyContactName.value = emergencyContactParts.contactName;
  editEmergencyContactNumber.value = emergencyContactParts.contactNumber;
  editSeniorStatus.value = ["Stable", "Critical", "Monitoring"].includes(record.Status) ? record.Status : "Stable";
  editSeniorModal.show();
}

editSeniorForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!editingSeniorId) {
    showFeedback("No senior selected for editing.", "danger");
    return;
  }

  const record = records.find((item) => Number(item.SeniorID) === Number(editingSeniorId));
  if (!record) {
    showFeedback("Senior record not found.", "danger");
    return;
  }

  const normalizedStatus = editSeniorStatus.value;
  const firstName = editSeniorFirstName.value.trim();
  const middleName = editSeniorMiddleName.value.trim();
  const lastName = editSeniorLastName.value.trim();
  const emergencyContactName = editEmergencyContactName.value.trim();
  const emergencyContactNumber = editEmergencyContactNumber.value.trim();
  const fullName = buildFullName(firstName, middleName, lastName);
  const emergencyContact = buildEmergencyContact(emergencyContactName, emergencyContactNumber);

  if (!firstName || !lastName) {
    showFeedback("First name and last name are required.", "warning");
    return;
  }

  const payload = {
    FirstName: firstName,
    MiddleName: middleName,
    LastName: lastName,
    FullName: fullName,
    Age: record.Age || null,
    Address: record.Address || null,
    EmergencyContactName: emergencyContactName,
    EmergencyContactNumber: emergencyContactNumber,
    EmergencyContact: emergencyContact || null,
    Status: normalizedStatus,
  };

  try {
    const response = await fetch(`/api/seniors/${editingSeniorId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "Failed to update record.");
    }

    editSeniorModal.hide();
    editingSeniorId = null;
    await loadRecords();
  } catch (error) {
    showFeedback(error.message, "danger");
  }
});

function requestDeleteSenior(id) {
  if (!deleteSeniorModal) {
    showFeedback("Delete modal is unavailable right now.", "danger");
    return;
  }

  deletingSeniorId = Number(id);
  deleteSeniorModal.show();
}

confirmDeleteSeniorBtn.addEventListener("click", async () => {
  if (!deletingSeniorId) {
    return;
  }

  const deleted = await deleteSenior(deletingSeniorId);
  if (deleted) {
    deleteSeniorModal.hide();
    deletingSeniorId = null;
  }
});

tableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const { action, id } = button.dataset;

  if (action === "delete") {
    requestDeleteSenior(id);
  }

  if (action === "edit") {
    await editSenior(id);
  }
});

searchInput.addEventListener("input", loadRecords);
statusFilter.addEventListener("change", loadRecords);

loadRecords();
