"use client";

import { Badge } from "@mantine/core";
import { IconAlertOctagon, IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react";
import { getRiskLabel } from "@/lib/labels";
import { useI18n } from "@/components/providers";
import type { RiskLevel } from "@/types/api";

interface RiskBadgeProps {
  level: RiskLevel;
  probability?: number;
  size?: "sm" | "md" | "lg";
}

const STYLE_MAP: Record<RiskLevel, { bg: string; color: string; border: string }> = {
  low: {
    bg: "var(--acadion-risk-low-bg)",
    color: "var(--acadion-risk-low-text)",
    border: "var(--acadion-risk-low-border)",
  },
  medium: {
    bg: "var(--acadion-risk-medium-bg)",
    color: "var(--acadion-risk-medium-text)",
    border: "var(--acadion-risk-medium-border)",
  },
  high: {
    bg: "var(--acadion-risk-high-bg)",
    color: "var(--acadion-risk-high-text)",
    border: "var(--acadion-risk-high-border)",
  },
};

const ICON_MAP: Record<RiskLevel, typeof IconCircleCheck> = {
  low: IconCircleCheck,
  medium: IconAlertTriangle,
  high: IconAlertOctagon,
};

export function RiskBadge({ level, probability, size = "md" }: RiskBadgeProps) {
  const { locale } = useI18n();
  const Icon = ICON_MAP[level];
  const palette = STYLE_MAP[level];
  const label = getRiskLabel(level, locale);

  return (
    <Badge
      size={size}
      variant="light"
      leftSection={<Icon size={14} stroke={1.8} aria-hidden="true" />}
      styles={{
        root: {
          backgroundColor: palette.bg,
          color: palette.color,
          border: `1px solid ${palette.border}`,
          textTransform: "none",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
        },
      }}
      aria-label={
        probability !== undefined
          ? `${label} (${(probability * 100).toFixed(1)}%)`
          : label
      }
    >
      {label}
      {probability !== undefined ? ` · ${(probability * 100).toFixed(1)}%` : ""}
    </Badge>
  );
}
