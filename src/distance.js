const EARTH_RADIUS_KM = 6371;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

// Manually pick the closest `n` entries from a group, one at a time.
// Each pass scans the whole remaining group and compares `distanceKm`
// directly instead of calling a built-in sort. Shared by the haversine
// pre-filter (getCandidatesByType) and the OSRM road-distance re-ranker
// (findNearestByTypeRoad) so both rank facilities the same way.
export function selectTopNByDistance(group, n) {
  const nearest = [];
  const usedIndex = new Set();
  const picks = Math.min(n, group.length);

  for (let pick = 0; pick < picks; pick++) {
    let closestIndex = -1;
    let closestDistance = Infinity;

    for (let i = 0; i < group.length; i++) {
      if (usedIndex.has(i)) continue;

      const candidateDistance = group[i].distanceKm;
      if (candidateDistance < closestDistance) {
        closestDistance = candidateDistance;
        closestIndex = i;
      }
    }

    if (closestIndex === -1) break;
    usedIndex.add(closestIndex);
    nearest.push(group[closestIndex]);
  }

  return nearest;
}

// Sum haversine distance between every consecutive [lat, lng] point along a
// route's GeoJSON coordinate list, instead of just a straight line between
// the two endpoints. This gives the real path-following distance for a route
// that OSRM (or the routing fallback) already returned as geometry.
export function calculateRouteDistanceFromGeometry(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return 0;

  let totalKm = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const [lat1, lng1] = coordinates[i - 1];
    const [lat2, lng2] = coordinates[i];
    totalKm += haversineDistanceKm(lat1, lng1, lat2, lng2);
  }

  return Math.round(totalKm * 10) / 10;
}

function groupByType(facilities, point) {
  const byType = {};

  for (const facility of facilities) {
    const distanceKm = haversineDistanceKm(point.lat, point.lng, facility.lat, facility.lng);
    const enriched = { ...facility, distanceKm: Math.round(distanceKm * 10) / 10 };

    if (!byType[facility.type]) byType[facility.type] = [];
    byType[facility.type].push(enriched);
  }

  return byType;
}

// Fast, network-free straight-line ranking. Used on its own as a last-resort
// fallback if OSRM is unreachable, and used internally by findNearestByTypeRoad
// to shortlist a small candidate pool per type before querying OSRM.
export function findNearestByType(facilities, point, topN = 3) {
  const byType = groupByType(facilities, point);

  for (const type in byType) {
    byType[type] = selectTopNByDistance(byType[type], topN);
  }

  return byType;
}

// Same idea as findNearestByType, but returns a wider pool (poolSize) per
// type instead of the final topN, so the caller can re-rank that pool by
// real road distance without having to query every single facility.
export function getCandidatesByType(facilities, point, poolSize = 10) {
  const byType = groupByType(facilities, point);

  for (const type in byType) {
    byType[type] = selectTopNByDistance(byType[type], poolSize);
  }

  return byType;
}
