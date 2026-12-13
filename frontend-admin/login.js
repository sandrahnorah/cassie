
const form = document.getElementById("adminLoginForm");
const message = document.getElementById("adminLoginMessage");

form.addEventListener("submit", async event => {
  event.preventDefault();
  const button = form.querySelector("button");
  button.disabled = true;
  message.textContent = "Verifying administrator account...";

  try {
    const response = await fetch(window.CASSIE_API_URL + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.email.value.trim(),
        password: form.password.value
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Login failed.");
    }

    if (data.user?.role !== "owner") {
      throw new Error("This account is not authorized for the Admin portal.");
    }

    localStorage.setItem("cassiesSpaToken", data.token);
    localStorage.setItem("cassiesSpaUser", JSON.stringify(data.user));

    location.replace("admin/");
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
