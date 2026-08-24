from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class Coordinates(BaseModel):
    lat: float = Field(..., description="Latitude in decimal degrees", ge=-90.0, le=90.0)
    lng: float = Field(..., description="Longitude in decimal degrees", ge=-180.0, le=180.0)


class FacilityBase(BaseModel):
    id: str
    name: str
    type: str
    lat: float
    lng: float
    phone: Optional[str] = None
    unitsAvailable: Optional[int] = Field(default=None, alias="unitsAvailable")
    zone: Optional[str] = None
    leadUnit: Optional[str] = Field(default=None, alias="leadUnit")
    address: Optional[str] = None

    class Config:
        populate_by_name = True


class RankedFacility(FacilityBase):
    distance_km: float = Field(..., description="Road or geodesic distance in kilometers")
    eta_minutes: int = Field(..., description="Estimated travel time in minutes")
    provider: str = Field(default="osrm", description="Routing provider used for calculation")
    is_road_distance: bool = Field(default=True, description="True if real road distance, False if geometric estimate")


class NearestFacilitiesRequest(BaseModel):
    lat: float = Field(..., description="Incident ground zero latitude", ge=-90.0, le=90.0)
    lng: float = Field(..., description="Incident ground zero longitude", ge=-180.0, le=180.0)
    facility_types: Optional[List[str]] = Field(
        default=None,
        description="Optional list of facility types to search (e.g. ['Hospital', 'Police Station'])",
    )
    top_n: int = Field(default=3, ge=1, le=20, description="Number of nearest facilities per category to return")
    pool_size: int = Field(default=10, ge=3, le=50, description="Candidate pool size per category before re-ranking")


class NearestFacilitiesResponse(BaseModel):
    status: str = "success"
    incident: Coordinates
    total_found: int
    results: Dict[str, List[RankedFacility]]
    provider: str
    execution_time_ms: float


class RouteRequest(BaseModel):
    start: Coordinates
    end: Coordinates
    optimize_for: str = "driving"


class RouteResponse(BaseModel):
    status: str = "success"
    distance_km: float
    eta_minutes: int
    provider: str
    coordinates: List[List[float]] = Field(
        ...,
        description="List of [latitude, longitude] pairs representing the driving path geometry",
    )
    is_road_route: bool
    execution_time_ms: Optional[float] = None


class HealthResponse(BaseModel):
    status: str
    version: str
    active_provider: str
    google_configured: bool
    mapbox_configured: bool
    osrm_configured: bool
    total_facilities: int


class FacilityListResponse(BaseModel):
    status: str = "success"
    total: int
    facilities: List[FacilityBase]
