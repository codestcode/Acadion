"use client";

import * as React from "react";
import { Image, useComputedColorScheme } from "@mantine/core";

interface AcadionBrandMarkProps {
  size?: number;
  /** "dark" always uses the dark charcoal app icon (ideal for dark sidebar); "auto" adapts to light/dark theme */
  variant?: "dark" | "auto";
}

export function AcadionBrandMark({ size = 30, variant = "auto" }: AcadionBrandMarkProps) {
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });
  const src =
    variant === "dark" || computedColorScheme === "dark"
      ? "/brand/app-icon-dark.png"
      : "/brand/app-icon-light.png";

  return (
    <Image
      src={src}
      alt="ACADION"
      w={size}
      h={size}
      radius={Math.round(size * 0.24)}
      fit="contain"
      style={{ flexShrink: 0, display: "block" }}
    />
  );
}
