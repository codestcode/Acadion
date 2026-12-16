"use client";

import * as React from "react";
import { Box, Card, Group, Text } from "@mantine/core";
import { Sparkline } from "@mantine/charts";

export interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  delta?: string;
  deltaTone?: "positive" | "negative" | "neutral" | "brand";
  subtitle?: React.ReactNode;
  icon: React.ReactNode;
  iconBg?: string;
  iconColor?: string;
  sparklineData?: number[];
  sparklineColor?: string;
  highlightDanger?: boolean;
  presentationMode?: boolean;
}

const DELTA_COLORS: Record<NonNullable<KpiCardProps["deltaTone"]>, { bg: string; color: string; border: string }> = {
  positive: {
    bg: "var(--acadion-risk-low-bg)",
    color: "var(--acadion-risk-low-text)",
    border: "var(--acadion-risk-low-border)",
  },
  negative: {
    bg: "var(--acadion-risk-high-bg)",
    color: "var(--acadion-risk-high-text)",
    border: "var(--acadion-risk-high-border)",
  },
  brand: {
    bg: "var(--acadion-primary-tint)",
    color: "var(--acadion-primary)",
    border: "rgba(91, 132, 255, 0.28)",
  },
  neutral: {
    bg: "var(--acadion-surface-subtle)",
    color: "var(--acadion-text-secondary)",
    border: "var(--acadion-border)",
  },
};

/**
 * 21st.dev-inspired frosted glass KPI tile (combining glassy-dashboard specular rims
 * and app-dashboard-shell KPI sparkline & delta pills).
 */
export function KpiCard({
  label,
  value,
  delta,
  deltaTone = "neutral",
  subtitle,
  icon,
  iconBg = "var(--acadion-primary)",
  iconColor = "#FFFFFF",
  sparklineData,
  sparklineColor = "var(--acadion-chart-secondary)",
  highlightDanger = false,
  presentationMode = false,
}: KpiCardProps) {
  const deltaStyle = DELTA_COLORS[deltaTone];

  return (
    <Card
      className={highlightDanger ? "acadion-kpi-card acadion-hero-card" : "acadion-kpi-card"}
      data-tint={highlightDanger ? "high" : undefined}
      style={{
        borderColor: highlightDanger ? "var(--acadion-risk-high-border)" : undefined,
      }}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <Box style={{ minWidth: 0, flex: 1 }}>
          <Text fz={12} fw={500} c="var(--acadion-text-secondary)" style={{ letterSpacing: "0.01em" }}>
            {label}
          </Text>

          <Group gap={8} align="baseline" mt={6} wrap="nowrap">
            <Text
              fz={presentationMode ? 36 : 30}
              fw={700}
              lh={1.1}
              className="tabular-nums"
              style={{
                fontFamily: "var(--font-display), var(--font-inter), sans-serif",
                letterSpacing: "-0.03em",
              }}
            >
              {value}
            </Text>

            {delta && (
              <Box
                px={7}
                py={2}
                style={{
                  borderRadius: 999,
                  backgroundColor: deltaStyle.bg,
                  color: deltaStyle.color,
                  border: `1px solid ${deltaStyle.border}`,
                  fontSize: 11,
                  fontWeight: 600,
                  lineHeight: 1.3,
                  whiteSpace: "nowrap",
                }}
                className="tabular-nums"
              >
                {delta}
              </Box>
            )}
          </Group>

          <Group justify="space-between" align="center" mt={10} gap="xs" wrap="nowrap">
            {subtitle ? (
              <Text fz={12} c="var(--acadion-text-secondary)" className="tabular-nums" truncate>
                {subtitle}
              </Text>
            ) : (
              <Box />
            )}
            {sparklineData && sparklineData.length >= 2 && (
              <Sparkline
                w={56}
                h={20}
                data={sparklineData}
                color={sparklineColor}
                fillOpacity={0.18}
                strokeWidth={2}
                curveType="monotone"
              />
            )}
          </Group>
        </Box>

        <Box
          w={40}
          h={40}
          style={{
            borderRadius: 10,
            background: iconBg,
            color: iconColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.28), 0 6px 16px -6px rgba(15, 23, 42, 0.45)",
          }}
        >
          {icon}
        </Box>
      </Group>
    </Card>
  );
}
