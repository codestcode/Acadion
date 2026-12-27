"use client";

import * as React from "react";
import { Badge, Box, Card, Group, Progress, Stack, Text } from "@mantine/core";
import { animate, useReducedMotion } from "motion/react";

export interface AnimatedStatCardProps {
  label: string;
  value: number | null;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  fallbackText?: string;
  badgeText?: string;
  badgeColor?: string;
  subtext: string;
  icon?: React.ReactNode;
  accent?: "petrol" | "danger" | "amber" | "neutral";
  progressValue?: number;
  progressColor?: string;
}

export function AnimatedStatCard({
  label,
  value,
  decimals = 0,
  suffix = "",
  prefix = "",
  fallbackText = "—",
  badgeText,
  badgeColor = "teal",
  subtext,
  icon,
  accent = "neutral",
  progressValue,
  progressColor = "teal",
}: AnimatedStatCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = React.useState<number>(value ?? 0);

  React.useEffect(() => {
    if (value === null || Number.isNaN(value)) return;
    if (prefersReducedMotion) {
      setDisplayValue(value);
      return;
    }
    const controls = animate(0, value, {
      duration: 0.65,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplayValue(latest),
    });
    return () => controls.stop();
  }, [value, prefersReducedMotion]);

  const formatted = React.useMemo(() => {
    if (value === null || Number.isNaN(value)) return fallbackText;
    const rounded =
      decimals > 0
        ? displayValue.toFixed(decimals)
        : Math.round(displayValue).toLocaleString();
    return `${prefix}${rounded}${suffix}`;
  }, [value, displayValue, decimals, prefix, suffix, fallbackText]);

  const isPetrolHero = accent === "petrol";
  const topBarColor =
    accent === "danger"
      ? "var(--acadion-risk-high)"
      : accent === "amber"
        ? "var(--acadion-risk-medium)"
        : "var(--acadion-primary)";

  return (
    <Card
      h="100%"
      p={20}
      className={isPetrolHero ? "hd-hero-slab" : "bui-card-chamfer acadion-kpi-card"}
      style={{
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {!isPetrolHero && (
        <Box
          style={{
            position: "absolute",
            top: 0,
            insetInlineStart: 18,
            width: 56,
            height: 3,
            borderRadius: "0 0 6px 6px",
            backgroundColor: topBarColor,
            boxShadow: `0 2px 10px ${topBarColor}`,
            opacity: accent === "neutral" ? 0.55 : 0.95,
          }}
        />
      )}

      <Stack gap="sm" justify="space-between" h="100%">
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
          <Text
            fz={12.5}
            fw={600}
            c={isPetrolHero ? "#C5E0E1" : "var(--acadion-text-secondary)"}
            lh={1.3}
          >
            {label}
          </Text>
          {icon && (
            <Box
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                backgroundColor: isPetrolHero
                  ? "rgba(255, 255, 255, 0.12)"
                  : "var(--acadion-surface-subtle)",
                border: isPetrolHero
                  ? "1px solid rgba(255, 255, 255, 0.16)"
                  : "1px solid var(--acadion-border)",
                color: isPetrolHero ? "#E2F5F6" : "var(--acadion-primary)",
              }}
            >
              {icon}
            </Box>
          )}
        </Group>

        <Box>
          <Group gap="xs" align="baseline" wrap="wrap">
            <Text
              fz={32}
              fw={800}
              lh={1.1}
              c={isPetrolHero ? "#FFFFFF" : "var(--acadion-text)"}
              className="tabular-nums"
              style={{ letterSpacing: "-0.03em" }}
            >
              {formatted}
            </Text>
            {badgeText && (
              <Badge
                size="xs"
                radius="sm"
                variant={isPetrolHero ? "filled" : "light"}
                color={badgeColor}
                style={
                  isPetrolHero
                    ? {
                        backgroundColor: "rgba(169, 240, 200, 0.22)",
                        color: "#C6F7DC",
                        border: "1px solid rgba(169, 240, 200, 0.32)",
                      }
                    : undefined
                }
              >
                {badgeText}
              </Badge>
            )}
          </Group>

          <Text
            fz={12}
            c={isPetrolHero ? "#C5E0E1" : "var(--acadion-text-secondary)"}
            mt={6}
            lh={1.35}
          >
            {subtext}
          </Text>

          {typeof progressValue === "number" && (
            <Progress
              mt={10}
              size={5}
              radius="xl"
              value={Math.max(0, Math.min(100, progressValue))}
              color={isPetrolHero ? "teal.3" : progressColor}
              style={
                isPetrolHero
                  ? { backgroundColor: "rgba(255, 255, 255, 0.16)" }
                  : undefined
              }
            />
          )}
        </Box>
      </Stack>
    </Card>
  );
}
