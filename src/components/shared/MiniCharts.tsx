"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export interface MiniSparklineProps {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Compact theme-matched SVG sparkline with soft area gradient.
 * Zero extra dependencies, crisp at any DPR, safe with empty or constant arrays.
 */
export function MiniSparkline({
  values,
  color = "#10b981",
  width = 88,
  height = 26,
  className,
  ariaLabel = "Trend sparkline",
}: MiniSparklineProps) {
  const gradId = useId();
  const safeValues = values.length > 0 ? values : [0, 0];
  const max = Math.max(...safeValues, 1);
  const min = Math.min(...safeValues, 0);
  const range = Math.max(max - min, 1);

  const padX = 2;
  const padY = 3;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = safeValues.map((v, idx) => {
    const x =
      safeValues.length === 1
        ? padX + innerW / 2
        : padX + (idx / (safeValues.length - 1)) * innerW;
    const y = padY + innerH - ((v - min) / range) * innerH;
    return { x, y };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    height - padY
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("shrink-0 overflow-visible", className)}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0.0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface MiniMetricBarProps {
  /** Normalized ratio 0..100 */
  percent: number;
  colorClass?: string;
  className?: string;
}

export function MiniMetricBar({
  percent,
  colorClass = "bg-emerald-500",
  className,
}: MiniMetricBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <div
      className={cn(
        "h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800",
        className,
      )}
    >
      <div
        className={cn("h-full rounded-full transition-all duration-300", colorClass)}
        style={{ width: `${Math.max(clamped > 0 ? 4 : 0, clamped)}%` }}
      />
    </div>
  );
}

export interface TrafficSourceEntry {
  source: string;
  label: string;
  views: number;
  watchTimeMin: number;
  sharePct: number;
}

export function TrafficSourcesMiniList({
  sources,
  emptyLabel = "Processing traffic sources...",
}: {
  sources: TrafficSourceEntry[];
  emptyLabel?: string;
}) {
  if (!sources || sources.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">{emptyLabel}</p>
    );
  }

  const barColors = [
    "bg-emerald-500",
    "bg-sky-500",
    "bg-amber-500",
    "bg-violet-500",
    "bg-rose-500",
    "bg-zinc-500",
  ];

  return (
    <div className="space-y-2.5">
      {sources.slice(0, 6).map((src, idx) => (
        <div key={src.source} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
              {src.label}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              {src.views.toLocaleString()} ({src.sharePct.toFixed(1)}%)
            </span>
          </div>
          <MiniMetricBar
            percent={src.sharePct}
            colorClass={barColors[idx % barColors.length]}
          />
        </div>
      ))}
    </div>
  );
}
