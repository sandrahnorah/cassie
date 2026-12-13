const API_URL = window.CASSIE_API_URL;
const token = localStorage.getItem("cassiesSpaToken");
const bookingList = document.getElementById("bookingList");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function ownerRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Request failed.");
  }

  return data;
}

async function verifyOwner() {
  if (!token) {
    window.location.replace("login.html");
    return;
  }

  try {
    const data = await ownerRequest("/auth/me");

    if (data.user.role !== "owner") {
      window.location.replace("customer.html");
      return;
    }

    document.getElementById("ownerName").textContent = data.user.name;
    await loadBookings();
  } catch {
    localStorage.removeItem("cassiesSpaToken");
    localStorage.removeItem("cassiesSpaUser");
    window.location.replace("login.html");
  }
}

async function loadBookings() {
  bookingList.textContent = "Loading bookings...";

  try {
    const data = await ownerRequest("/owner/bookings");

    if (!data.bookings.length) {
      bookingList.innerHTML = "<p>No appointment requests yet.</p>";
      return;
    }

    bookingList.innerHTML = data.bookings.map(booking => {
      const date = new Date(booking.preferredDate).toLocaleDateString();
      const created = new Date(booking.createdAt).toLocaleString();

      return `
        <div class="booking-entry">
          <div class="booking-entry-top">
            <strong>${escapeHTML(booking.customerName)}</strong>
            <span class="booking-status">${escapeHTML(booking.status)}</span>
          </div>
          <p><strong>Service:</strong> ${escapeHTML(booking.service)}</p>
          <p><strong>Phone:</strong> ${escapeHTML(booking.customerPhone)}</p>
          <p><strong>Preferred date:</strong> ${escapeHTML(date)}</p>
          <p><strong>Details:</strong> ${escapeHTML(booking.message || "None")}</p>
          <p class="muted">Received: ${escapeHTML(created)}</p>
          <div class="booking-actions">
            ${booking.status === "pending" ? `
              <button data-id="${booking._id}" data-status="confirmed">Approve</button>
              <button data-id="${booking._id}" data-status="rejected">Reject</button>
            ` : ""}
            ${booking.status === "confirmed" ? `
              <button data-id="${booking._id}" data-status="completed">Complete</button>
              <button data-id="${booking._id}" data-status="cancelled">Cancel</button>
            ` : ""}
          </div>
        </div>
      `;
    }).join("");

    bookingList.querySelectorAll("[data-status]").forEach(button => {
      button.addEventListener("click", () => {
        updateBooking(button.dataset.id, button.dataset.status);
      });
    });

  } catch (error) {
    bookingList.textContent = error.message;
  }
}

async function updateBooking(id, status) {
  try {
    await ownerRequest(`/owner/bookings/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });

    await loadBookings();
  } catch (error) {
    alert(error.message);
  }
}

document.getElementById("logoutBtn").addEventListener("click", () => {
  localStorage.removeItem("cassiesSpaToken");
  localStorage.removeItem("cassiesSpaUser");
  window.location.replace("login.html");
});

verifyOwner();
