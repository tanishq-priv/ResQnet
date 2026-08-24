import resqnetLogo from "../assets/resqnet-logo.png";

export default function BrandLogo({ compact = false }) {
  return (
    <div className="flex items-center gap-3.5 group cursor-default select-none">
      <div className="relative flex items-center justify-center">
        <div className="relative h-11 w-11 rounded-xl bg-gradient-to-b from-white to-slate-100 dark:from-slate-700 dark:to-slate-800 border border-slate-200/90 dark:border-slate-600/90 p-1 shadow-md flex items-center justify-center overflow-hidden">
          <img
            src={resqnetLogo}
            alt="ResQnet"
            className="h-full w-full object-contain rounded-lg"
          />
        </div>
      </div>

      <div>
        <span className="font-display font-extrabold text-xl tracking-tight text-slate-900 dark:text-slate-100">
          ResQnet
        </span>
        {!compact && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Nearest responder finder &middot; Delhi NCR
          </div>
        )}
      </div>
    </div>
  );
}
