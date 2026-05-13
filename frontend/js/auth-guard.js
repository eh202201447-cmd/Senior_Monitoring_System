function getCurrentUser() {
  try {
    const raw = localStorage.getItem("currentUser") || sessionStorage.getItem("currentUser");
    return raw ? JSON.parse(raw) : null;
  } catch (_error) {
    return null;
  }
}

function setCurrentUser(user) {
  localStorage.setItem("currentUser", JSON.stringify(user));
  sessionStorage.setItem("currentUser", JSON.stringify(user));
}

function clearCurrentUser() {
  localStorage.removeItem("currentUser");
  sessionStorage.removeItem("currentUser");
}

async function validateCurrentUser(currentUser) {
  if (!currentUser || !currentUser.UserID || !currentUser.SessionToken) {
    return false;
  }

  try {
    const response = await fetch(`/api/session/validate?UserID=${encodeURIComponent(currentUser.UserID)}&SessionToken=${encodeURIComponent(currentUser.SessionToken)}`);
    const data = await response.json();

    // Only return false if explicitly unauthorized (token mismatch)
    // Allow access if there's any error (server down, etc)
    if (response.status === 401 && data && !data.active) {
      return false;
    }

    // Update user data if validation returned fresh data
    if (response.ok && data.user) {
      setCurrentUser(data.user);
    }

    return true;
  } catch (_error) {
    // Network error - allow access if server unreachable
    return true;
  }
}

function guardRole(expectedRole, fallbackUrl) {
  const currentUser = getCurrentUser();
  const isAuthPage = window.location.pathname.includes("/pages/auth/");

  // Don't validate on auth pages (login, change-password)
  if (isAuthPage) {
    return true;
  }

  const isPasswordChangePage = window.location.pathname.includes("/pages/auth/change-password.html");

  if (!currentUser) {
    window.location.href = "/pages/auth/login.html";
    return false;
  }

  if (currentUser.MustChangePassword && !isPasswordChangePage) {
    window.location.href = "/pages/auth/change-password.html";
    return false;
  }

  if (expectedRole && currentUser.Role !== expectedRole) {
    window.location.href = fallbackUrl;
    return false;
  }

  // Validate session asynchronously on protected pages only
  validateCurrentUser(currentUser).then((isValid) => {
    if (!isValid) {
      window.location.href = "/pages/auth/login.html";
    }
  }).catch(() => {
    // Network error - allow access if server unreachable
  });

  return true;
}

// Listen for changes in storage from other tabs
window.addEventListener("storage", (event) => {
  if (event.key === "currentUser") {
    const oldUser = event.oldValue ? JSON.parse(event.oldValue) : null;
    const newUser = event.newValue ? JSON.parse(event.newValue) : null;

    // If a different user logged in, redirect to login
    if (oldUser && newUser && oldUser.UserID !== newUser.UserID) {
      window.location.href = "/pages/auth/login.html";
    }

    // If user was cleared, redirect to login
    if (oldUser && !newUser && !window.location.pathname.includes("/pages/auth/login.html")) {
      window.location.href = "/pages/auth/login.html";
    }
  }
});

function logout() {
  clearCurrentUser();
  window.location.href = "/pages/auth/login.html";
}

function injectSidebarQuickInfo() {
  const sidebar = document.querySelector(".app-sidebar");
  if (!sidebar) {
    return;
  }

  const existingCard = sidebar.querySelector(".sidebar-quick-card");
  if (existingCard) {
    return;
  }

  const currentUser = getCurrentUser();
  if (!currentUser) {
    return;
  }

  const mountTarget = sidebar.querySelector(".mt-auto") || sidebar.lastElementChild;
  if (!mountTarget) {
    return;
  }

  const today = new Date();
  const formattedDate = today.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const quickCard = document.createElement("section");
  quickCard.className = "sidebar-quick-card";
  quickCard.innerHTML = `
    <p class="sidebar-quick-title mb-2">Quick Info</p>
    <div class="sidebar-quick-row"><span>Account</span><strong>${currentUser.Username || "-"}</strong></div>
    <div class="sidebar-quick-row"><span>Role</span><strong>${currentUser.Role || "-"}</strong></div>
    <div class="sidebar-quick-row"><span>Date</span><strong>${formattedDate}</strong></div>
  `;

  sidebar.insertBefore(quickCard, mountTarget);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", injectSidebarQuickInfo);
} else {
  injectSidebarQuickInfo();
}

window.addEventListener("storage", (event) => {
  if (event.key !== "currentUser") {
    return;
  }

  const currentUser = getCurrentUser();
  const nextUser = event.newValue ? JSON.parse(event.newValue) : null;

  if (!nextUser || !currentUser || currentUser.UserID !== nextUser.UserID) {
    clearCurrentUser();
    if (!window.location.pathname.includes("/pages/auth/login.html")) {
      window.location.href = "/pages/auth/login.html";
    }
  }
});