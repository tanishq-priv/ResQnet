import asyncio
import logging
import math
from typing import Dict, List, Optional, Tuple
import httpx

from config import get_settings
from models import Coordinates, RankedFacility, RouteResponse
from services.facility_service import haversine_distance

logger = logging.getLogger("resqnet.routing")


def decode_google_polyline(polyline_str: str) -> List[List[float]]:
    """Decodes a Google encoded polyline string into a list of [lat, lng] coordinates."""
    coordinates = []
    index = 0
    lat = 0
    lng = 0
    length = len(polyline_str)

    while index < length:
        # Latitude
        shift = 0
        result = 0
        while True:
            byte = ord(polyline_str[index]) - 63
            index += 1
            result |= (byte & 0x1F) << shift
            shift += 5
            if byte < 0x20:
                break
        dlat = ~(result >> 1) if (result & 1) else (result >> 1)
        lat += dlat

        # Longitude
        shift = 0
        result = 0
        while True:
            byte = ord(polyline_str[index]) - 63
            index += 1
            result |= (byte & 0x1F) << shift
            shift += 5
            if byte < 0x20:
                break
        dlng = ~(result >> 1) if (result & 1) else (result >> 1)
        lng += dlng

        coordinates.append([round(lat * 1e-5, 6), round(lng * 1e-5, 6)])

    return coordinates


def generate_curved_geometry(start: Coordinates, end: Coordinates, segments: int = 12) -> List[List[float]]:
    """Generates realistic synthetic road-curved polyline coordinates for offline fallback."""
    points: List[List[float]] = []
    d_lat = end.lat - start.lat
    d_lng = end.lng - start.lng

    perp_lat = -d_lng * 0.15
    perp_lng = d_lat * 0.15

    for i in range(segments + 1):
        t = i / float(segments)
        curve = math.sin(t * math.pi)
        lat = start.lat + d_lat * t + perp_lat * curve
        lng = start.lng + d_lng * t + perp_lng * curve
        points.append([round(lat, 6), round(lng, 6)])

    return points


class RoutingProvider:
    async def get_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> List[RankedFacility]:
        raise NotImplementedError

    async def get_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        raise NotImplementedError


class OSRMRoutingProvider(RoutingProvider):
    def __init__(self, base_url: Optional[str] = None):
        settings = get_settings()
        self.base_url = (base_url or settings.OSRM_BASE_URL).rstrip("/")
        self.name = "osrm"

    async def get_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> List[RankedFacility]:
        if not candidates:
            return []

        coords_str = f"{incident.lng},{incident.lat};" + ";".join(
            f"{c['lng']},{c['lat']}" for c in candidates
        )
        dest_indices = ";".join(str(i + 1) for i in range(len(candidates)))
        url = f"{self.base_url}/table/v1/driving/{coords_str}?sources=0&destinations={dest_indices}&annotations=distance,duration"

        response = await client.get(url)
        response.raise_for_status()
        data = response.json()

        if data.get("code") != "Ok" or "distances" not in data or not data["distances"]:
            raise ValueError(f"Invalid OSRM Table response: {data.get('code')}")

        distances_m = data["distances"][0]
        durations_s = data.get("durations", [[]])[0] if "durations" in data else None

        results: List[RankedFacility] = []
        for i, cand in enumerate(candidates):
            meters = distances_m[i] if i < len(distances_m) else None
            seconds = durations_s[i] if durations_s and i < len(durations_s) else None

            if meters is not None and meters >= 0:
                dist_km = round(meters / 1000.0, 2)
                eta_min = max(2, round(seconds / 60.0)) if seconds else max(2, round((dist_km / 45.0) * 60))
                is_road = True
            else:
                dist_km = cand.get("distance_km", haversine_distance(incident.lat, incident.lng, cand["lat"], cand["lng"]))
                eta_min = max(2, round((dist_km / 45.0) * 60))
                is_road = False

            results.append(
                RankedFacility(
                    id=cand.get("id", ""),
                    name=cand.get("name", "Unnamed"),
                    type=cand.get("type", ""),
                    lat=cand["lat"],
                    lng=cand["lng"],
                    phone=cand.get("phone"),
                    unitsAvailable=cand.get("unitsAvailable"),
                    zone=cand.get("zone"),
                    leadUnit=cand.get("leadUnit"),
                    address=cand.get("address"),
                    distance_km=dist_km,
                    eta_minutes=eta_min,
                    provider="osrm",
                    is_road_distance=is_road,
                )
            )

        return results

    async def get_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        url = f"{self.base_url}/route/v1/driving/{start.lng},{start.lat};{end.lng},{end.lat}?overview=full&geometries=geojson"
        response = await client.get(url)
        response.raise_for_status()
        data = response.json()

        if data.get("code") != "Ok" or not data.get("routes"):
            raise ValueError(f"OSRM Route returned no routes: {data.get('code')}")

        route = data["routes"][0]
        distance_km = round(route["distance"] / 1000.0, 2)
        duration_minutes = max(2, round(route["duration"] / 60.0))
        geojson_coords = route["geometry"]["coordinates"]
        # Convert [lng, lat] to [lat, lng]
        coordinates = [[coord[1], coord[0]] for coord in geojson_coords]

        return RouteResponse(
            status="success",
            distance_km=distance_km,
            eta_minutes=duration_minutes,
            provider="osrm",
            coordinates=coordinates,
            is_road_route=True,
        )


