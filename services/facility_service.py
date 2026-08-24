import json
import math
import os
from typing import Dict, List, Optional
from config import get_settings
from models import Coordinates, FacilityBase

EARTH_RADIUS_KM = 6371.0


def haversine_distance(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate the great-circle distance between two points in kilometers."""
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(EARTH_RADIUS_KM * c, 2)


class FacilityService:
    def __init__(self):
        self._facilities: List[dict] = []
        self._loaded: bool = False
        self.load_facilities()

    def load_facilities(self) -> None:
        settings = get_settings()
        file_path = settings.FACILITIES_PATH
        if not os.path.exists(file_path):
            # Fallback path if run from a subfolder
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            file_path = os.path.join(base_dir, "src", "facilities.json")

        if os.path.exists(file_path):
            with open(file_path, "r", encoding="utf-8") as f:
                self._facilities = json.load(f)
            self._loaded = True
        else:
            self._facilities = []
            self._loaded = False

    def get_total_count(self) -> int:
        return len(self._facilities)

    def get_all_facilities(self, facility_type: Optional[str] = None) -> List[dict]:
        if not facility_type:
            return self._facilities
        return [f for f in self._facilities if f.get("type", "").lower() == facility_type.lower()]

    def get_candidates_by_type(
        self,
        incident: Coordinates,
        facility_types: Optional[List[str]] = None,
        pool_size: int = 10,
    ) -> Dict[str, List[dict]]:
        """
        Group facilities by type and return top candidates per type
        shortlisted by straight-line Haversine distance.
        """
        grouped: Dict[str, List[dict]] = {}

        target_types = set([t.lower() for t in facility_types]) if facility_types else None

        for fac in self._facilities:
            f_type = fac.get("type", "Other")
            if target_types and f_type.lower() not in target_types:
                continue

            h_dist = haversine_distance(incident.lat, incident.lng, fac["lat"], fac["lng"])
            enriched = {**fac, "distance_km": h_dist}

            if f_type not in grouped:
                grouped[f_type] = []
            grouped[f_type].append(enriched)

        # Sort each group and select top pool_size candidates
        candidates_by_type: Dict[str, List[dict]] = {}
        for f_type, group in grouped.items():
            sorted_group = sorted(group, key=lambda x: x["distance_km"])
            candidates_by_type[f_type] = sorted_group[:pool_size]

        return candidates_by_type


facility_service = FacilityService()
