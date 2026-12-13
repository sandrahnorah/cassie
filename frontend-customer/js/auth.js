const API_URL = window.CASSIE_API_URL;

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

function saveSession(data, message) {
  if (data.user?.role === "owner") {
    message.textContent =
      "Administrator account detected. Please sign in through the Admin portal.";
    return;
  }

  if (data.user?.role !== "customer") {
    message.textContent = "This account cannot access the customer portal.";
    return;
  }

  localStorage.setItem("cassiesSpaToken", data.token);
  localStorage.setItem("cassiesSpaUser", JSON.stringify(data.user));

  window.location.href = "customer.html";
}

const registerForm = document.getElementById("registerForm");

registerForm?.addEventListener("submit", async event => {
  event.preventDefault();

  const message = document.getElementById("registerMessage");
  const form = new FormData(registerForm);

  message.textContent = "Creating your account...";

  try {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
        password: form.get("password")
      })
    });

    saveSession(data, message);
  } catch (error) {
    message.textContent = error.message;
  }
});

const loginForm = document.getElementById("loginForm");

loginForm?.addEventListener("submit", async event => {
  event.preventDefault();

  const message = document.getElementById("loginMessage");
  const form = new FormData(loginForm);

  message.textContent = "Signing in...";

  try {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: form.get("email"),
        password: form.get("password")
      })
    });

    saveSession(data, message);
  } catch (error) {
    message.textContent = error.message;
  }
});

const logoutButton = document.getElementById("logoutButton");

logoutButton?.addEventListener("click", () => {
  localStorage.removeItem("cassiesSpaToken");
  localStorage.removeItem("cassiesSpaUser");
  window.location.href = "login.html";
});

// Protect the customer dashboard from unauthenticated access.
if (window.location.pathname.endsWith("/customer.html")) {
  (async () => {
    const token = localStorage.getItem("cassiesSpaToken");

    if (!token) {
      window.location.href = "login.html";
      return;
    }

    try {
      const data = await apiRequest("/auth/me", {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (data.user.role !== "customer") {
        window.location.href = "https://cassandrah-spa-admin.vercel.app/";
        return;
      }

      document.getElementById("customerWelcome").textContent =
        `Welcome back, ${data.user.name}.`;
    } catch {
      localStorage.removeItem("cassiesSpaToken");
      localStorage.removeItem("cassiesSpaUser");
      window.location.href = "login.html";
    }
  })();
}
