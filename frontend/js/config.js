(() => {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);

  const API_ORIGIN = local
    ? "http://localhost:5000"
    : location.origin;

  window.CASSIE_API_URL = API_ORIGIN + "/api";
})();
