import React from "react";
import { motion } from "framer-motion";
import type { Ball, ExtraType } from "../types/api";

export const LeatherBallEmblem: React.FC<{ size?: "sm" | "md" | "lg" }> = ({ size = "md" }) => {
  const dim = size === "sm" ? "w-8 h-8" : size === "lg" ? "w-14 h-14" : "w-10 h-10";
  return (
    <div className={`leather-ball ${dim} rounded-full flex items-center justify-center shrink-0 relative overflow-hidden`}>
      <svg viewBox="0 0 44 44" className="w-full h-full" fill="none">
        <path
          d="M12 6 C22 16, 22 28, 12 38"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeDasharray="2.4 2"
          strokeLinecap="round"
          opacity="0.95"
        />
        <path
          d="M16 5 C26 16, 26 28, 16 39"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeDasharray="2.4 2"
          strokeLinecap="round"
          opacity="0.95"
        />
      </svg>
    </div>
  );
};

export const SeamDivider: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex items-center gap-3 my-2">
    <div className="h-[2px] flex-1 bg-gradient-to-r from-transparent via-leather-red/60 to-[#5CE13D]/60" />
    {label ? (
      <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#166B18] bg-[#E7FDE2] border border-[#8CE279] px-3.5 py-1 rounded-full shadow-sm">
        {label}
      </span>
    ) : (
      <svg width="64" height="14" viewBox="0 0 64 14" fill="none" className="shrink-0">
        <path d="M2 4 H62" stroke="#EA333B" strokeWidth="1.4" strokeDasharray="4 3" strokeLinecap="round" opacity="0.8" />
        <path d="M2 10 H62" stroke="#EA333B" strokeWidth="1.4" strokeDasharray="4 3" strokeLinecap="round" opacity="0.8" />
      </svg>
    )}
    <div className="h-[2px] flex-1 bg-gradient-to-l from-transparent via-leather-red/60 to-[#5CE13D]/60" />
  </div>
);

export const LiveBeacon: React.FC<{ label?: string }> = ({ label = "LIVE" }) => (
  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-100 border border-red-300 text-[11px] font-extrabold uppercase tracking-wider text-[#B71C1C]">
    <span className="w-2 h-2 rounded-full bg-[#D92D34] animate-pulse" />
    {label}
  </span>
);

export const AnimatedScore: React.FC<{
  runs: number;
  wickets: number;
  overs: string;
  size?: "md" | "lg";
}> = ({ runs, wickets, overs, size = "lg" }) => {
  const scoreCls = size === "lg" ? "text-4xl sm:text-5xl font-black" : "text-2xl sm:text-3xl font-extrabold";
  const overCls = size === "lg" ? "text-lg sm:text-xl font-bold" : "text-sm font-semibold";
  return (
    <div className="flex items-baseline gap-2.5 tabular">
      <motion.span
        key={`${runs}-${wickets}`}
        initial={{ scale: 1.12, color: "#D92D34" }}
        animate={{ scale: 1, color: "#11311E" }}
        transition={{ type: "spring", stiffness: 360, damping: 22 }}
        className={`${scoreCls} tracking-tight`}
      >
        {runs}/{wickets}
      </motion.span>
      <span className={`${overCls} text-[#1B6B32]`}>({overs} ov)</span>
    </div>
  );
};

export function formatBallBadge(ball: {
  batsmen_runs?: number;
  runs?: number;
  extra_type?: ExtraType | string | null;
  extra_runs?: number;
  is_wicket?: boolean;
}) {
  if (ball.is_wicket) return { label: "W", variant: "wicket" as const };
  const r = ball.batsmen_runs ?? ball.runs ?? 0;
  if (ball.extra_type === "WIDE") return { label: r > 0 ? `WD+${r}` : "WD", variant: "extra" as const };
  if (ball.extra_type === "NOBALL") return { label: r > 0 ? `NB+${r}` : "NB", variant: "extra" as const };
  if (ball.extra_type === "BYE") return { label: `B${ball.extra_runs ?? r}`, variant: "extra" as const };
  if (ball.extra_type === "LEGBYE") return { label: `LB${ball.extra_runs ?? r}`, variant: "extra" as const };
  if (ball.extra_type === "PENALTY") return { label: `P${ball.extra_runs ?? r}`, variant: "extra" as const };
  if (r === 4) return { label: "4", variant: "four" as const };
  if (r === 6) return { label: "6", variant: "six" as const };
  return { label: String(r), variant: r === 0 ? ("dot" as const) : ("run" as const) };
}

export const BallPill: React.FC<{ ball: Partial<Ball> & { runs?: number } }> = ({ ball }) => {
  const { label, variant } = formatBallBadge(ball);
  const styles: Record<typeof variant, string> = {
    wicket: "leather-ball border-red-700 text-white",
    six: "bg-[#0EA5E9] border-sky-600 text-white",
    four: "parrot-btn border-[#32A81D] text-white",
    extra: "bg-[#EFE0BF] border-[#C9A66B] text-[#4A2E14]",
    run: "bg-white border-[#9CE889] text-[#11311E]",
    dot: "bg-[#EBFFE8] border-[#BCEEB0] text-[#357332]",
  };

  return (
    <motion.span
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 20 }}
      className={`min-w-[2.25rem] h-9 px-2 rounded-full border inline-flex items-center justify-center text-xs font-extrabold tabular shadow-sm ${styles[variant]}`}
    >
      {label}
    </motion.span>
  );
};

export const GroundLoader: React.FC<{ message?: string }> = ({ message = "Preparing the pitch..." }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-4">
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 1.4, ease: "linear" }}
    >
      <LeatherBallEmblem size="lg" />
    </motion.div>
    <p className="text-sm font-semibold text-[#1B6B32] tracking-wide">{message}</p>
  </div>
);
