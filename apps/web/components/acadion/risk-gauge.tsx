"use client";

import * as React from "react";
import { Box } from "@mantine/core";
import { classifyRisk } from "@/lib/risk";
import { getRiskLabel } from "@/lib/labels";
import { useI18n } from "@/components/providers";
import type { RiskLevel } from "@/types/api";

interface RiskGaugeProps {
  probability: number;
  riskLevel?: RiskLevel;
  size?: "sm" | "md" | "lg";
  label?: string;
}

const STROKE_VAR: Record<RiskLevel, string> = {
  low: "var(--acadion-risk-low)",
  medium: "var(--acadion-risk-medium)",
  high: "var(--acadion-risk-high)",
};

export function RiskGauge({
  probability,
  riskLevel,
  size = "md",
  label = "Dropout probability",
}: RiskGaugeProps) {
  const { locale } = useI18n();
  const clamped = Math.max(0, Math.min(1, probability));
  const level = riskLevel ?? classifyRisk(clamped);
  const riskText = getRiskLabel(level, locale);
  const [animatedValue, setAnimatedValue] = React.useState(0);

  React.useEffect(() => {
    const id = requestAnimationFrame(() => setAnimatedValue(clamped));
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  const width = size === "sm" ? 168 : size === "lg" ? 244 : 212;
  const height = Math.round(width * 0.62);
  const strokeWidth = size === "sm" ? 10 : size === "lg" ? 14 : 12;
  const radius = (width - strokeWidth * 2 - 8) / 2;
  const cx = width / 2;
  const cy = height - 20;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - animatedValue);
  const pct = (clamped * 100).toFixed(1);

  return (
    <Box
      role="meter"
      aria-label={`${label}: ${pct}% (${riskText})`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Number(pct)}
      style={{ display: "inline-flex", flexDirection: "column", alignItems: "center" }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ overflow: "visible" }}
      >
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="var(--acadion-border)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={STROKE_VAR[level]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 220ms ease-out, stroke 150ms ease-out" }}
        />
        <text
          x={cx}
          y={cy - (size === "sm" ? 14 : 22)}
          textAnchor="middle"
          fill="var(--acadion-text)"
          style={{
            fontSize: size === "sm" ? 22 : size === "lg" ? 32 : 28,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {pct}%
        </text>
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fill="var(--acadion-text-secondary)"
          style={{ fontSize: 12, fontWeight: 500 }}
        >
          {riskText}
        </text>
        <text
          x={cx - radius}
          y={cy + 16}
          textAnchor="middle"
          fill="var(--acadion-text-secondary)"
          style={{ fontSize: 11, fontVariantNumeric: "tabular-nums" }}
        >
          0%
        </text>
        <text
          x={cx + radius}
          y={cy + 16}
          textAnchor="middle"
          fill="var(--acadion-text-secondary)"
          style={{ fontSize: 11, fontVariantNumeric: "tabular-nums" }}
        >
          100%
        </text>
      </svg>
    </Box>
  );
}