class GoogleMapsRoutingProvider(RoutingProvider):
    def __init__(self, api_key: str):
        self.api_key = api_key
        self.name = "google"

    async def get_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> List[RankedFacility]:
        if not candidates:
            return []

        # Use Google Distance Matrix API for 1:N batch evaluation
        destinations_str = "|".join(f"{c['lat']},{c['lng']}" for c in candidates)
        url = "https://maps.googleapis.com/maps/api/distancematrix/json"
        params = {
            "origins": f"{incident.lat},{incident.lng}",
            "destinations": destinations_str,
            "mode": "driving",
            "key": self.api_key,
        }

        response = await client.get(url, params=params)
        response.raise_for_status()
        data = response.json()

        if data.get("status") != "OK" or not data.get("rows") or not data["rows"][0].get("elements"):
            raise ValueError(f"Google Distance Matrix error: {data.get('status')} - {data.get('error_message')}")

        elements = data["rows"][0]["elements"]
        results: List[RankedFacility] = []

        for i, cand in enumerate(candidates):
            elem = elements[i] if i < len(elements) else None
            if elem and elem.get("status") == "OK":
                meters = elem["distance"]["value"]
                seconds = (
                    elem.get("duration_in_traffic", {}).get("value")
                    or elem.get("duration", {}).get("value", 0)
                )
                dist_km = round(meters / 1000.0, 2)
                eta_min = max(2, round(seconds / 60.0))
                is_road = True
            else:
                dist_km = cand.get("distance_km", haversine_distance(incident.lat, incident.lng, cand["lat"], cand["lng"]))
                eta_min = max(2, round((dist_km / 45.0) * 60))
                is_road = False

            results.append(
                RankedFacility(
                    id=cand.get("id", ""),
                    name=cand.get("name", "Unnamed"),
                    type=cand.get("type", ""),
                    lat=cand["lat"],
                    lng=cand["lng"],
                    phone=cand.get("phone"),
                    unitsAvailable=cand.get("unitsAvailable"),
                    zone=cand.get("zone"),
                    leadUnit=cand.get("leadUnit"),
                    address=cand.get("address"),
                    distance_km=dist_km,
                    eta_minutes=eta_min,
                    provider="google",
                    is_road_distance=is_road,
                )
            )

        return results

    async def get_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        url = "https://routes.googleapis.com/directions/v2:computeRoutes"
        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self.api_key,
            "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
        }
        payload = {
            "origin": {"location": {"latLng": {"latitude": start.lat, "longitude": start.lng}}},
            "destination": {"location": {"latLng": {"latitude": end.lat, "longitude": end.lng}}},
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE",
        }

        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()

        if not data.get("routes"):
            raise ValueError("Google computeRoutes returned no routes")

        route = data["routes"][0]
        distance_km = round(route.get("distanceMeters", 0) / 1000.0, 2)
        duration_str = route.get("duration", "0s").replace("s", "")
        duration_sec = float(duration_str) if duration_str else 0.0
        duration_minutes = max(2, round(duration_sec / 60.0))

        encoded_polyline = route.get("polyline", {}).get("encodedPolyline", "")
        coordinates = decode_google_polyline(encoded_polyline) if encoded_polyline else generate_curved_geometry(start, end)

        return RouteResponse(
            status="success",
            distance_km=distance_km,
            eta_minutes=duration_minutes,
            provider="google",
            coordinates=coordinates,
            is_road_route=True,
        )


