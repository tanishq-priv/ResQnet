import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { findNearestByTypeRoad } from "./utils/osrmDistance";
import facilitiesData from "./facilities.json";
import DispatchModal from "./components/DispatchModal";
import RoutingEngine from "./components/RoutingEngine";
import { fetchAllFacilityRoutes } from "./utils/routing";
import {
  Crosshair,
  RotateCcw,
  Phone,
  Shield,
  Flame,
  Hospital as HospitalIcon,
  Navigation,
  Siren,
  Sliders,
  Compass,
  AlertCircle,
  Maximize2,
  Minimize2,
  GripVertical,
  Move,
  Route,
  Loader2,
  Milestone,
  Package,
} from "lucide-react";

const DELHI_CENTER = [28.6139, 77.2090];
const DELHI_BOUNDS = [
  [28.30, 76.70],
  [28.95, 77.50],
];

const MAP_LAYERS = {
  light: {
    name: "Light Positron",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  osm: {
    name: "Street Map",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satellite: {
    name: "Satellite Hybrid",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community",
  },
  dark: {
    name: "Tactical Dark",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; OpenStreetMap',
  },
};

const HOTSPOT_PRESETS = [
  { name: "Connaught Place", lat: 28.6315, lng: 77.2167, desc: "Central Hub" },
  { name: "AIIMS Complex", lat: 28.5672, lng: 77.2100, desc: "Medical Core" },
  { name: "Chandni Chowk", lat: 28.6506, lng: 77.2303, desc: "Dense Old Delhi" },
  { name: "Hauz Khas", lat: 28.5494, lng: 77.2001, desc: "South District" },
  { name: "Karol Bagh", lat: 28.6519, lng: 77.1907, desc: "West Corridor" },
  { name: "Saket Metro", lat: 28.5245, lng: 77.2066, desc: "South Sector" },
];

const TYPE_COLORS = {
  Hospital: "#ef4444",
  "Police Station": "#2563eb",
  "Fire Station": "#ea580c",
  "Relief Warehouse": "#9333ea",
};

const TYPE_ICONS = {
  Hospital: '<path d="M12 5v14M5 12h14" stroke="white" stroke-width="2.6" stroke-linecap="round"/>',
  "Police Station": '<path d="M12 3l7 3v5c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-3z" fill="white"/>',
  "Fire Station": '<path d="M12 2.5c1.2 3.2-2 4.5-2 7.5a4 4 0 008 0c1.5 1.5 2 3.5 2 5.5A7.5 7.5 0 014.5 15.5C4.5 9.5 8.5 7 12 2.5z" fill="white"/>',
  "Relief Warehouse": '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" stroke="white" stroke-width="2" fill="none"/><polyline points="3.27 6.96 12 12.01 20.73 6.96" stroke="white" stroke-width="2"/><line x1="12" y1="22.08" x2="12" y2="12" stroke="white" stroke-width="2"/>',
};

const TYPE_MARKER_STYLES = {
  Hospital: { width: 38, height: 38, anchor: [19, 19], shape: "circle" },
  "Police Station": { width: 38, height: 44, anchor: [19, 44], shape: "shield" },
  "Fire Station": { width: 34, height: 42, anchor: [17, 42], shape: "flame" },
  "Relief Warehouse": { width: 40, height: 40, anchor: [20, 20], shape: "square" },
};

function makeFacilityIcon(color, type, rank, isSelected = false) {
  const glyph = TYPE_ICONS[type] || "";
  const markerStyle = TYPE_MARKER_STYLES[type] || TYPE_MARKER_STYLES.Hospital;
  const shapeStyle = markerStyle.shape === "circle"
    ? "border-radius:50%;"
    : markerStyle.shape === "square"
      ? "border-radius:8px;"
      : "clip-path:polygon(50% 0, 100% 22%, 88% 76%, 50% 100%, 12% 76%, 0 22%);";
  const scale = isSelected ? "transform:scale(1.15); transform-origin:bottom center;" : "";
  return L.divIcon({
    className: "",
    html: `
      <div style="position:relative; width:${markerStyle.width}px; height:${markerStyle.height}px; cursor:pointer; ${scale} transition:transform 0.2s;">
        <div style="width:${markerStyle.width}px; height:${markerStyle.height}px; ${shapeStyle} background:${color}; display:flex; align-items:center; justify-content:center; filter:drop-shadow(0 4px 8px rgba(0,0,0,0.35)); border:2px solid #fff;">
          <svg width="${markerStyle.width - 10}" height="${markerStyle.height - 10}" viewBox="0 0 24 24">
            <g>${glyph}</g>
          </svg>
        </div>
        <div style="position:absolute; top:-5px; right:-5px; width:18px; height:18px; border-radius:50%; background:#0f172a; color:#fff; font-size:11px; font-weight:800; display:flex; align-items:center; justify-content:center; border:2px solid ${isSelected ? "#ea580c" : "#ffffff"}; box-shadow:0 2px 6px rgba(0,0,0,0.3);">
          ${rank}
        </div>
      </div>`,
    iconSize: [markerStyle.width, markerStyle.height],
    iconAnchor: markerStyle.anchor,
    popupAnchor: [0, -42],
  });
}

const incidentIcon = L.divIcon({
  className: "",
  html: `
    <div style="position:relative; width:48px; height:58px; transform:translate3d(0,0,0); cursor:grab;">
      <div style="position:absolute; top:8px; left:3px; width:42px; height:42px; border-radius:50%; background:rgba(239,68,68,0.35); animation:incidentRadarPing 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>
      <div style="position:absolute; top:13px; left:8px; width:32px; height:32px; border-radius:50%; background:rgba(234,88,12,0.3); animation:incidentRadarPing 1.8s cubic-bezier(0,0,0.2,1) 0.6s infinite;"></div>
      <svg width="48" height="58" viewBox="0 0 48 58" style="position:relative; filter: drop-shadow(0 6px 12px rgba(220,38,38,0.4));">
        <path d="M24 0C10.7 0 0 10.7 0 24c0 17 24 34 24 34s24-17 24-34C48 10.7 37.3 0 24 0z" fill="#ffffff" stroke="#ea580c" stroke-width="2.5"/>
        <circle cx="24" cy="24" r="14" fill="#dc2626" />
        <path d="M24 14v12M24 30h.02" stroke="white" stroke-width="3" stroke-linecap="round" />
      </svg>
    </div>`,
  iconSize: [48, 58],
  iconAnchor: [24, 58],
  popupAnchor: [0, -52],
});

function MapEventHandlers({ onMark, setMapInstance }) {
  const map = useMapEvents({
    click(e) {
      onMark({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });

  useEffect(() => {
    if (setMapInstance) {
      setMapInstance(map);
    }
  }, [map, setMapInstance]);

  return null;
}

export default function DisasterMap() {
  const [incidentPoint, setIncidentPoint] = useState(null);
  const [activeLayer, setActiveLayer] = useState("osm");
  const [activeFilter, setActiveFilter] = useState("All"); // All, Hospital, Police Station, Fire Station
  const [topCount] = useState(3);
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState(null);
  const [mapInstance, setMapInstance] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragOverMap, setIsDragOverMap] = useState(false);

  // Selected Lead Facility for Turn-by-Turn Leaflet Routing Machine
  const [selectedFacilityOverride, setSelectedFacilityOverride] = useState(null);
  const [showItinerary, setShowItinerary] = useState(true);

  // Dynamic Road GeoJSON Route State for All Facilities
  const [routesMap, setRoutesMap] = useState({});
  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false);
  const [resultsByType, setResultsByType] = useState(null);

  const mapFrameRef = useRef(null);

  const handleMark = useCallback((point, name = null) => {
    setIncidentPoint(point);
    setSelectedHotspot(name);
    setResultsByType(null);
    setIsLoadingRoutes(true);
  }, []);

  // Real road-distance ranking (OSRM Table API), not straight-line haversine.
  useEffect(() => {
    if (!incidentPoint) {
      return;
    }

    let isCurrent = true;

    findNearestByTypeRoad(facilitiesData, incidentPoint, topCount).then((results) => {
      if (isCurrent) {
        setResultsByType(results);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [incidentPoint, topCount]);

  const selectedRoutingFacility = useMemo(() => {
    if (!resultsByType) return null;
    const allFacilities = Object.values(resultsByType).flat();
    if (allFacilities.length === 0) return null;
    if (selectedFacilityOverride && allFacilities.some((f) => f.name === selectedFacilityOverride.name)) {
      return selectedFacilityOverride;
    }
    return allFacilities[0];
  }, [resultsByType, selectedFacilityOverride]);

  // Fetch real road GeoJSON routes whenever incident point or facilities change
  useEffect(() => {
    if (!incidentPoint || !resultsByType) return;

    let isCurrent = true;

    fetchAllFacilityRoutes(incidentPoint, resultsByType).then((routes) => {
      if (isCurrent) {
        setRoutesMap(routes);
        setIsLoadingRoutes(false);
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [incidentPoint, resultsByType]);

  const filteredResults = useMemo(() => {
    if (!resultsByType) return null;
    if (activeFilter === "All") return resultsByType;
    return { [activeFilter]: resultsByType[activeFilter] || [] };
  }, [resultsByType, activeFilter]);

  const totalFound = useMemo(() => {
    if (!filteredResults) return 0;
    return Object.values(filteredResults).reduce((sum, arr) => sum + arr.length, 0);
  }, [filteredResults]);

  const handlePresetClick = (preset) => {
    handleMark({ lat: preset.lat, lng: preset.lng }, preset.name);
  };

  const handleReset = () => {
    setIncidentPoint(null);
    setSelectedHotspot(null);
    setSelectedFacilityOverride(null);
    setRoutesMap({});
  };

  // Fullscreen Management
  const toggleFullscreen = () => {
    const elem = mapFrameRef.current;
    if (!elem) return;

    if (!document.fullscreenElement) {
      if (elem.requestFullscreen) {
        elem.requestFullscreen().catch(() => {
          setIsFullscreen((prev) => !prev);
        });
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = !!document.fullscreenElement;
      setIsFullscreen(active);
      setTimeout(() => {
        if (mapInstance) {
          mapInstance.invalidateSize();
        }
      }, 150);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, [mapInstance]);

  // Handle resizing whenever fullscreen changes
  useEffect(() => {
    const timer = setTimeout(() => {
      if (mapInstance) {
        mapInstance.invalidateSize();
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [isFullscreen, mapInstance]);

  // HTML5 Drag & Drop onto the Leaflet Map Container
  const handleMapDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isDragOverMap) setIsDragOverMap(true);
  };

  const handleMapDragLeave = () => {
    setIsDragOverMap(false);
  };

  const handleMapDrop = (e) => {
    e.preventDefault();
    setIsDragOverMap(false);
    if (!mapInstance) return;

    const rawData = e.dataTransfer.getData("application/resqnet-pin");
    const container = mapInstance.getContainer();
    const rect = container.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;

    const point = L.point(clientX - rect.left, clientY - rect.top);
    const dropLatLng = mapInstance.containerPointToLatLng(point);

    if (rawData) {
      try {
        const parsed = JSON.parse(rawData);
        if (parsed.name) {
          handleMark({ lat: dropLatLng.lat, lng: dropLatLng.lng }, `${parsed.name} (Dropped)`);
          return;
        }
      } catch {
        // Fallback below
      }
    }

    handleMark({ lat: dropLatLng.lat, lng: dropLatLng.lng }, "Dropped Pin");
  };

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes incidentRadarPing {
          0% { transform: scale(0.6); opacity: 0.9; }
          100% { transform: scale(2.2); opacity: 0; }
        }
      `}</style>

      <div className="glass-panel rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-200/90 dark:border-slate-700/90 shadow-sm">
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <div
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("application/resqnet-pin", JSON.stringify({ type: "custom" }));
              e.dataTransfer.effectAllowed = "copyMove";
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs cursor-grab active:cursor-grabbing border border-red-500 select-none flex-shrink-0 transition transform hover:scale-105 active:scale-95"
            title="Drag and drop this emergency pin directly onto the map to pinpoint disaster location"
          >
            <GripVertical className="w-3.5 h-3.5 opacity-80" />
            <span>Drag pin to map</span>
          </div>

          <span className="text-[11px] font-mono uppercase tracking-wider text-ember-600 font-bold flex items-center gap-1 flex-shrink-0 ml-1 mr-1">
            <Crosshair className="w-3.5 h-3.5" />
            Quick Drop:
          </span>

          {HOTSPOT_PRESETS.map((hotspot) => (
            <button
              key={hotspot.name}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(
                  "application/resqnet-pin",
                  JSON.stringify({ type: "hotspot", name: hotspot.name, lat: hotspot.lat, lng: hotspot.lng })
                );
                e.dataTransfer.effectAllowed = "copyMove";
              }}
              onClick={() => handlePresetClick(hotspot)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 border cursor-pointer ${
                selectedHotspot === hotspot.name
                  ? "bg-ember-500 text-white border-ember-500 shadow-md shadow-ember-500/25 scale-105"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
              title="Click or drag onto map"
            >
              {hotspot.name}
            </button>
          ))}
        </div>

        {/* Right: Map View Switcher, Fullscreen Toggle & Reset */}
        <div className="flex items-center gap-2 self-end md:self-auto flex-shrink-0">
          {/* Itinerary Toggle */}
          {incidentPoint && (
            <button
              onClick={() => {
                setShowItinerary((prev) => !prev);
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition ${
                showItinerary
                  ? "bg-ember-500/15 border-ember-500/50 text-ember-700 dark:text-ember-400 font-semibold"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
              title="Toggle Leaflet Routing Machine turn-by-turn directions box"
            >
              <Milestone className="w-3.5 h-3.5 text-ember-600" />
              <span className="hidden sm:inline">Turn Directions</span>
            </button>
          )}

          {/* Layer Switcher */}
          <div className="flex items-center bg-slate-100/90 dark:bg-slate-800/90 rounded-xl p-1 border border-slate-200 dark:border-slate-700">
            {Object.entries(MAP_LAYERS).map(([key, layer]) => (
              <button
                key={key}
                onClick={() => {
                  setActiveLayer(key);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  activeLayer === key
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm font-semibold border border-slate-200/80 dark:border-slate-600/80"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {layer.name}
              </button>
            ))}
          </div>

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition ${
              isFullscreen
                ? "bg-ember-500 text-white border-ember-500 shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
            }`}
            title={isFullscreen ? "Exit Fullscreen (ESC)" : "Expand Map to Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? "Exit Full" : "Fullscreen"}</span>
          </button>

          {/* Reset Button */}
          {incidentPoint && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 text-xs transition font-medium"
              title="Clear Incident"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* MAIN WORKSPACE: MAP + RESULTS CONSOLE */}
      <div
        ref={mapFrameRef}
        className={`flex flex-col lg:flex-row gap-5 ${isFullscreen ? "map-fullscreen-active" : ""}`}
      >
        {/* MAP CONTAINER */}
        <div
          onDragOver={handleMapDragOver}
          onDragLeave={handleMapDragLeave}
          onDrop={handleMapDrop}
          className={`tactical-map-frame flex-1 ${
            isFullscreen
              ? "h-full w-full"
              : "min-h-[580px] lg:min-h-[640px]"
          } ${isDragOverMap ? "map-drag-active" : ""}`}
        >
          <div className="tactical-map-inner relative h-full min-h-[574px] lg:min-h-[634px]">
            {!incidentPoint ? (
              <div className="absolute z-[1000] top-4 left-1/2 -translate-x-1/2 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-800 dark:text-slate-200 text-xs font-medium px-4 py-2 border border-ember-500/40 shadow-lg flex items-center gap-2 animate-bounce select-none pointer-events-none">
                <span className="h-2 w-2 rounded-full bg-ember-500 animate-ping" />
                <span>Click anywhere on the map, or drag the pin, to mark an incident</span>
              </div>
            ) : (
              <div className="absolute z-[1000] top-4 left-4 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-800 dark:text-slate-200 text-xs px-3 py-2 border border-emerald-500/50 shadow-md flex items-center gap-2.5 font-mono select-none">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  {incidentPoint.lat.toFixed(4)}°N, {incidentPoint.lng.toFixed(4)}°E
                </span>
                {isLoadingRoutes ? (
                  <span className="text-[10px] text-amber-600 font-semibold flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Fetching routes...
                  </span>
                ) : (
                  <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                    <Route className="w-3 h-3" /> Routes ready
                  </span>
                )}
              </div>
            )}

            {/* Fullscreen Close Floating Button when in fullscreen mode */}
            {isFullscreen && (
              <button
                onClick={toggleFullscreen}
                className="absolute z-[1000] top-4 right-4 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-slate-800 dark:text-slate-200 text-xs px-3 py-2 border border-slate-300 dark:border-slate-600 shadow-xl flex items-center gap-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Minimize2 className="w-3.5 h-3.5 text-ember-600" />
                <span>Exit Fullscreen</span>
              </button>
            )}

            {/* Bottom Left Legend */}
            <div className="absolute z-[1000] bottom-4 left-4 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-lg p-3 border border-slate-200/90 dark:border-slate-700/90 flex flex-col gap-2 select-none">
              <div className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 font-bold tracking-wider">
                Legend
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0 shadow-[0_0_6px_#ef4444]" />
                  <span>Hospital Corridor</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 flex-shrink-0 shadow-[0_0_6px_#2563eb]" />
                  <span>Police Precinct</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-orange-600 flex-shrink-0 shadow-[0_0_6px_#ea580c]" />
                  <span>Fire &amp; Rescue Squad</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-600 flex-shrink-0 shadow-[0_0_6px_#9333ea]" />
                  <span>Relief Warehouse</span>
                </div>
              </div>
            </div>

            {/* LEAFLET MAP */}
            <MapContainer
              center={DELHI_CENTER}
              zoom={12}
              minZoom={10}
              maxZoom={18}
              maxBounds={DELHI_BOUNDS}
              maxBoundsViscosity={1.0}
              scrollWheelZoom={true}
              style={{ height: "100%", width: "100%", minHeight: "574px" }}
              key="delhi-tactical-map"
            >
              <TileLayer
                url={MAP_LAYERS[activeLayer].url}
                attribution={MAP_LAYERS[activeLayer].attribution}
              />
              <MapEventHandlers onMark={handleMark} setMapInstance={setMapInstance} />

              {/* Official Leaflet Routing Machine Plugin Hook */}
              {incidentPoint && selectedRoutingFacility && (
                <RoutingEngine
                  incidentPoint={incidentPoint}
                  selectedFacility={selectedRoutingFacility}
                  showItinerary={showItinerary}
                />
              )}

              {/* Draggable Incident Marker */}
              {incidentPoint && (
                <Marker
                  position={[incidentPoint.lat, incidentPoint.lng]}
                  icon={incidentIcon}
                  draggable={true}
                  eventHandlers={{
                    dragend(e) {
                      const newLatLng = e.target.getLatLng();
                      handleMark({ lat: newLatLng.lat, lng: newLatLng.lng }, "Repositioned Ground Zero");
                    },
                  }}
                >
                  <Popup>
                    <div className="text-center font-sans space-y-1">
                      <div className="font-bold text-red-600 text-sm flex items-center justify-center gap-1">
                        <AlertCircle className="w-4 h-4" /> Incident Ground Zero
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {incidentPoint.lat.toFixed(4)}° N, {incidentPoint.lng.toFixed(4)}° E
                      </div>
                      {selectedHotspot && (
                        <div className="text-xs text-ember-600 font-semibold">
                          Zone: {selectedHotspot}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-md py-1 px-2 mt-1.5 flex items-center justify-center gap-1 font-medium">
                        <Move className="w-3 h-3 text-ember-600" />
                        <span>Draggable: Drag beacon anywhere to relocate</span>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              )}

              {/* Nearest Facilities & Multi-Fleet Road Network Polylines */}
              {filteredResults &&
                Object.entries(filteredResults).map(([type, facilities]) =>
                  facilities.map((f, i) => {
                    const facilityKey = `${type}-${f.name}`;
                    const isSelected = selectedRoutingFacility?.name === f.name;
                    const route = routesMap[facilityKey];
                    const polylineCoords = route?.coordinates || [
                      [incidentPoint.lat, incidentPoint.lng],
                      [f.lat, f.lng],
                    ];
                    const roadDist = route?.distanceKm || f.distanceKm;
                    const etaMinutes = route?.durationMinutes || Math.max(2, Math.round((f.distanceKm / 45) * 60));

                    return (
                      <div key={`${type}-${i}`}>
                        <Marker
                          position={[f.lat, f.lng]}
                          icon={makeFacilityIcon(TYPE_COLORS[type] || "#3b82f6", type, i + 1, isSelected)}
                          eventHandlers={{
                            click() {
                              setSelectedFacilityOverride(f);
                            },
                          }}
                        >
                          <Popup>
                            <div className="font-sans space-y-1">
                              <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">{f.name}</div>
                              <div className="text-xs text-ember-600 font-mono flex items-center gap-1">
                                <Route className="w-3 h-3" />
                                {f.type} &middot; <span className="font-bold">{roadDist} km road</span>
                              </div>
                              <div className="text-xs text-emerald-600 font-semibold">
                                Siren ETA: ~{etaMinutes} min
                              </div>
                              {f.leadUnit && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  Lead: {f.leadUnit} ({f.unitsAvailable} units ready)
                                </div>
                              )}
                              {f.phone && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono pt-1 border-t border-slate-200 dark:border-slate-700">
                                  Hotline: {f.phone}
                                </div>
                              )}
                            </div>
                          </Popup>
                        </Marker>

                        {/* Outer Glow Halo along Road Geometry */}
                        <Polyline
                          positions={polylineCoords}
                          pathOptions={{
                            color: TYPE_COLORS[type] || "#ea580c",
                            weight: isSelected ? 8 : 6,
                            opacity: isSelected ? 0.35 : 0.18,
                            lineCap: "round",
                            lineJoin: "round",
                          }}
                        />

                        {/* Road Network Animated Polyline */}
                        <Polyline
                          positions={polylineCoords}
                          pathOptions={{
                            color: TYPE_COLORS[type] || "#ea580c",
                            weight: isSelected ? 4 : 3,
                            dashArray: "8 12",
                            lineCap: "round",
                            lineJoin: "round",
                            opacity: isSelected ? 1.0 : 0.85,
                          }}
                        />
                      </div>
                    );
                  })
                )}
            </MapContainer>
          </div>
        </div>

        {/* RESULTS & TELEMETRY COMMAND PANEL */}
        <div
          className={`w-full lg:w-[380px] flex-shrink-0 glass-panel rounded-2xl border border-slate-200/90 dark:border-slate-700/90 shadow-md flex flex-col overflow-hidden ${
            isFullscreen ? "lg:max-h-[85vh] self-end shadow-2xl z-[1001]" : ""
          }`}
        >
          {/* Panel Header */}
          <div className="p-5 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display font-bold text-slate-900 dark:text-slate-100 text-lg tracking-tight flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-ember-600" />
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Leaflet turn-by-turn road network routing
                </p>
              </div>
              {resultsByType && (
                <div className="flex flex-col items-end">
                  <span className="font-display font-extrabold text-2xl text-transparent bg-clip-text bg-gradient-to-r from-ember-600 to-orange-600 animate-count-up">
                    {totalFound}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase font-semibold">UNITS FOUND</span>
                </div>
              )}
            </div>

            {/* Filter Chips */}
            <div className="grid grid-cols-5 gap-1 pt-1">
              {[
                { label: "All", icon: Sliders },
                { label: "Hospital", icon: HospitalIcon },
                { label: "Police Station", icon: Shield },
                { label: "Fire Station", icon: Flame },
                { label: "Relief Warehouse", icon: Package },
              ].map(({ label, icon: Icon }) => (
                <button
                  key={label}
                  onClick={() => {
                    setActiveFilter(label);
                  }}
                  className={`px-1.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition ${
                    activeFilter === label
                      ? "bg-ember-500 text-white shadow-md shadow-ember-500/20 font-bold"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                  title={label}
                >
                  <Icon className="w-3 h-3 flex-shrink-0" />
                  <span className="truncate">{label === "Police Station" ? "Police" : label === "Fire Station" ? "Fire" : label === "Relief Warehouse" ? "Supply" : label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Panel Body / Results List */}
          <div className="p-4 flex-1 overflow-y-auto space-y-4">
            {!incidentPoint && (
              <div className="flex flex-col items-center justify-center text-center py-12 px-4 space-y-3">
                <div className="h-14 w-14 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-ember-600 shadow-inner">
                  <Compass className="w-7 h-7 text-ember-600" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display font-bold text-slate-900 dark:text-slate-100 text-base">Awaiting Target Pin</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-[240px]">
                    Click any point on Delhi NCR map, drag the emergency pin from above, or choose a preset hotspot.
                  </p>
                </div>
              </div>
            )}

            {filteredResults &&
              Object.entries(filteredResults).map(([type, facilities], idx) => {
                if (facilities.length === 0) return null;
                return (
                  <div
                    key={type}
                    className="space-y-2 animate-count-up"
                    style={{ animationDelay: `${idx * 60}ms` }}
                  >
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: TYPE_COLORS[type] || "#3b82f6",
                            boxShadow: `0 0 6px ${TYPE_COLORS[type]}`,
                          }}
                        />
                        <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          {type}s
                        </h4>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 font-semibold">
                        {facilities.length} active
                      </span>
                    </div>

                    <div className="space-y-2">
                      {facilities.map((f, i) => {
                        const facilityKey = `${type}-${f.name}`;
                        const isSelected = selectedRoutingFacility?.name === f.name;
                        const route = routesMap[facilityKey];
                        const roadDist = route?.distanceKm || f.distanceKm;
                        const etaMinutes = route?.durationMinutes || Math.max(2, Math.round((f.distanceKm / 45) * 60));

                        return (
                          <div
                            key={i}
                            onClick={() => {
                              setSelectedFacilityOverride(f);
                            }}
                            className={`group p-3 rounded-xl border transition duration-200 space-y-1.5 cursor-pointer ${
                              isSelected
                                ? "bg-amber-50/70 dark:bg-amber-500/10 border-ember-500/70 shadow-sm"
                                : "bg-white dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200/90 dark:border-slate-700/90 hover:border-ember-500/50 hover:shadow-xs"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className="flex-shrink-0 h-5 w-5 rounded-md text-white text-[10px] font-mono font-bold flex items-center justify-center shadow-xs"
                                  style={{ backgroundColor: TYPE_COLORS[type] || "#334155" }}
                                >
                                  #{i + 1}
                                </span>
                                <span className="text-slate-900 dark:text-slate-100 font-semibold text-xs tracking-tight truncate max-w-[180px]">
                                  {f.name}
                                </span>
                              </div>

                              <div className="flex flex-col items-end">
                                <span className="font-mono text-xs font-bold text-amber-600 flex items-center gap-0.5">
                                  <Route className="w-3 h-3 text-amber-500" />
                                  {roadDist} km
                                </span>
                                <span className="text-[10px] font-mono text-emerald-600 font-semibold">
                                  ~{etaMinutes} min ETA
                                </span>
                              </div>
                            </div>

                            {/* Additional metadata row */}
                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-700">
                              <span className="truncate">{f.leadUnit || f.zone}</span>
                              {f.phone && (
                                <a
                                  href={`tel:${f.phone}`}
                                  className="flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-ember-600 dark:hover:text-ember-400 transition"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                  }}
                                >
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  <span className="font-mono">{f.phone.split("/")[0].trim()}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Panel Footer: Dispatch Action */}
          {incidentPoint && (
            <div className="p-4 border-t border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50">
              <button
                onClick={() => {
                  setIsDispatchModalOpen(true);
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-ember-500 via-orange-500 to-red-600 hover:from-ember-600 hover:to-red-600 text-white font-display font-bold text-sm tracking-wide shadow-md shadow-ember-500/25 flex items-center justify-center gap-2 transition duration-200 transform active:scale-[0.98]"
              >
                <Siren className="w-4 h-4 animate-bounce" />
                <span>MOBILIZE EMERGENCY DISPATCH</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* DISPATCH MODAL */}
      {isDispatchModalOpen && (
        <DispatchModal
          incidentPoint={incidentPoint}
          resultsByType={resultsByType}
          routesMap={routesMap}
          onClose={() => setIsDispatchModalOpen(false)}
        />
      )}
    </div>
  );
}
