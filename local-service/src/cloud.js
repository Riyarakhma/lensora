// =====================================================
// CLIENT KE CLOUD-SERVICE
// Dipakai local-service untuk memanggil cloud-service
// lewat HTTP REST (server ke server, bukan dari browser).
// =====================================================

const CLOUD_API_URL = (process.env.CLOUD_API_URL || "http://localhost:4000")
  .replace(/\/+$/, "");

const TIMEOUT_MS = 8000;

class CloudError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = "CloudError";
    this.status = status;     // status HTTP dari cloud-service (0 = tidak terjangkau)
    this.details = details || {};
  }
}

async function request(method, path, body) {
  let response;

  try {
    response = await fetch(CLOUD_API_URL + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (error) {
    throw new CloudError(
      "Cloud-service tidak dapat dihubungi.",
      0
    );
  }

  let data = null;

  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    throw new CloudError(
      (data && data.message) || "Cloud-service menolak permintaan.",
      response.status,
      data || {}
    );
  }

  return data;
}

module.exports = {
  CLOUD_API_URL,
  CloudError,

  // GET  /api/cameras
  listCameras: () => request("GET", "/api/cameras"),

  // GET  /api/cameras/:id
  getCamera: (id) => request("GET", `/api/cameras/${id}`),

  // POST /api/cameras/:id/reserve  -> stok berkurang
  reserveStock: (id, quantity) =>
    request("POST", `/api/cameras/${id}/reserve`, { quantity }),

  // POST /api/cameras/:id/release  -> stok kembali
  releaseStock: (id, quantity) =>
    request("POST", `/api/cameras/${id}/release`, { quantity }),

  // GET  /health
  health: () => request("GET", "/health")
};
