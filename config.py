import json
from functools import lru_cache
from typing import List, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Routing Engine Configuration
    ROUTING_PROVIDER: str = "osrm"  # "google", "mapbox", "osrm"
    GOOGLE_MAPS_API_KEY: Optional[str] = None
    MAPBOX_ACCESS_TOKEN: Optional[str] = None
    OSRM_BASE_URL: str = "https://router.project-osrm.org"

    # Server & Networking
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    HTTP_TIMEOUT_SECONDS: float = 5.0
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    # Dataset & Spatial Heuristics
    FACILITIES_PATH: str = "src/facilities.json"
    DELHI_SPEED_KMH: float = 45.0
    URBAN_ROAD_FACTOR: float = 1.25

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            v_stripped = v.strip()
            if v_stripped.startswith("[") and v_stripped.endswith("]"):
                try:
                    return json.loads(v_stripped)
                except Exception:
                    pass
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v


@lru_cache()
def get_settings() -> Settings:
    return Settings()
