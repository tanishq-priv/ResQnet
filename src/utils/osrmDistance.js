/**
 * ResQnet Road-Distance Ranking
 * Ranks facilities by REAL road distance/duration from FastAPI backend (or fallback OSRM)
 * instead of straight-line (haversine) distance, so "nearest 3" actually means
 * "nearest 3 by road", not "nearest 3 as the crow flies".
 *
 * Tiered execution strategy:
 *   1. FastAPI Backend API (`/api/v1/nearest-facilities`) — primary non-blocking async endpoint.
 *   2. Client-side OSRM Table API — direct browser fallback if backend server is offline.
 *   3. Client-side OSRM Route API (GeoJSON) — geometry-based path distance calculation.
 *   4. Mathematical Geodesic Fallback — urban road factor (1.25x) calculation.
 */

import { getCandidatesByType, selectTopNByDistance, calculateRouteDistanceFromGeometry } from "../distance";
import { getRoadRoute } from "./routing";
import { getNearestFacilities } from "../services/api";

const OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving";
const TABLE_TIMEOUT_MS = 4000;
const DEFAULT_POOL_SIZE = 10; // candidates considered per type before re-ranking by road distance
const DEFAULT_TOP_N = 3;

/**
 * Query OSRM's Table API once for a single "incident -> group of candidates"
 * matrix and return the candidates enriched with real road distance/duration.
 * Falls back to returning the candidates unchanged (still carrying their
 * haversine distanceKm) if the request fails for any reason.
 */
async function fetchRoadDistancesForGroup(point, candidates) {
  if (!candidates || candidates.length === 0) return [];

  const coords = [`${point.lng},${point.lat}`, ...candidates.map((c) => `${c.lng},${c.lat}`)];
  const destinationIndices = candidates.map((_, i) => i + 1).join(";");

  const url = `${OSRM_TABLE_URL}/${coords.join(";")}?sources=0&destinations=${destinationIndices}&annotations=distance,duration`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TABLE_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`OSRM table HTTP error ${response.status}`);
    }

    const data = await response.json();

    if (data.code !== "Ok" || !Array.isArray(data.distances) || !data.distances[0]) {
      throw new Error("OSRM table returned no usable distances");
    }

    const distancesMeters = data.distances[0];
    const durationsSeconds = Array.isArray(data.durations) ? data.durations[0] : null;

    return candidates.map((candidate, i) => {
      const meters = distancesMeters[i];

      if (meters == null) return candidate;

      return {
        ...candidate,
        distanceKm: Math.round((meters / 1000) * 10) / 10,
        distance_km: Math.round((meters / 1000) * 10) / 10,
        durationMinutes: durationsSeconds ? Math.max(1, Math.round(durationsSeconds[i] / 60)) : candidate.durationMinutes,
        eta_minutes: durationsSeconds ? Math.max(1, Math.round(durationsSeconds[i] / 60)) : candidate.durationMinutes,
        isRoadDistance: true,
      };
    });
  } catch {
    clearTimeout(timeoutId);
    return fetchGeometryDistancesForGroup(point, candidates);
  }
}

/**
 * Tier 3 fallback: fetch each candidate's real turn-by-turn route (GeoJSON)
 * from OSRM's Route API and compute distance by summing the haversine
 * distance between every consecutive [lat, lng] point along that route.
 */
async function fetchGeometryDistanceForCandidate(point, candidate) {
  const route = await getRoadRoute({ lat: candidate.lat, lng: candidate.lng }, point);
  if (!route) return candidate;

  const geometryDistanceKm = calculateRouteDistanceFromGeometry(route.coordinates);
  const finalDistance = geometryDistanceKm > 0 ? geometryDistanceKm : route.distanceKm;

  return {
    ...candidate,
    distanceKm: finalDistance,
    distance_km: finalDistance,
    durationMinutes: route.durationMinutes,
    eta_minutes: route.durationMinutes,
    isRoadRoute: route.isRoadRoute,
  };
}

function fetchGeometryDistancesForGroup(point, candidates) {
  return Promise.all(candidates.map((candidate) => fetchGeometryDistanceForCandidate(point, candidate)));
}

/**
 * Fallback client-side road distance ranking if FastAPI backend is offline.
 */
async function findNearestByTypeRoadClientFallback(facilities, point, topN, poolSize) {
  const candidatesByType = getCandidatesByType(facilities, point, Math.max(poolSize, topN));
  const types = Object.keys(candidatesByType);
  const results = {};

  await Promise.all(
    types.map(async (type) => {
      const candidates = candidatesByType[type];
      const withRoadDistance = await fetchRoadDistancesForGroup(point, candidates);
      results[type] = selectTopNByDistance(withRoadDistance, topN);
    })
  );

  return results;
}

/**
 * Find the nearest `topN` facilities per type, ranked by real road distance and sirens ETA.
 * Prefers the FastAPI backend and falls back to client-side calculation if unavailable.
 *
 * @param {Array} facilities - full facilities list (from facilities.json)
 * @param {{lat:number,lng:number}} point - incident location
 * @param {number} topN - how many nearest facilities to keep per type
 * @param {number} poolSize - how many haversine-nearest candidates per type get re-ranked
 * @returns {Promise<Object>} same shape as findNearestByType: { [type]: [...] }
 */
export async function findNearestByTypeRoad(facilities, point, topN = DEFAULT_TOP_N, poolSize = DEFAULT_POOL_SIZE) {
  if (!point) return {};

  try {
    const backendData = await getNearestFacilities(point, null, topN, poolSize);
    if (backendData && backendData.results) {
      // Normalize property names for backwards compatibility with all UI components
      const normalized = {};
      for (const [type, facs] of Object.entries(backendData.results)) {
        normalized[type] = facs.map((f) => ({
          ...f,
          distanceKm: f.distance_km ?? f.distanceKm,
          distance_km: f.distance_km ?? f.distanceKm,
          durationMinutes: f.eta_minutes ?? f.durationMinutes,
          eta_minutes: f.eta_minutes ?? f.durationMinutes,
          isRoadDistance: f.is_road_distance ?? f.isRoadDistance ?? true,
        }));
      }
      return normalized;
    }
  } catch (err) {
    console.warn("Backend /api/v1/nearest-facilities unavailable, engaging client fallback:", err.message);
  }

  // Graceful client fallback
  return findNearestByTypeRoadClientFallback(facilities, point, topN, poolSize);
}
