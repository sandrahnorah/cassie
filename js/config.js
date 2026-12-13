/*
 * Cassie's Spa shared API configuration.
 * Local development: backend on port 5000.
 * Production: API served from the frontend domain under /api.
 */
(() => {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);

  window.CASSIE_API_URL = local
    ? "http://localhost:5000/api"
    : `${location.origin}/api`;
})();
