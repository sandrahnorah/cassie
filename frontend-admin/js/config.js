(() => {
  const hostname = location.hostname;
  const local = ["localhost", "127.0.0.1"].includes(hostname);

  const API_ORIGIN = local
    ? "http://localhost:5000"
    : "https://cassandra-nr6p.onrender.com";

  window.CASSIE_API_URL = API_ORIGIN + "/api";
})();
