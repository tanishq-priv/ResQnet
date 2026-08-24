/**
 * ResQnet Backend API Client Service
 * Connects frontend components to the high-performance FastAPI async backend.
 * Provides resilient fallback handling to local client routing if backend is offline.
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "") + "/api/v1";
const DEFAULT_TIMEOUT_MS = 6000;

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(options.headers || {}),
      },
    });
    clearTimeout(id);
    return response;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

/**
 * Health check and routing engine telemetry
 */
export async function getHealthStatus() {
  try {
    const res = await fetchWithTimeout(`${API_BASE}/health`, { method: "GET" }, 3000);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Fetch facilities dataset with optional category filtering
 */
export async function getFacilities(type = null) {
  const query = type ? `?type=${encodeURIComponent(type)}` : "";
  const res = await fetchWithTimeout(`${API_BASE}/facilities${query}`, { method: "GET" });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return await res.json();
}

/**
 * Calculate nearest facilities by road distance and sirens ETA via FastAPI
 * @param {{lat: number, lng: number}} incidentPoint
 * @param {Array<string>} facilityTypes
 * @param {number} topN
 * @param {number} poolSize
 */
export async function getNearestFacilities(incidentPoint, facilityTypes = null, topN = 3, poolSize = 10) {
  const payload = {
    lat: incidentPoint.lat,
    lng: incidentPoint.lng,
    facility_types: facilityTypes,
    top_n: topN,
    pool_size: poolSize,
  };

  const res = await fetchWithTimeout(`${API_BASE}/nearest-facilities`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Nearest facilities API error: ${res.status}`);
  }

  const data = await res.json();
  return data;
}

/**
 * Calculate turn-by-turn road geometry, road distance (km), and sirens ETA (min) via FastAPI
 * @param {{lat: number, lng: number}} start
 * @param {{lat: number, lng: number}} end
 */
export async function getRoute(start, end) {
  const payload = {
    start: { lat: start.lat, lng: start.lng },
    end: { lat: end.lat, lng: end.lng },
  };

  const res = await fetchWithTimeout(`${API_BASE}/route`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Route API error: ${res.status}`);
  }

  const data = await res.json();
  return {
    coordinates: data.coordinates,
    distanceKm: data.distance_km,
    durationMinutes: data.eta_minutes,
    provider: data.provider,
    isRoadRoute: data.is_road_route,
  };
}
