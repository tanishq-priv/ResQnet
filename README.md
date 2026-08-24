# ResQnet — Disaster Response Coordination

A Delhi NCR emergency-dispatch map: given an incident location, it ranks the nearest
hospitals, police stations, fire stations, and relief warehouses by real road distance
and ETA, then draws the route.

**Stack:** React + Vite frontend, FastAPI (async) backend, OSRM/Google/Mapbox routing
with automatic fallback down to straight-line estimates if every provider is unreachable.

## How the pieces connect

```
Browser  --/api/v1/*-->  Vite dev proxy (:5173)  -->  FastAPI backend (:8000)  -->  OSRM / Google / Mapbox
```

The frontend never hardcodes a host — it calls relative paths like `/api/v1/route`
(`src/services/api.js`). In dev, Vite proxies those to the FastAPI server
(`vite.config.js`). In production, FastAPI itself serves the built frontend, so there's
just one process and one port (see **Production** below).

If the backend is unreachable, the frontend falls back to calling public OSRM directly
from the browser, then to route-geometry distance, then to a geodesic estimate — the
map keeps working even if the API is down.

## Prerequisites

- Node.js 18+
- Python 3.10+

## Setup

```bash
# Frontend deps
npm install

# Backend deps
pip install -r requirements.txt --break-system-packages   # or use a virtualenv

# Environment
cp .env.example .env
# Defaults (OSRM, Delhi NCR) work out of the box with no keys.
# Set ROUTING_PROVIDER=google or mapbox + the matching key/token to use those instead.
```

## Running in development

One command, both servers, color-coded logs:

```bash
npm run dev:full
```

Then open **http://localhost:5173**.

Or run them separately in two terminals if you prefer:

```bash
npm run dev            # frontend on :5173
npm run dev:backend    # backend on :8000
```

## Testing the backend

```bash
npm run test:backend
# or: python test_backend.py
```

Exercises `/api/v1/health`, `/api/v1/facilities`, `/api/v1/nearest-facilities`, and
`/api/v1/route` against a real in-process ASGI client.

## Production

```bash
npm run serve
```

This builds the React app (`vite build` → `dist/`) and starts FastAPI
(`uvicorn main:app`), which detects `dist/` and serves the built frontend directly —
one process, one port (`:8000` by default). Set `HOST`/`PORT` in `.env` to change it.

To build and start as separate steps:

```bash
npm run build   # writes dist/
npm run start   # serves API + dist/ on :8000
```

## API reference

| Method | Path                        | Purpose                                              |
|--------|-----------------------------|-------------------------------------------------------|
| GET    | `/api/v1/health`            | Server status + which routing provider is active     |
| GET    | `/api/v1/facilities?type=`  | List facilities, optional type filter                |
| POST   | `/api/v1/nearest-facilities`| Ranked nearest facilities by road distance/ETA        |
| POST   | `/api/v1/route`             | Turn-by-turn route geometry between two points        |

Interactive docs (Swagger UI) are available at `/docs` whenever the backend is running.

## Environment variables

See `.env.example` for the full list — routing provider selection, API keys, server
host/port, and CORS origins.

## Project structure

```
main.py, config.py, models.py     FastAPI app, settings, request/response schemas
services/                         Facility lookup + multi-provider routing logic
src/                               React app (map, dispatch UI, theming, sound)
src/services/api.js               Frontend's client for the FastAPI backend
```
