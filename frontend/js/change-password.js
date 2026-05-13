function getCurrentUser() {
  try {
    const raw = localStorage.getItem("currentUser") || sessionStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  } catch (_error) {
    return null;
  }
}

const currentUser = getCurrentUser();
const form = document.getElementById("changePasswordForm");
const feedback = document.getElementById("changePasswordFeedback");
const usernameDisplay = document.getElementById("usernameDisplay");
const currentPasswordInput = document.getElementById("currentPassword");
const newPasswordInput = document.getElementById("newPassword");
const confirmPasswordInput = document.getElementById("confirmPassword");
const submitButton = form.querySelector("button[type='submit']");

function showFeedback(message, type = "warning") {
  feedback.className = `alert alert-${type}`;
  feedback.textContent = message;
  feedback.classList.remove("d-none");
}

function redirectToDashboard(user) {
  if (user.Role === "Admin") {
    window.location.href = "/pages/admin/health-dashboard.html";
    return;
  }

  if (user.Role === "Caregiver") {
    window.location.href = "/pages/caregiver/caregiver-dashboard.html";
    return;
  }

  window.location.href = "/pages/admin/health-dashboard.html";
}

if (!currentUser) {
  window.location.href = "/pages/auth/login.html";
}

if (currentUser && !currentUser.MustChangePassword) {
  redirectToDashboard(currentUser);
}

if (currentUser) {
  usernameDisplay.value = currentUser.Username || "Unknown account";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const currentPassword = currentPasswordInput.value;
  const newPassword = newPasswordInput.value;
  const confirmPassword = confirmPasswordInput.value;

  if (newPassword !== confirmPassword) {
    showFeedback("New password and confirmation do not match.", "danger");
    return;
  }

  try {
    submitButton.disabled = true;

    const response = await fetch("/api/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        UserID: currentUser.UserID,
        CurrentPassword: currentPassword,
        NewPassword: newPassword,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to change password.");
    }

    localStorage.setItem("currentUser", JSON.stringify(data.user));
    sessionStorage.setItem("currentUser", JSON.stringify(data.user));
    redirectToDashboard(data.user);
  } catch (error) {
    showFeedback(error.message, "danger");
  } finally {
    submitButton.disabled = false;
  }
});