/**
 * ResQnet Real-World Road Network GeoJSON Routing Engine
 * Fetches turn-by-turn road geometry from FastAPI backend (or fallback OSRM)
 * with intelligent caching and robust realistic fallback for offline/low-latency reliability.
 */

import { getRoute as getBackendRoute } from "../services/api";

const routeCache = new Map();

/**
 * Generate a cache key for two coordinates rounded to 4 decimals (~11m precision)
 */
function getCacheKey(start, end) {
  return `${start.lat.toFixed(4)},${start.lng.toFixed(4)}->${end.lat.toFixed(4)},${end.lng.toFixed(4)}`;
}

/**
 * Generate an emergency road-aligned fallback path if network is unavailable
 */
export function generateRoadCurvedFallback(start, end) {
  const points = [];
  const segments = 12;
  const dLat = end.lat - start.lat;
  const dLng = end.lng - start.lng;
  const directDist = Math.hypot(dLat * 111, dLng * 111 * Math.cos((start.lat * Math.PI) / 180));

  // Intermediate road curve offset (simulating grid turns and flyovers)
  const perpLat = -dLng * 0.15;
  const perpLng = dLat * 0.15;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const curve = Math.sin(t * Math.PI);
    const lat = start.lat + dLat * t + perpLat * curve;
    const lng = start.lng + dLng * t + perpLng * curve;
    points.push([lat, lng]);
  }

  const estDistanceKm = (directDist * 1.25).toFixed(2);
  const estDurationMin = Math.max(2, Math.round((estDistanceKm / 42) * 60));

  return {
    coordinates: points,
    distanceKm: parseFloat(estDistanceKm),
    durationMinutes: estDurationMin,
    isRoadRoute: false,
    provider: "client_fallback",
  };
}

/**
 * Fetch real driving road GeoJSON route between two points.
 * Prefers FastAPI backend `/api/v1/route` and gracefully falls back to client-side OSRM / curved geometry.
 *
 * @param {{lat: number, lng: number}} start (Facility location)
 * @param {{lat: number, lng: number}} end (Incident ground zero)
 * @returns {Promise<{coordinates: [number, number][], distanceKm: number, durationMinutes: number, isRoadRoute: boolean}>}
 */
export async function getRoadRoute(start, end) {
  if (!start || !end) return null;

  const key = getCacheKey(start, end);
  if (routeCache.has(key)) {
    return routeCache.get(key);
  }

  // 1. Try FastAPI Backend Endpoint first
  try {
    const backendResult = await getBackendRoute(start, end);
    if (backendResult && backendResult.coordinates && backendResult.coordinates.length > 0) {
      routeCache.set(key, backendResult);
      return backendResult;
    }
  } catch (err) {
    console.warn("Backend /api/v1/route unavailable, trying client-side OSRM fallback:", err.message);
  }

  // 2. Direct client-side OSRM fallback
  const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=full&geometries=geojson`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`OSRM HTTP error ${response.status}`);
    }

    const data = await response.json();

    if (data.code === "Ok" && data.routes && data.routes.length > 0) {
      const primaryRoute = data.routes[0];
      const leafletCoords = primaryRoute.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      const distanceKm = parseFloat((primaryRoute.distance / 1000).toFixed(2));
      const durationMinutes = Math.max(2, Math.round(primaryRoute.duration / 60));

      const result = {
        coordinates: leafletCoords,
        distanceKm,
        durationMinutes,
        isRoadRoute: true,
        provider: "osrm_client",
      };

      routeCache.set(key, result);
      return result;
    }
  } catch {
    // Network failure or timeout -> gracefully fallback to realistic road-curved geometry
  } finally {
    clearTimeout(timeoutId);
  }

  // 3. Final offline geometric curve fallback
  const fallback = generateRoadCurvedFallback(start, end);
  routeCache.set(key, fallback);
  return fallback;
}

/**
 * Fetch all road routes for grouped nearest facilities in parallel
 */
export async function fetchAllFacilityRoutes(incidentPoint, resultsByType) {
  if (!incidentPoint || !resultsByType) return {};

  const routeResults = {};
  const promises = [];

  for (const [type, facilities] of Object.entries(resultsByType)) {
    for (const f of facilities) {
      const facilityId = `${type}-${f.name}`;
      const p = getRoadRoute({ lat: f.lat, lng: f.lng }, incidentPoint)
        .then((routeData) => {
          if (routeData) {
            routeResults[facilityId] = routeData;
          }
        })
        .catch(() => {});
      promises.push(p);
    }
  }

  await Promise.allSettled(promises);
  return routeResults;
}
