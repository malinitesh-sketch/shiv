"use client";

import React from "react";
import { cn } from "@/lib/utils";

export type MonkeyState =
  | "welcome"
  | "idle"
  | "talking"
  | "thinking"
  | "listening"
  | "happy"
  | "working"
  | "completed"
  | "sleeping";

const POSE_SRC: Record<MonkeyState, string> = {
  welcome: "/monkey/welcome.png",
  idle: "/monkey/idle.png",
  talking: "/monkey/happy.png",
  thinking: "/monkey/thinking.png",
  listening: "/monkey/welcome.png",
  happy: "/monkey/happy.png",
  working: "/monkey/working.png",
  completed: "/monkey/happy.png",
  sleeping: "/monkey/sleeping.png",
};

const AURA_STYLES: Record<MonkeyState, string> = {
  welcome: "ring-amber-400/55 bg-gradient-to-b from-amber-500/20 to-orange-500/10",
  idle: "ring-indigo-400/35 bg-gradient-to-b from-indigo-500/15 to-amber-500/10",
  talking: "ring-emerald-400/60 bg-gradient-to-b from-emerald-500/20 to-indigo-500/10",
  thinking: "ring-violet-400/65 bg-gradient-to-b from-violet-500/25 to-indigo-500/15",
  listening: "ring-rose-400/65 bg-gradient-to-b from-rose-500/20 to-amber-500/10",
  happy: "ring-amber-400/75 bg-gradient-to-b from-amber-400/25 to-emerald-500/15",
  working: "ring-sky-400/55 bg-gradient-to-b from-sky-500/20 to-indigo-500/10",
  completed: "ring-emerald-400/80 bg-gradient-to-b from-emerald-500/25 to-amber-400/15",
  sleeping: "ring-slate-400/45 bg-gradient-to-b from-slate-500/20 to-indigo-950/25",
};

const SIZE_CLASSES = {
  xs: "h-9 w-9",
  sm: "h-11 w-11",
  md: "h-16 w-16",
  lg: "h-24 w-24",
};

export function ShivMonkey({
  state = "idle",
  size = "md",
  portraitCrop = false,
  className,
  showBadge = true,
  onClick,
  title,
}: {
  state?: MonkeyState;
  size?: "xs" | "sm" | "md" | "lg";
  portraitCrop?: boolean;
  className?: string;
  showBadge?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const animClass = `monkey-anim-${state}`;
  const zoomPortrait = portraitCrop || size === "xs" || size === "sm";

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") onClick();
            }
          : undefined
      }
      title={title || `SHIV (${state})`}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full ring-2 shadow-md transition-all",
        zoomPortrait ? "overflow-hidden p-0.5" : "p-1",
        SIZE_CLASSES[size],
        AURA_STYLES[state],
        onClick && "cursor-pointer hover:scale-105 active:scale-95",
        className
      )}
    >
      {/* Listening pulse ring */}
      {state === "listening" && (
        <span className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-rose-400/70 animate-ping" />
      )}

      {/* Monkey sprite crop */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={POSE_SRC[state]}
        alt={`SHIV monkey (${state})`}
        draggable={false}
        className={cn(
          "select-none drop-shadow-sm",
          zoomPortrait
            ? "h-[145%] w-[145%] translate-y-[14%] object-cover object-top"
            : "h-full w-full object-contain",
          animClass
        )}
      />

      {/* Status indicators (anchored cleanly inside/near border without overlapping neighbors) */}
      {showBadge && state === "thinking" && (
        <span className="pointer-events-none absolute bottom-0 right-0 rounded-full bg-violet-600 px-1 text-[8px] font-bold leading-tight text-white shadow">
          ...
        </span>
      )}
      {showBadge && (state === "happy" || state === "completed") && (
        <span className="pointer-events-none absolute bottom-0 right-0 rounded-full bg-emerald-500 px-1 text-[9px] font-bold leading-tight text-white shadow">
          ✨
        </span>
      )}
      {showBadge && state === "sleeping" && (
        <span className="pointer-events-none absolute bottom-0 right-0 rounded-full bg-slate-700 px-1 text-[7px] font-bold leading-tight text-slate-200 shadow">
          Zzz
        </span>
      )}
    </div>
  );
}
