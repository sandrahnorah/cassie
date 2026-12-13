/*
 * Cassie's Spa
 * Replace the placeholder WhatsApp number before publishing.
 */
const WHATSAPP_NUMBER = ""; // Example: 2547XXXXXXXX

const whatsappUrl = (message) => {
  if (!WHATSAPP_NUMBER) {
    alert("Cassie's Spa WhatsApp number has not been configured yet.");
    return null;
  }
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
};

function openWhatsApp(message) {
  const url = whatsappUrl(message);
  if (url) window.open(url, "_blank", "noopener,noreferrer");
}

// Mobile navigation
const menuToggle = document.getElementById("menuToggle");
const navigation = document.getElementById("navigation");

menuToggle?.addEventListener("click", () => {
  navigation.classList.toggle("open");
});

navigation?.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => navigation.classList.remove("open"));
});

// Product category filtering
document.querySelectorAll(".filter-btn").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn").forEach(item => item.classList.remove("active"));
    button.classList.add("active");

    const category = button.dataset.category;
    document.querySelectorAll(".product-card").forEach(card => {
      card.hidden = category !== "all" && card.dataset.category !== category;
    });
  });
});

// Product enquiries
document.querySelectorAll(".product-action").forEach(button => {
  button.addEventListener("click", () => {
    openWhatsApp(`Hello Cassie's Spa. I would like to enquire about: ${button.dataset.product}. Please share the available options and prices.`);
  });
});

// Booking form: save to MongoDB, then offer WhatsApp.
const bookingForm = document.getElementById("bookingForm");
const appointmentDate = document.getElementById("appointmentDate");
const BOOKING_API = window.CASSIE_API_URL;

if (appointmentDate) {
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString().split("T")[0];
  appointmentDate.min = localToday;
}

bookingForm?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!bookingForm.reportValidity()) return;

  const form = new FormData(bookingForm);
  const submitButton = bookingForm.querySelector('[type="submit"]');
  let feedback = document.getElementById("bookingFeedback");

  if (!feedback) {
    feedback = document.createElement("p");
    feedback.id = "bookingFeedback";
    feedback.className = "form-note";
    submitButton.insertAdjacentElement("afterend", feedback);
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting request...";
  feedback.textContent = "";

  try {
    const token = localStorage.getItem("cassiesSpaToken");

    const response = await fetch(`${BOOKING_API}/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        name: form.get("name"),
        phone: form.get("phone"),
        service: form.get("service"),
        date: form.get("date"),
        message: form.get("message")
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Booking submission failed.");
    }

    const booking = data.booking;

    feedback.textContent =
      `Your request was saved successfully. Reference: ${booking.id}. Status: Pending confirmation.`;

    const whatsappMessage = [
      "Hello Cassie's Spa. I have submitted an appointment request.",
      "",
      `Booking reference: ${booking.id}`,
      `Name: ${form.get("name")}`,
      `Phone: ${form.get("phone")}`,
      `Service: ${form.get("service")}`,
      `Preferred date: ${form.get("date")}`,
      `Additional details: ${form.get("message") || "None"}`,
      "",
      "Please confirm availability."
    ].join("\\n");

    bookingForm.reset();
    openWhatsApp(whatsappMessage);
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Send Booking Request";
  }
});

// General contact and floating WhatsApp links
const generalMessage = "Hello Cassie's Spa. I would like to make an enquiry.";

["contactWhatsapp", "floatingWhatsapp"].forEach(id => {
  document.getElementById(id)?.addEventListener("click", event => {
    event.preventDefault();
    openWhatsApp(generalMessage);
  });
});

document.getElementById("year").textContent = new Date().getFullYear();
