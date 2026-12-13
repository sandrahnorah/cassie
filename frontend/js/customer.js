(() => {
  "use strict";

  const API = window.CASSIE_API_URL;
  const token = localStorage.getItem("cassiesSpaToken") || localStorage.getItem("cassieToken") || localStorage.getItem("token");

  let currentUser = null;
  let bookings = [];

  const $ = id => document.getElementById(id);

  function authHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    };
  }

  async function api(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...authHeaders(),
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 || response.status === 403) {
      logout();
      throw new Error(data.message || "Your session has expired.");
    }

    if (!response.ok) {
      throw new Error(data.message || "Request failed.");
    }

    return data;
  }

  function logout() {
    localStorage.removeItem("cassiesSpaToken");
    localStorage.removeItem("cassiesSpaUser");
    localStorage.removeItem("cassieToken");
    localStorage.removeItem("token");
    localStorage.removeItem("cassieUser");
    localStorage.removeItem("user");
    location.href = "login.html";
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      '"':"&quot;",
      "'":"&#39;"
    })[char]);
  }

  function showPage(name, updateUrl = true) {
    const target = document.getElementById(`page-${name}`);

    if (!target || !target.classList.contains("page")) {
      console.error("Customer page not found:", name);
      return false;
    }

    document.querySelectorAll(".page").forEach(page => {
      page.classList.toggle("active", page === target);
      page.setAttribute("aria-hidden", page === target ? "false" : "true");
    });

    document.querySelectorAll("[data-page]").forEach(button => {
      const active = button.dataset.page === name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });

    const headings = {
      home: "Customer workspace",
      bookings: "My appointments",
      book: "Book an appointment",
      shop: "Beauty shop",
      profile: "My profile"
    };

    const heading = document.querySelector(".topbar > div:first-child div");
    if (heading) heading.textContent = headings[name] || "Customer workspace";

    if (updateUrl && location.hash !== "#" + name) {
      history.pushState({ page: name }, "", "#" + name);
    }

    $("notificationPanel")?.classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (name === "bookings") loadBookings();

    return true;
  }

  window.addEventListener("popstate", () => {
    showPage(location.hash.replace("#", "") || "home", false);
  });

  function formatDate(value) {
    if (!value) return "Not specified";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "Invalid date"
      : date.toLocaleDateString(undefined, {
          day:"numeric", month:"short", year:"numeric"
        });
  }

  function renderBookings(target, list) {
    const container = $(target);

    if (!list.length) {
      container.innerHTML = '<div class="empty">No appointments found yet.</div>';
      return;
    }

    container.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th>Date</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(booking => `
            <tr>
              <td>${escapeHTML(booking.service)}</td>
              <td>${formatDate(booking.preferredDate)}</td>
              <td><span class="status">${escapeHTML(booking.status)}</span></td>
              <td>
                ${booking.status === "pending"
                  ? `<button class="cancel-booking" data-id="${escapeHTML(booking._id || booking.id)}" style="border:0;background:#f5e8ee;color:#984b6b;border-radius:7px;padding:7px 10px">Cancel</button>`
                  : '<span class="muted">—</span>'}
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
  }

  async function loadBookings() {
    try {
      const data = await api("/customer/bookings");
      bookings = data.bookings || [];

      const upcoming = bookings.filter(booking =>
        ["pending", "confirmed"].includes(booking.status) &&
        new Date(booking.preferredDate) >= new Date(new Date().setHours(0,0,0,0))
      );

      $("totalCount").textContent = bookings.length;
      $("upcomingCount").textContent = upcoming.length;
      $("pendingCount").textContent =
        bookings.filter(booking => booking.status === "pending").length;

      renderBookings("allBookings", bookings);
      renderBookings("recentBookings", bookings.slice(0, 5));
    } catch (error) {
      $("allBookings").innerHTML =
        `<div class="empty">${escapeHTML(error.message)}</div>`;
    }
  }


  let notifications = [];

  function notificationTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  async function loadNotifications() {
    try {
      const data = await api("/customer/notifications");
      notifications = data.notifications || [];

      const badge = $("notificationBadge");
      const unread = Number(data.unreadCount || 0);

      badge.textContent = unread > 99 ? "99+" : unread;
      badge.hidden = unread === 0;

      renderNotifications();
    } catch (error) {
      $("notificationList").innerHTML =
        '<div class="notification-empty">Could not load notifications.</div>';
      console.error("Notifications:", error);
    }
  }

  function renderNotifications() {
    const list = $("notificationList");

    if (!notifications.length) {
      list.innerHTML = '<div class="notification-empty">You have no notifications yet.</div>';
      return;
    }

    list.innerHTML = notifications.map(item => {
      const id = escapeHTML(item._id);
      const unread = !item.readAt;

      return `
        <div class="notification-item ${unread ? "unread" : ""}"
             data-notification-id="${id}">
          <strong>${escapeHTML(item.title)}</strong>
          <p>${escapeHTML(item.message)}</p>
          <small>${notificationTime(item.createdAt)} ${unread ? "· Unread" : "· Read"}</small>
        </div>
      `;
    }).join("");
  }

  async function markNotificationRead(id) {
    try {
      await api(`/customer/notifications/${encodeURIComponent(id)}/read`, {
        method: "PATCH",
        body: JSON.stringify({})
      });
      await loadNotifications();
    } catch (error) {
      console.error("Could not mark notification as read:", error);
    }
  }

  async function loadProfile() {
    const data = await api("/auth/me");
    currentUser = data.user;

    if (!currentUser || currentUser.role !== "customer") {
      logout();
      return;
    }

    const name = currentUser.name || "Customer";
    $("welcomeName").textContent = name.split(" ")[0];
    $("topAvatar").textContent = name.charAt(0).toUpperCase();

    $("profileName").value = currentUser.name || "";
    $("profilePhone").value = currentUser.phone || "";
    $("profileEmail").value = currentUser.email || "";

    $("bookingName").value = currentUser.name || "";
    $("bookingPhone").value = currentUser.phone || "";
  }

  async function initialize() {
    if (!token || !API) {
      logout();
      return;
    }

    try {
      showPage(location.hash.replace("#", "") || "home", false);
      await loadProfile();
      await loadBookings();
      await loadNotifications();

      const today = new Date();
      $("bookingDate").min = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0")
      ].join("-");
    } catch (error) {
      console.error("Customer dashboard:", error);
    }
  }

  document.addEventListener("click", async event => {
    const target = event.target instanceof Element ? event.target : event.target.parentElement;
    if (!target) return;

    const pageButton = target.closest("[data-page]");
    const goButton = target.closest("[data-go]");
    const cancelButton = target.closest(".cancel-booking");
    const notificationToggle = target.closest("#notificationToggle");
    const markAll = target.closest("#markAllNotifications");
    const notificationItem = target.closest("[data-notification-id]");

    if (notificationToggle) {
      $("notificationPanel")?.classList.toggle("open");
      await loadNotifications();
      return;
    }

    if (markAll) {
      markAll.disabled = true;
      try {
        await api("/customer/notifications/read-all", {
          method: "PATCH",
          body: JSON.stringify({})
        });
        await loadNotifications();
      } catch (error) {
        alert(error.message || "Could not update notifications.");
      } finally {
        markAll.disabled = false;
      }
      return;
    }

    if (notificationItem) {
      const id = notificationItem.dataset.notificationId;
      const item = notifications.find(notification => notification._id === id);
      if (item && !item.readAt) await markNotificationRead(id);
      return;
    }

    if (!target.closest(".notification-wrap")) {
      $("notificationPanel")?.classList.remove("open");
    }

    if (pageButton) {
      event.preventDefault();
      showPage(pageButton.dataset.page);
      return;
    }

    if (goButton) {
      event.preventDefault();
      showPage(goButton.dataset.go);
      return;
    }

    if (cancelButton) {
      const id = cancelButton.dataset.id;
      if (!id || !confirm("Cancel this appointment request?")) return;

      cancelButton.disabled = true;

      try {
        await api(`/customer/bookings/${encodeURIComponent(id)}/cancel`, {
          method: "PATCH",
          body: JSON.stringify({})
        });
        await loadBookings();
        alert("Appointment cancelled.");
      } catch (error) {
        alert(error.message);
      } finally {
        cancelButton.disabled = false;
      }
    }
  });

  $("bookingForm").addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("bookingSubmit");
    const feedback = $("bookingFeedback");
    button.disabled = true;
    feedback.textContent = "Submitting your appointment...";

    const payload = {
      name: $("bookingName").value.trim(),
      phone: $("bookingPhone").value.trim(),
      service: $("bookingService").value,
      date: $("bookingDate").value,
      message: $("bookingMessage").value.trim()
    };

    try {
      await api("/bookings", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      feedback.textContent = "Appointment request submitted successfully.";
      $("bookingForm").reset();
      $("bookingName").value = currentUser?.name || "";
      $("bookingPhone").value = currentUser?.phone || "";

      await loadBookings();
      showPage("bookings");
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  $("profileForm").addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("profileSave");
    const feedback = $("profileFeedback");

    button.disabled = true;
    feedback.textContent = "Saving your details...";

    try {
      const data = await api("/customer/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: $("profileName").value.trim(),
          phone: $("profilePhone").value.trim()
        })
      });

      currentUser = data.user;
      await loadProfile();
      feedback.textContent = "Profile updated successfully.";
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  $("logoutBtn").addEventListener("click", () => {
    if (confirm("Are you sure you want to sign out?")) logout();
  });

  initialize();
})();
