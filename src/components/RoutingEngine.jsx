import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet-routing-machine";
import "leaflet-routing-machine/dist/leaflet-routing-machine.css";

const TYPE_COLORS = {
  Hospital: "#ef4444",
  "Police Station": "#2563eb",
  "Fire Station": "#ea580c",
};

/**
 * Leaflet Routing Machine Plugin Controller Component
 * Directly embeds L.Routing.control on the Leaflet map instance
 */
export default function RoutingEngine({
  incidentPoint,
  selectedFacility,
  showItinerary = true,
  onRouteCalculated,
}) {
  const map = useMap();
  const routingControlRef = useRef(null);

  useEffect(() => {
    if (!map || !incidentPoint || !selectedFacility) {
      if (routingControlRef.current) {
        try {
          map.removeControl(routingControlRef.current);
        } catch {
          // ignore
        }
        routingControlRef.current = null;
      }
      return;
    }

    // Clean up any existing routing control
    if (routingControlRef.current) {
      try {
        map.removeControl(routingControlRef.current);
      } catch {
        // ignore
      }
      routingControlRef.current = null;
    }

    const facilityLatLng = L.latLng(selectedFacility.lat, selectedFacility.lng);
    const incidentLatLng = L.latLng(incidentPoint.lat, incidentPoint.lng);
    const routeColor = TYPE_COLORS[selectedFacility.type] || "#ea580c";

    try {
      const routingControl = L.Routing.control({
        waypoints: [facilityLatLng, incidentLatLng],
        router: L.Routing.osrmv1({
          serviceUrl: "https://router.project-osrm.org/route/v1",
          profile: "driving",
          timeout: 4000,
        }),
        lineOptions: {
          styles: [
            // Outer glowing road corridor halo
            {
              color: routeColor,
              opacity: 0.3,
              weight: 8,
              lineCap: "round",
            },
            // Main solid road line with animated dashes
            {
              color: routeColor,
              opacity: 0.95,
              weight: 4,
              dashArray: "8, 10",
              lineCap: "round",
            },
          ],
          extendToWaypoints: true,
          missingRouteTolerance: 10,
        },
        show: showItinerary,
        addWaypoints: false,
        routeWhileDragging: false,
        fitSelectedRoutes: false,
        showAlternatives: false,
        createMarker: function () {
          // Use our own custom markers
          return null;
        },
      });

      routingControl.on("routesfound", function (e) {
        const routes = e.routes;
        if (routes && routes.length > 0) {
          const summary = routes[0].summary;
          const distanceKm = parseFloat((summary.totalDistance / 1000).toFixed(2));
          const durationMinutes = Math.max(2, Math.round(summary.totalTime / 60));
          const instructions = routes[0].instructions || [];

          if (onRouteCalculated) {
            onRouteCalculated({
              facility: selectedFacility,
              distanceKm,
              durationMinutes,
              instructions,
            });
          }
        }
      });

      routingControl.addTo(map);
      routingControlRef.current = routingControl;
    } catch {
      // Fallback
    }

    return () => {
      if (routingControlRef.current) {
        try {
          map.removeControl(routingControlRef.current);
        } catch {
          // ignore
        }
        routingControlRef.current = null;
      }
    };
  }, [map, incidentPoint, selectedFacility, showItinerary, onRouteCalculated]);

  return null;
}
