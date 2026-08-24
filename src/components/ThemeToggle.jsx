import { Sun, Moon } from "lucide-react";

export default function ThemeToggle({ isDark, onToggle }) {
  return (
    <button
      onClick={onToggle}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-medium transition border ${
        isDark
          ? "bg-slate-800 border-slate-600 text-amber-300 shadow-xs"
          : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900"
      }`}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {isDark ? (
        <>
          <Moon className="w-3.5 h-3.5 text-amber-300" />
          <span className="hidden sm:inline">Dark</span>
        </>
      ) : (
        <>
          <Sun className="w-3.5 h-3.5 text-ember-600" />
          <span className="hidden sm:inline">Light</span>
        </>
      )}
    </button>
  );
}
