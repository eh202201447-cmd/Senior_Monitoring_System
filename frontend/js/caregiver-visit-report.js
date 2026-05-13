if (typeof guardRole === "function") {
  guardRole("Admin", "/pages/auth/login.html");
}

const totalSeniorsEl = document.getElementById("totalSeniors");
const avgHeartRateEl = document.getElementById("averageHeartRate");
const totalVisitsEl = document.getElementById("totalVisits");
const topCaregiverNameEl = document.getElementById("topCaregiverName");
const topCaregiverVisitsEl = document.getElementById("topCaregiverVisits");
const workloadSuggestionEl = document.getElementById("workloadSuggestion");
const reportTableBody = document.getElementById("reportTableBody");
const reportFeedback = document.getElementById("reportFeedback");

function showFeedback(message, type = "warning") {
  reportFeedback.className = `alert alert-${type} mt-3`;
  reportFeedback.textContent = message;
  reportFeedback.classList.remove("d-none");
}

function hideFeedback() {
  reportFeedback.classList.add("d-none");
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

function setWorkloadSuggestion(caregiverName, visitCount) {
  if (!workloadSuggestionEl) {
    return;
  }

  const safeName = caregiverName || "Top caregiver";
  const count = Number(visitCount) || 0;

  if (count >= 8) {
    workloadSuggestionEl.className = "workload-suggestion workload-danger mt-3";
    workloadSuggestionEl.textContent = `${safeName} has a high workload (${count} visits). Suggestion: reassign at least one senior for better coverage.`;
    return;
  }

  if (count >= 4) {
    workloadSuggestionEl.className = "workload-suggestion workload-warning mt-3";
    workloadSuggestionEl.textContent = `${safeName} has a moderate workload (${count} visits). Suggestion: continue monitoring assignments.`;
    return;
  }

  workloadSuggestionEl.className = "workload-suggestion workload-success mt-3";
  workloadSuggestionEl.textContent = `${safeName} has a light workload (${count} visits). Suggestion: current assignment appears balanced.`;
}

async function loadSummary() {
  const [summaryResponse, cteResponse] = await Promise.all([
    fetch("/api/reports/caregiver-visits/summary"),
    fetch("/api/reports/caregiver-visits/cte-summary"),
  ]);

  const summaryData = await summaryResponse.json();
  const cteData = await cteResponse.json();

  if (!summaryResponse.ok) {
    throw new Error(summaryData.message || "Failed to load summary.");
  }

  if (!cteResponse.ok) {
    throw new Error(cteData.message || "Failed to load CTE summary.");
  }

  totalSeniorsEl.textContent = summaryData.TotalSeniors ?? 0;
  avgHeartRateEl.textContent = summaryData.AverageHeartRate ? `${summaryData.AverageHeartRate} bpm` : "No data";
  totalVisitsEl.textContent = summaryData.TotalVisits ?? 0;
  topCaregiverNameEl.textContent = cteData.CaregiverName || "No data";
  topCaregiverVisitsEl.textContent = cteData.VisitCount ?? 0;
  setWorkloadSuggestion(cteData.CaregiverName, cteData.VisitCount);
}

async function loadReportRows() {
  const response = await fetch("/api/reports/caregiver-visits");
  const rows = await response.json();

  if (!response.ok) {
    throw new Error(rows.message || "Failed to load report rows.");
  }

  if (!rows.length) {
    reportTableBody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center text-muted py-4">No visit records found.</td>
      </tr>
    `;
    return;
  }

  reportTableBody.innerHTML = rows
    .map(
      (row) => `
        <tr>
          <td>${row.SeniorName || "-"}</td>
          <td>${row.CaregiverName || "Unassigned"}</td>
          <td>${row.VisitorName || "-"}</td>
          <td>${formatDate(row.VisitDate)}</td>
          <td>${row.HeartRate ? `${row.HeartRate} bpm` : "No logs"}</td>
          <td>${row.BloodPressure || "No logs"}</td>
          <td>${row.Remarks || "-"}</td>
        </tr>
      `
    )
    .join("");
}

async function initReport() {
  try {
    hideFeedback();
    await Promise.all([loadSummary(), loadReportRows()]);
  } catch (error) {
    showFeedback(error.message, "danger");
  }
}

initReport();
