import asyncio
from httpx import ASGITransport, AsyncClient
from main import app


async def test_all_endpoints():
    print("--- Running ResQnet FastAPI Backend Test Suite ---")
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Test Health Endpoint
        print("\n1. Testing GET /api/v1/health...")
        health_resp = await client.get("/api/v1/health")
        print(f"Status Code: {health_resp.status_code}")
        print(f"Health Response: {health_resp.json()}")
        assert health_resp.status_code == 200
        health_data = health_resp.json()
        assert health_data["status"] == "healthy"
        assert health_data["total_facilities"] > 1000

        # 2. Test Facilities Endpoint
        print("\n2. Testing GET /api/v1/facilities (filtered by Hospital)...")
        fac_resp = await client.get("/api/v1/facilities?type=Hospital")
        print(f"Status Code: {fac_resp.status_code}")
        fac_data = fac_resp.json()
        print(f"Total Hospitals Found: {fac_data['total']}")
        assert fac_resp.status_code == 200
        assert fac_data["total"] > 0

        # 3. Test Nearest Facilities Endpoint
        print("\n3. Testing POST /api/v1/nearest-facilities (Connaught Place)...")
        nearest_payload = {
            "lat": 28.6315,
            "lng": 77.2167,
            "facility_types": ["Hospital", "Police Station", "Fire Station", "Relief Warehouse"],
            "top_n": 3,
            "pool_size": 8,
        }
        nearest_resp = await client.post("/api/v1/nearest-facilities", json=nearest_payload)
        print(f"Status Code: {nearest_resp.status_code}")
        nearest_data = nearest_resp.json()
        print(f"Provider Used: {nearest_data['provider']}")
        print(f"Total Units Found: {nearest_data['total_found']}")
        print(f"Execution Time: {nearest_data['execution_time_ms']} ms")
        assert nearest_resp.status_code == 200
        assert nearest_data["total_found"] > 0
        for ftype, facs in nearest_data["results"].items():
            print(f"  [{ftype}] Top 1: {facs[0]['name']} - {facs[0]['distance_km']} km, ~{facs[0]['eta_minutes']} min ETA ({facs[0]['provider']})")

        # 4. Test Route Endpoint
        print("\n4. Testing POST /api/v1/route...")
        route_payload = {
            "start": {"lat": 28.6416777, "lng": 77.2052683},
            "end": {"lat": 28.6315, "lng": 77.2167},
        }
        route_resp = await client.post("/api/v1/route", json=route_payload)
        print(f"Status Code: {route_resp.status_code}")
        route_data = route_resp.json()
        print(f"Distance: {route_data['distance_km']} km")
        print(f"ETA: {route_data['eta_minutes']} minutes")
        print(f"Provider: {route_data['provider']}")
        print(f"Coordinates Count: {len(route_data['coordinates'])}")
        assert route_resp.status_code == 200
        assert route_data["distance_km"] > 0
        assert len(route_data["coordinates"]) > 0

    print("\n--- ALL BACKEND TESTS PASSED SUCCESSFULLY! ---")


if __name__ == "__main__":
    asyncio.run(test_all_endpoints())