class MapboxRoutingProvider(RoutingProvider):
    def __init__(self, access_token: str):
        self.access_token = access_token
        self.name = "mapbox"

    async def get_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> List[RankedFacility]:
        if not candidates:
            return []

        coords_str = f"{incident.lng},{incident.lat};" + ";".join(
            f"{c['lng']},{c['lat']}" for c in candidates
        )
        dest_indices = ";".join(str(i + 1) for i in range(len(candidates)))
        url = f"https://api.mapbox.com/directions-matrix/v1/mapbox/driving/{coords_str}"
        params = {
            "sources": "0",
            "destinations": dest_indices,
            "annotations": "distance,duration",
            "access_token": self.access_token,
        }

        response = await client.get(url, params=params)
        response.raise_for_status()
        data = response.json()

        if data.get("code") != "Ok" or "distances" not in data or not data["distances"]:
            raise ValueError(f"Mapbox Matrix error: {data.get('code')}")

        distances_m = data["distances"][0]
        durations_s = data.get("durations", [[]])[0] if "durations" in data else None

        results: List[RankedFacility] = []
        for i, cand in enumerate(candidates):
            meters = distances_m[i] if i < len(distances_m) else None
            seconds = durations_s[i] if durations_s and i < len(durations_s) else None

            if meters is not None and meters >= 0:
                dist_km = round(meters / 1000.0, 2)
                eta_min = max(2, round(seconds / 60.0)) if seconds else max(2, round((dist_km / 45.0) * 60))
                is_road = True
            else:
                dist_km = cand.get("distance_km", haversine_distance(incident.lat, incident.lng, cand["lat"], cand["lng"]))
                eta_min = max(2, round((dist_km / 45.0) * 60))
                is_road = False

            results.append(
                RankedFacility(
                    id=cand.get("id", ""),
                    name=cand.get("name", "Unnamed"),
                    type=cand.get("type", ""),
                    lat=cand["lat"],
                    lng=cand["lng"],
                    phone=cand.get("phone"),
                    unitsAvailable=cand.get("unitsAvailable"),
                    zone=cand.get("zone"),
                    leadUnit=cand.get("leadUnit"),
                    address=cand.get("address"),
                    distance_km=dist_km,
                    eta_minutes=eta_min,
                    provider="mapbox",
                    is_road_distance=is_road,
                )
            )

        return results

    async def get_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        url = f"https://api.mapbox.com/directions/v5/mapbox/driving/{start.lng},{start.lat};{end.lng},{end.lat}"
        params = {
            "geometries": "geojson",
            "overview": "full",
            "access_token": self.access_token,
        }

        response = await client.get(url, params=params)
        response.raise_for_status()
        data = response.json()

        if data.get("code") != "Ok" or not data.get("routes"):
            raise ValueError(f"Mapbox Directions returned no routes: {data.get('code')}")

        route = data["routes"][0]
        distance_km = round(route["distance"] / 1000.0, 2)
        duration_minutes = max(2, round(route["duration"] / 60.0))
        geojson_coords = route["geometry"]["coordinates"]
        coordinates = [[coord[1], coord[0]] for coord in geojson_coords]

        return RouteResponse(
            status="success",
            distance_km=distance_km,
            eta_minutes=duration_minutes,
            provider="mapbox",
            coordinates=coordinates,
            is_road_route=True,
        )


