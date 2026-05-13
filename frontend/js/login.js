const loginForm = document.getElementById("loginForm");
const loginFeedback = document.getElementById("loginFeedback");

function showFeedback(message, type = "warning") {
  loginFeedback.className = `alert alert-${type}`;
  loginFeedback.textContent = message;
  loginFeedback.classList.remove("d-none");
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    Username: document.getElementById("username").value.trim(),
    Password: document.getElementById("password").value,
  };

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (!response.ok) {
      showFeedback(data.message || "Login failed.", "danger");
      return;
    }

    // Store user data
    if (data.user && data.user.UserID) {
      localStorage.setItem("currentUser", JSON.stringify(data.user));
      sessionStorage.setItem("currentUser", JSON.stringify(data.user));

      // Redirect based on password change requirement and role
      if (data.user.MustChangePassword) {
        window.location.href = "/pages/auth/change-password.html";
        return;
      }

      if (data.user.Role === "Admin") {
        window.location.href = "/pages/admin/health-dashboard.html";
        return;
      }

      if (data.user.Role === "Caregiver") {
        window.location.href = "/pages/caregiver/caregiver-dashboard.html";
        return;
      }

      window.location.href = "/pages/admin/health-dashboard.html";
    } else {
      showFeedback("Login response missing user data.", "danger");
    }
  } catch (error) {
    showFeedback(error.message || "Network error during login.", "danger");
    console.error("Login error:", error);
  }
});

