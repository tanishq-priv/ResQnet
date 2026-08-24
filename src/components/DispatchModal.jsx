import { useState, useEffect } from "react";
import confetti from "canvas-confetti";
import { CheckCircle2, Siren, Radio, X, Download, ShieldCheck } from "lucide-react";

export default function DispatchModal({ incidentPoint, resultsByType, routesMap = {}, onClose }) {
  const [step, setStep] = useState(0);
  const [isDone, setIsDone] = useState(false);
  const [incidentId] = useState(() => `DEL-EMG-${Math.floor(100000 + Math.random() * 900000)}`);

  useEffect(() => {
    const t1 = setTimeout(() => setStep(1), 800);
    const t2 = setTimeout(() => setStep(2), 1800);
    const t3 = setTimeout(() => {
      setStep(3);
      setIsDone(true);
      confetti({
        particleCount: 60,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#e4763a", "#2563eb", "#dc2626", "#10b981"],
      });
    }, 3000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  const totalUnits = resultsByType
    ? Object.values(resultsByType).reduce((sum, arr) => sum + arr.length, 0)
    : 0;

  const handleExport = () => {
    const data = {
      incidentId,
      timestamp: new Date().toISOString(),
      location: incidentPoint,
      assignedFacilities: resultsByType,
      status: "UNITS_DISPATCHED_EN_ROUTE",
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${incidentId}-dispatch-manifest.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/70 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 border border-ember-500/40 dark:border-ember-500/30 rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 flex flex-col max-h-[90vh]">
        {/* Top Glowing Header Bar */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-ember-50 dark:from-ember-500/10 via-orange-50/60 dark:via-orange-500/5 to-transparent flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-ember-500/10 border border-ember-500/40 flex items-center justify-center text-ember-600 dark:text-ember-400">
              <Siren className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-ember-700 dark:text-ember-400 font-bold tracking-wider uppercase">
                  {incidentId}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 text-[10px] font-bold border border-red-200 dark:border-red-500/30 animate-pulse">
                  PRIORITY 1 HIGH ALERT
                </span>
              </div>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Emergency Dispatch Protocol
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Status Tracker */}
          <div className="space-y-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 mb-1 font-medium">
              <span>DISPATCH TELEMETRY PROGRESS</span>
              <span className="text-ember-700 dark:text-ember-400 font-bold">{isDone ? "100% COMPLETE" : `${step * 33}%`}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-ember-500 to-emerald-500 transition-all duration-700 ease-out"
                style={{ width: `${isDone ? 100 : (step + 1) * 33}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <div className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${step >= 1 ? "border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 font-medium" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500"}`}>
                <Radio className="w-3.5 h-3.5 flex-shrink-0" />
                <span>EOC Signal Broadcast</span>
              </div>
              <div className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${step >= 2 ? "border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 font-medium" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500"}`}>
                <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Units Triangulated</span>
              </div>
              <div className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${step >= 3 ? "border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 font-medium" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500"}`}>
                <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Siren Routes Active</span>
              </div>
            </div>
          </div>

          {/* Location & Response summary */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400 block mb-0.5 font-semibold">
                Incident Coordinates
              </span>
              <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold">
                {incidentPoint ? `${incidentPoint.lat.toFixed(4)}° N, ${incidentPoint.lng.toFixed(4)}° E` : "Delhi Center"}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400 block mb-0.5 font-semibold">
                Mobilized Units
              </span>
              <span className="font-mono text-ember-700 dark:text-ember-400 font-bold">
                {totalUnits} Response Facilities Notified
              </span>
            </div>
          </div>

          {/* Facility List breakdown */}
          <div className="space-y-2">
            <h4 className="text-xs font-mono font-bold tracking-wider text-slate-700 dark:text-slate-300 uppercase">
              Assigned First Responder Units
            </h4>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {resultsByType &&
                Object.entries(resultsByType).flatMap(([type, facilities]) =>
                  facilities.map((f, i) => {
                    const facilityKey = `${type}-${f.name}`;
                    const route = routesMap[facilityKey];
                    const roadDist = route?.distanceKm || f.distanceKm;
                    const etaMinutes = route?.durationMinutes || Math.max(2, Math.round((f.distanceKm / 45) * 60));

                    return (
                      <div
                        key={`${type}-${i}`}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:shadow-xs text-xs transition"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{f.name}</span>
                          <span className="text-slate-600 dark:text-slate-300 text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700">
                            {type}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-slate-700 dark:text-slate-300">
                          <span>{roadDist} km</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                            ~{etaMinutes} min ETA
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between">
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium border border-slate-200 dark:border-slate-600 shadow-xs transition"
          >
            <Download className="w-4 h-4" />
            Download Incident Manifest
          </button>

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-gradient-to-r from-ember-500 to-orange-600 hover:from-ember-600 hover:to-orange-500 text-white font-bold text-xs shadow-md shadow-ember-500/25 transition transform active:scale-95"
          >
            Acknowledge &amp; Return to Map
          </button>
        </div>
      </div>
    </div>
  );
}
