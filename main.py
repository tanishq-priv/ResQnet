import asyncio
from contextlib import asynccontextmanager
import logging
import os
import time
from typing import Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
import httpx

from config import get_settings
from models import (
    Coordinates,
    FacilityBase,
    FacilityListResponse,
    HealthResponse,
    NearestFacilitiesRequest,
    NearestFacilitiesResponse,
    RankedFacility,
    RouteRequest,
    RouteResponse,
)
from services.facility_service import facility_service
from services.routing_service import routing_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("resqnet.main")

_global_client: Optional[httpx.AsyncClient] = None


def get_http_client(request: Request) -> httpx.AsyncClient:
    """Dependency provider for shared non-blocking httpx.AsyncClient."""
    if hasattr(request.app.state, "http_client") and request.app.state.http_client is not None:
        return request.app.state.http_client

    global _global_client
    if _global_client is None or _global_client.is_closed:
        settings = get_settings()
        timeout = httpx.Timeout(settings.HTTP_TIMEOUT_SECONDS, connect=3.0)
        limits = httpx.Limits(max_keepalive_connections=25, max_connections=60)
        _global_client = httpx.AsyncClient(timeout=timeout, limits=limits, follow_redirects=True)
    return _global_client


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logger.info("Initializing ResQnet API server...")

    timeout = httpx.Timeout(settings.HTTP_TIMEOUT_SECONDS, connect=3.0)
    limits = httpx.Limits(max_keepalive_connections=25, max_connections=60)
    client = httpx.AsyncClient(timeout=timeout, limits=limits, follow_redirects=True)
    app.state.http_client = client

    yield

    logger.info("Shutting down ResQnet API server, closing HTTP clients...")
    await client.aclose()
    global _global_client
    if _global_client and not _global_client.is_closed:
        await _global_client.aclose()


settings = get_settings()

app = FastAPI(
    title="ResQnet Emergency Response & Routing API",
    description="High-performance async routing and nearest-responder dispatch engine for Delhi NCR disaster management.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS Setup
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health", response_model=HealthResponse, tags=["Health"])
async def health_check():
    """System health check and non-sensitive provider configuration status."""
    active_providers = routing_service.get_configured_providers()
    primary_name = active_providers[0][0] if active_providers else "fallback_geodesic"

    return HealthResponse(
        status="healthy",
        version="1.0.0",
        active_provider=primary_name,
        google_configured=bool(settings.GOOGLE_MAPS_API_KEY),
        mapbox_configured=bool(settings.MAPBOX_ACCESS_TOKEN),
        osrm_configured=bool(settings.OSRM_BASE_URL),
        total_facilities=facility_service.get_total_count(),
    )


@app.get("/api/v1/facilities", response_model=FacilityListResponse, tags=["Facilities"])
async def list_facilities(type: Optional[str] = Query(None, description="Filter by facility type")):
    """Retrieve emergency facilities dataset with optional category filtering."""
    facilities_raw = facility_service.get_all_facilities(facility_type=type)
    facilities = [FacilityBase(**f) for f in facilities_raw]
    return FacilityListResponse(status="success", total=len(facilities), facilities=facilities)


@app.post("/api/v1/nearest-facilities", response_model=NearestFacilitiesResponse, tags=["Routing"])
async def find_nearest_facilities(
    request: NearestFacilitiesRequest,
    client: httpx.AsyncClient = Depends(get_http_client),
):
    """
    Given incident ground zero coordinates, returns ranked nearest emergency response facilities
    grouped by category with road distances and sirens ETAs.
    """
    start_time = time.perf_counter()
    incident = Coordinates(lat=request.lat, lng=request.lng)

    # 1. Pre-filter candidate pool per category using in-memory spatial index
    candidates_by_type = facility_service.get_candidates_by_type(
        incident=incident,
        facility_types=request.facility_types,
        pool_size=request.pool_size,
    )

    if not candidates_by_type:
        return NearestFacilitiesResponse(
            status="success",
            incident=incident,
            total_found=0,
            results={},
            provider="none",
            execution_time_ms=round((time.perf_counter() - start_time) * 1000, 2),
        )

    # 2. Query routing provider matrix concurrently across types using httpx
    types = list(candidates_by_type.keys())
    tasks = [
        routing_service.calculate_group_distances(incident, candidates_by_type[t], client)
        for t in types
    ]
    matrix_results = await asyncio.gather(*tasks, return_exceptions=True)

    final_results: Dict[str, List[RankedFacility]] = {}
    used_providers = set()

    for t, res in zip(types, matrix_results):
        if isinstance(res, Exception):
            logger.error(f"Error calculating distance matrix for type '{t}': {res}")
            # Fallback to straight-line haversine enriched list
            fallback_res, fallback_prov = await routing_service.fallback_provider.get_group_distances(
                incident, candidates_by_type[t], client
            )
            sorted_fallback = sorted(fallback_res, key=lambda x: x.distance_km)[:request.top_n]
            final_results[t] = sorted_fallback
            used_providers.add("fallback_geodesic")
        else:
            facilities_list, provider_name = res
            used_providers.add(provider_name)
            sorted_facilities = sorted(facilities_list, key=lambda x: x.distance_km)[:request.top_n]
            final_results[t] = sorted_facilities

    total_found = sum(len(facs) for facs in final_results.values())
    primary_provider = next(iter(used_providers)) if len(used_providers) == 1 else ",".join(used_providers)
    execution_time = round((time.perf_counter() - start_time) * 1000, 2)

    return NearestFacilitiesResponse(
        status="success",
        incident=incident,
        total_found=total_found,
        results=final_results,
        provider=primary_provider,
        execution_time_ms=execution_time,
    )


@app.post("/api/v1/route", response_model=RouteResponse, tags=["Routing"])
async def get_route(
    request: RouteRequest,
    client: httpx.AsyncClient = Depends(get_http_client),
):
    """
    Computes road geometry coordinates, total distance (km), and sirens ETA (min)
    between a facility and the incident location.
    """
    start_time = time.perf_counter()

    try:
        route = await routing_service.calculate_route(request.start, request.end, client)
        route.execution_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
        return route
    except Exception as exc:
        logger.error(f"Error computing route: {exc}")
        fallback_route = await routing_service.fallback_provider.get_route(
            request.start, request.end, client
        )
        fallback_route.execution_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
        return fallback_route


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"status": "error", "message": exc.detail},
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    logger.exception(f"Unhandled server error: {exc}")
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"status": "error", "message": "An internal server error occurred while processing the request."},
    )


# --------------------------------------------------------------------------
# Production frontend serving.
#
# In dev, Vite serves the React app on :5173 and proxies /api to this server,
# so `dist/` won't exist and this block is skipped entirely.
#
# In production (after `npm run build`), this mounts the built React app so
# a single `uvicorn main:app` process serves both the API and the UI.
#
# IMPORTANT: this mount MUST be the last route registered. FastAPI/Starlette
# matches routes in registration order, and a catch-all Mount("/") registered
# earlier would intercept /api/v1/* requests before they ever reach the
# handlers above.
# --------------------------------------------------------------------------
FRONTEND_DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist")
if os.path.isdir(FRONTEND_DIST):
    logger.info(f"Frontend build found at '{FRONTEND_DIST}' — serving it alongside the API.")
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:
    logger.info("No frontend build at './dist' — running API-only (run `npm run build` to enable serving it).")
