import { useState, useEffect } from "react";
import DisasterMap from "./DisasterMap";
import BackgroundCanvas from "./components/BackgroundCanvas";
import BrandLogo from "./components/BrandLogo";
import ThemeToggle from "./components/ThemeToggle";
import { useTheme } from "./hooks/useTheme";
import facilitiesData from "./facilities.json";
import {
  Clock,
  Activity,
  ShieldCheck,
  Zap,
  Flame,
  Hospital
} from "lucide-react";

export default function App() {
  const [timeState, setTimeState] = useState({ ist: "", utc: "" });
  const { isDark, toggleTheme } = useTheme();

  const facilityCounts = facilitiesData.reduce((acc, f) => {
    acc[f.type] = (acc[f.type] || 0) + 1;
    return acc;
  }, {});

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const istString = now.toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      const utcString = now.toLocaleTimeString("en-GB", {
        timeZone: "UTC",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      setTimeState({ ist: istString, utc: utcString });
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative min-h-screen text-slate-900 dark:text-slate-100 selection:bg-ember-500 selection:text-white flex flex-col justify-between">
      <BackgroundCanvas />

      <div className="relative z-10 flex flex-col flex-1">
        <header className="border-b border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl sticky top-0 z-50 shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
            <BrandLogo />

            <div className="hidden lg:flex items-center gap-6 font-mono text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
                <Clock className="w-3.5 h-3.5 text-ember-600" />
                <span>IST <strong className="text-slate-800 dark:text-slate-200">{timeState.ist || "00:00:00"}</strong></span>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <span>UTC <strong className="text-slate-800 dark:text-slate-200">{timeState.utc || "00:00:00"}</strong></span>
              </div>

              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <Activity className="w-3.5 h-3.5 text-emerald-600" />
                <span>{facilitiesData.length} facilities loaded</span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
            </div>
          </div>

          <div className="bg-slate-100/90 dark:bg-slate-800/90 border-t border-slate-200/80 dark:border-slate-700/80 py-1.5 px-4 overflow-hidden flex items-center text-xs">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-ember-700 dark:text-ember-400 uppercase tracking-wider flex-shrink-0 mr-3">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              Nearby
            </div>
            <div className="flex items-center gap-8 text-[11px] text-slate-700 dark:text-slate-300 font-mono animate-marquee whitespace-nowrap overflow-x-hidden">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                Police stations, fire stations and hospitals plotted from local records
              </span>
              <span className="text-slate-300 dark:text-slate-600">&bull;</span>
              <span className="flex items-center gap-1.5">
                <Hospital className="w-3 h-3 text-red-600" />
                AIIMS and Safdarjung listed among nearest trauma centers
              </span>
              <span className="text-slate-300 dark:text-slate-600">&bull;</span>
              <span className="flex items-center gap-1.5">
                <Flame className="w-3 h-3 text-orange-600" />
                Fire station response radius covers most of central Delhi
              </span>
              <span className="text-slate-300 dark:text-slate-600">&bull;</span>
              <span className="flex items-center gap-1.5">
                <Zap className="w-3 h-3 text-amber-600" />
                Routes drawn with Leaflet Routing Machine, distance by straight-line fallback
              </span>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 w-full flex-1">
          <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2.5 py-0.5 rounded-md bg-ember-500/10 text-ember-700 dark:text-ember-400 text-xs font-mono font-bold border border-ember-500/30">
                  Delhi NCR
                </span>
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl text-slate-900 dark:text-slate-100 tracking-tight">
                Find the nearest responders
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                Drop a pin anywhere in Delhi NCR and see the closest hospital, police
                station, fire station and relief warehouse, with driving routes and rough ETAs.
              </p>
            </div>

            {/* Summary Stat Badges */}
            <div className="flex items-center divide-x divide-slate-200 dark:divide-slate-700 bg-white/90 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/90 rounded-xl shadow-xs">
              <div className="px-4 py-2 text-center min-w-[84px]">
                <div className="font-mono font-extrabold text-lg text-emerald-600 leading-none">
                  {facilityCounts.Hospital}
                </div>
                <div className="text-[10px] uppercase font-mono text-slate-500 dark:text-slate-400 mt-1 font-semibold">Hospitals</div>
              </div>
              <div className="px-4 py-2 text-center min-w-[84px]">
                <div className="font-mono font-extrabold text-lg text-blue-600 leading-none">{facilityCounts["Police Station"]}</div>
                <div className="text-[10px] uppercase font-mono text-slate-500 dark:text-slate-400 mt-1 font-semibold">Police</div>
              </div>
              <div className="px-4 py-2 text-center min-w-[84px]">
                <div className="font-mono font-extrabold text-lg text-ember-600 leading-none">{facilityCounts["Fire Station"]}</div>
                <div className="text-[10px] uppercase font-mono text-slate-500 dark:text-slate-400 mt-1 font-semibold">Fire</div>
              </div>
            </div>
          </div>

          <DisasterMap />
        </main>

        <footer className="border-t border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md py-6 mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono">
            <div className="flex items-center gap-2">
              <BrandLogo compact />
            </div>

            <div className="flex items-center gap-4 text-[11px]">
              <span>{facilitiesData.length} facilities mapped</span>
              <span className="text-slate-400 dark:text-slate-600">&bull;</span>
              <span>Data current as of last dataset refresh</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