class FallbackRoutingProvider(RoutingProvider):
    """Mathematical offline fallback: Haversine distance * 1.25 road factor and synthetic road curvature."""
    def __init__(self):
        self.name = "fallback_geodesic"

    async def get_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> List[RankedFacility]:
        settings = get_settings()
        results: List[RankedFacility] = []

        for cand in candidates:
            h_dist = haversine_distance(incident.lat, incident.lng, cand["lat"], cand["lng"])
            road_dist = round(h_dist * settings.URBAN_ROAD_FACTOR, 2)
            eta_min = max(2, round((road_dist / settings.DELHI_SPEED_KMH) * 60))

            results.append(
                RankedFacility(
                    id=cand.get("id", ""),
                    name=cand.get("name", "Unnamed"),
                    type=cand.get("type", ""),
                    lat=cand["lat"],
                    lng=cand["lng"],
                    phone=cand.get("phone"),
                    unitsAvailable=cand.get("unitsAvailable"),
                    zone=cand.get("zone"),
                    leadUnit=cand.get("leadUnit"),
                    address=cand.get("address"),
                    distance_km=road_dist,
                    eta_minutes=eta_min,
                    provider="fallback_geodesic",
                    is_road_distance=False,
                )
            )

        return results

    async def get_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        settings = get_settings()
        h_dist = haversine_distance(start.lat, start.lng, end.lat, end.lng)
        road_dist = round(h_dist * settings.URBAN_ROAD_FACTOR, 2)
        eta_min = max(2, round((road_dist / settings.DELHI_SPEED_KMH) * 60))
        coords = generate_curved_geometry(start, end)

        return RouteResponse(
            status="success",
            distance_km=road_dist,
            eta_minutes=eta_min,
            provider="fallback_geodesic",
            coordinates=coords,
            is_road_route=False,
        )


class RoutingService:
    def __init__(self):
        self.osrm_provider = OSRMRoutingProvider()
        self.fallback_provider = FallbackRoutingProvider()

    def get_configured_providers(self) -> List[Tuple[str, RoutingProvider]]:
        settings = get_settings()
        providers: List[Tuple[str, RoutingProvider]] = []

        preferred = (settings.ROUTING_PROVIDER or "osrm").lower()

        if preferred == "google" and settings.GOOGLE_MAPS_API_KEY:
            providers.append(("google", GoogleMapsRoutingProvider(settings.GOOGLE_MAPS_API_KEY)))
        elif preferred == "mapbox" and settings.MAPBOX_ACCESS_TOKEN:
            providers.append(("mapbox", MapboxRoutingProvider(settings.MAPBOX_ACCESS_TOKEN)))

        # Add OSRM as primary (if selected) or fallback
        providers.append(("osrm", self.osrm_provider))
        # Add local mathematical geodesic as final fail-safe
        providers.append(("fallback_geodesic", self.fallback_provider))

        return providers

    async def calculate_group_distances(
        self,
        incident: Coordinates,
        candidates: List[dict],
        client: httpx.AsyncClient,
    ) -> Tuple[List[RankedFacility], str]:
        providers = self.get_configured_providers()

        for provider_name, provider in providers:
            try:
                results = await provider.get_group_distances(incident, candidates, client)
                return results, provider_name
            except Exception as exc:
                logger.warning(
                    f"Routing provider '{provider_name}' failed for group distance matrix: {exc}. Trying next fallback..."
                )

        # Fallback provider will always succeed
        results = await self.fallback_provider.get_group_distances(incident, candidates, client)
        return results, "fallback_geodesic"

    async def calculate_route(
        self,
        start: Coordinates,
        end: Coordinates,
        client: httpx.AsyncClient,
    ) -> RouteResponse:
        providers = self.get_configured_providers()

        for provider_name, provider in providers:
            try:
                result = await provider.get_route(start, end, client)
                return result
            except Exception as exc:
                logger.warning(
                    f"Routing provider '{provider_name}' failed for route calculation: {exc}. Trying next fallback..."
                )

        return await self.fallback_provider.get_route(start, end, client)


routing_service = RoutingService()
