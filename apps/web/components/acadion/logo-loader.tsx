"use client";

import * as React from "react";
import { Box, Stack, Text } from "@mantine/core";
import { AcadionBrandMark } from "@/components/acadion/brand-mark";

export interface AcadionLogoLoaderProps {
  size?: "xs" | "sm" | "md" | "lg";
  label?: string;
  sublabel?: string;
}

const SIZE_MAP = {
  xs: { outer: 28, mark: 16, pad: 4 },
  sm: { outer: 40, mark: 22, pad: 5 },
  md: { outer: 58, mark: 32, pad: 7 },
  lg: { outer: 78, mark: 44, pad: 9 },
} as const;

/**
 * BoardUI-inspired orbiting light loader housing the official ACADION brand mark.
 * Respects prefers-reduced-motion automatically via CSS.
 */
export function AcadionLogoLoader({
  size = "md",
  label,
  sublabel,
}: AcadionLogoLoaderProps) {
  const dims = SIZE_MAP[size];

  const orb = (
    <Box
      className="bui-logo-loader"
      role="status"
      aria-label={label ?? "Loading"}
      style={{
        width: dims.outer,
        height: dims.outer,
        flexShrink: 0,
      }}
    >
      <Box className="bui-logo-loader-ring" aria-hidden="true" />
      <Box className="bui-logo-loader-ring-inner" aria-hidden="true" />
      <Box
        className="bui-logo-loader-core"
        style={{
          inset: dims.pad,
        }}
      >
        <AcadionBrandMark size={dims.mark} variant="auto" />
      </Box>
    </Box>
  );

  if (!label && !sublabel) {
    return orb;
  }

  return (
    <Stack align="center" gap="xs">
      {orb}
      {label && (
        <Text fz={size === "lg" ? 14 : 12.5} fw={700} c="var(--acadion-text)">
          {label}
        </Text>
      )}
      {sublabel && (
        <Text fz={12} c="var(--acadion-text-secondary)" ta="center" maw={280}>
          {sublabel}
        </Text>
      )}
    </Stack>
  );
}
