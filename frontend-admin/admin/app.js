const API_URL = window.CASSIE_API_URL;
const token = localStorage.getItem("cassiesSpaToken");

let currentBookings = [];
let installPrompt = null;

const $ = id => document.getElementById(id);

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

async function api(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  const contentType = response.headers.get("content-type") || "";
  let data = {};

  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = { message: text || "Unexpected server response." };
  }

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status}).`);
  }

  return data;
}

function showPage(page) {
  document.querySelectorAll(".page").forEach(section => {
    section.classList.toggle("active", section.id === `page-${page}`);
  });

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  const titles = {
    overview: "Overview",
    bookings: "Appointments",
    products: "Products",
    customers: "Customers",
    settings: "Settings"
  };

  if ($("pageTitle")) {
    $("pageTitle").textContent = titles[page] || "Dashboard";
  }
}

function navigateFromHash() {
  const page = location.hash.replace(/^#/, "") || "overview";
  const section = document.getElementById(`page-${page}`);

  if (!section || !section.classList.contains("page")) {
    showPage("overview");
    return;
  }

  showPage(page);
}

window.addEventListener("hashchange", navigateFromHash);
navigateFromHash();

function bookingCard(booking) {
  const parsedDate = new Date(booking.preferredDate);
  const date = Number.isNaN(parsedDate.getTime())
    ? "Date unavailable"
    : parsedDate.toLocaleDateString();

  let actions = "";

  if (booking.status === "pending") {
    actions = `
      <button data-id="${escapeHTML(booking._id)}" data-status="confirmed">Approve</button>
      <button class="danger" data-id="${escapeHTML(booking._id)}" data-status="rejected">Reject</button>
    `;
  } else if (booking.status === "confirmed") {
    actions = `
      <button data-id="${escapeHTML(booking._id)}" data-status="completed">Complete</button>
      <button class="danger" data-id="${escapeHTML(booking._id)}" data-status="cancelled">Cancel</button>
    `;
  }

  return `
    <article class="booking">
      <div class="booking-head">
        <strong>${escapeHTML(booking.customerName)}</strong>
        <span class="status">${escapeHTML(booking.status)}</span>
      </div>
      <p><strong>Service:</strong> ${escapeHTML(booking.service)}</p>
      <p><strong>Phone:</strong> ${escapeHTML(booking.customerPhone)}</p>
      <p><strong>Preferred date:</strong> ${escapeHTML(date)}</p>
      <p><strong>Details:</strong> ${escapeHTML(booking.message || "None")}</p>
      <div class="booking-actions">${actions}</div>
    </article>
  `;
}

// One delegated listener handles actions in both booking lists.
document.addEventListener("click", async event => {
  const button = event.target.closest("[data-status]");
  if (!button) return;

  const id = button.dataset.id;
  const status = button.dataset.status;

  if (!/^[a-f\d]{24}$/i.test(id || "")) {
    alert("Invalid appointment reference.");
    return;
  }

  button.disabled = true;

  try {
    await api(`/owner/bookings/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });

    await loadBookings();
  } catch (error) {
    alert(error.message);
    button.disabled = false;
  }
});

async function loadBookings() {
  const data = await api("/owner/bookings");
  currentBookings = Array.isArray(data.bookings) ? data.bookings : [];

  const pending = currentBookings.filter(b => b.status === "pending").length;
  const confirmed = currentBookings.filter(b => b.status === "confirmed").length;

  if ($("totalBookings")) $("totalBookings").textContent = currentBookings.length;
  if ($("pendingBookings")) $("pendingBookings").textContent = pending;
  if ($("confirmedBookings")) $("confirmedBookings").textContent = confirmed;

  if ($("bookingList")) {
    $("bookingList").innerHTML = currentBookings.length
      ? currentBookings.map(bookingCard).join("")
      : '<div class="empty">No appointment requests yet.</div>';
  }

  if ($("recentBookings")) {
    $("recentBookings").innerHTML = currentBookings.length
      ? currentBookings.slice(0, 5).map(bookingCard).join("")
      : '<div class="empty">No appointments recorded yet.</div>';
  }
}

async function startAdmin() {
  if (!token) {
    location.replace("../index.html");
    return;
  }

  try {
    const data = await api("/auth/me");

    if (!data.user || data.user.role !== "owner") {
      localStorage.removeItem("cassiesSpaToken");
      localStorage.removeItem("cassiesSpaUser");
      location.replace("../index.html");
      return;
    }

    if ($("ownerName")) {
      $("ownerName").textContent = data.user.name || "Owner";
    }

    if ($("accountDetails")) {
      $("accountDetails").textContent =
        [data.user.name, data.user.email, data.user.phone]
          .filter(Boolean).join(" · ");
    }

    await loadBookings();

  } catch (error) {
    console.error("Admin startup failed:", error);

    const message = document.createElement("p");
    message.className = "error-message";
    message.textContent =
      `Unable to load the dashboard: ${error.message}. Your session has been preserved.`;

    document.querySelector("main")?.prepend(message);
  }
}

if ($("refreshBtn")) {
  $("refreshBtn").addEventListener("click", async () => {
    try {
      await loadBookings();
    } catch (error) {
      alert(error.message);
    }
  });
}

if ($("logoutBtn")) {
  $("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("cassiesSpaToken");
    localStorage.removeItem("cassiesSpaUser");
    location.replace("../index.html");
  });
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;

  if ($("installBtn")) $("installBtn").hidden = false;
});

if ($("installBtn")) {
  $("installBtn").addEventListener("click", async () => {
    if (!installPrompt) return;

    installPrompt.prompt();
    await installPrompt.userChoice;

    installPrompt = null;
    $("installBtn").hidden = true;
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then(registrations => registrations
      .filter(registration => new URL(registration.scope).pathname.includes("/admin/"))
      .forEach(registration => registration.unregister())
    )
    .catch(error => console.error("Admin service worker cleanup failed:", error));
}

startAdmin();
