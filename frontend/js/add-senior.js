if (typeof guardRole === "function") {
  guardRole("Admin", "/pages/auth/login.html");
}

const form = document.getElementById("addSeniorForm");
const feedback = document.getElementById("formFeedback");
const submitButton = form ? form.querySelector("button[type='submit']") : null;

function showFeedback(message, type) {
  feedback.className = `alert alert-${type} mt-3`;
  feedback.textContent = message;
  feedback.classList.remove("d-none");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";
  }

  const payload = {
    FirstName: form.FirstName.value.trim(),
    MiddleName: form.MiddleName.value.trim(),
    LastName: form.LastName.value.trim(),
    FullName: `${form.FirstName.value.trim()} ${form.MiddleName.value.trim()} ${form.LastName.value.trim()}`.replace(/\s+/g, " ").trim(),
    Age: form.Age.value ? Number(form.Age.value) : null,
    Address: form.Address.value.trim(),
    EmergencyContactName: form.EmergencyContactName.value.trim(),
    EmergencyContactNumber: form.EmergencyContactNumber.value.trim(),
    EmergencyContact: `${form.EmergencyContactName.value.trim()} - ${form.EmergencyContactNumber.value.trim()}`.replace(/\s+/g, " ").trim(),
    Status: form.Status.value,
  };

  try {
    const response = await fetch("/api/seniors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to save record.");
    }

    showFeedback("Senior record saved successfully.", "success");
    form.reset();
  } catch (error) {
    showFeedback(error.message, "danger");
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Save Record";
    }
  }
});
