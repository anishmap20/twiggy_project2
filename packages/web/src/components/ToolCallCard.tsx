import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type { ToolCallRecord } from "../types";

export function ToolCallCard({ call }: { call: ToolCallRecord }) {
  const [open, setOpen] = useState(false);

  const badge = (() => {
    if (call.status === "running") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#e6e4dd]">
          <Loader2 className="h-3 w-3 animate-spin text-[#ff7a00]" />
          calling MCP
        </span>
      );
    }
    if (call.safety === "BLOCKED") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300 border border-red-500/30">
          <ShieldAlert className="h-3 w-3" />
          BLOCKED
        </span>
      );
    }
    if (call.safety === "WARN") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 border border-amber-500/30">
          <AlertTriangle className="h-3 w-3" />
          WARN
        </span>
      );
    }
    if (call.safety === "SAFE") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/25">
          <CheckCircle2 className="h-3 w-3" />
          SAFE
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#c5c2ba]">
        OK
      </span>
    );
  })();

  const borderTone =
    call.safety === "BLOCKED"
      ? "border-red-500/35 bg-red-950/20"
      : call.safety === "WARN"
        ? "border-amber-500/30 bg-amber-950/15"
        : "border-white/10 bg-[#181816]";

  return (
    <div className={`rounded-xl border ${borderTone} overflow-hidden transition-colors`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#9b9890] shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#9b9890] shrink-0" />
          )}
          <Wrench className="h-3.5 w-3.5 text-[#ff7a00] shrink-0" />
          <span className="font-mono text-[12px] font-medium text-[#f5f4f0] truncate">
            {call.name}
          </span>
          {call.latencyMs !== undefined && (
            <span className="font-mono text-[10px] text-[#8d8a82] shrink-0">
              {call.latencyMs}ms
            </span>
          )}
        </div>
        {badge}
      </button>

      {open && (
        <div className="border-t border-white/10 px-3 py-2.5 space-y-2 text-[11px] font-mono bg-black/25">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#8d8a82] mb-1">
              Arguments
            </div>
            <pre className="overflow-x-auto text-[#ffd0a6] whitespace-pre-wrap break-all">
              {JSON.stringify(call.args, null, 2)}
            </pre>
          </div>
          {call.result !== undefined && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8d8a82] mb-1">
                MCP Response
              </div>
              <pre
                className={`max-h-56 overflow-auto whitespace-pre-wrap break-all ${
                  call.isError ? "text-red-300" : "text-[#c8e6c9]"
                }`}
              >
                {JSON.stringify(call.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
