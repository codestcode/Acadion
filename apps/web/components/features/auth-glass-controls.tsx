"use client";

import * as React from "react";
import {
  Button,
  Group,
  Popover,
  SegmentedControl,
  Slider,
  Stack,
  Text,
} from "@mantine/core";
import { IconAdjustments, IconRotateClockwise } from "@tabler/icons-react";
import { useI18n } from "@/components/providers";

export interface AuthGlassPrefs {
  /** Surface opacity percentage (24..88). */
  opacity: number;
  /** Backdrop blur in pixels (8..32). */
  blur: number;
}

const STORAGE_KEY = "acadion_auth_glass_v2";

export const DEFAULT_AUTH_GLASS: AuthGlassPrefs = {
  opacity: 48,
  blur: 22,
};

const PRESETS: Record<string, AuthGlassPrefs> = {
  crystal: { opacity: 30, blur: 26 },
  frosted: { opacity: 48, blur: 22 },
  solid: { opacity: 82, blur: 12 },
};

export function useAuthGlassPrefs() {
  const [prefs, setPrefs] = React.useState<AuthGlassPrefs>(DEFAULT_AUTH_GLASS);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AuthGlassPrefs>;
      setPrefs({
        opacity:
          typeof parsed.opacity === "number"
            ? Math.min(88, Math.max(8, Math.round(parsed.opacity)))
            : DEFAULT_AUTH_GLASS.opacity,
        blur:
          typeof parsed.blur === "number"
            ? Math.min(40, Math.max(8, Math.round(parsed.blur)))
            : DEFAULT_AUTH_GLASS.blur,
      });
    } catch {
      // Ignore malformed storage
    }
  }, []);

  const update = React.useCallback((next: AuthGlassPrefs) => {
    setPrefs(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  return { prefs, setPrefs: update };
}

export function buildAuthGlassStyle(
  prefs: AuthGlassPrefs,
  isDark: boolean
): React.CSSProperties {
  const alpha = Math.min(0.88, Math.max(0.18, prefs.opacity / 100));
  const inputAlpha = Math.min(0.92, alpha + 0.14);

  return {
    ["--auth-glass-bg" as string]: isDark
      ? `rgba(11, 18, 20, ${alpha.toFixed(2)})`
      : `rgba(255, 255, 255, ${alpha.toFixed(2)})`,
    ["--auth-glass-blur" as string]: `${prefs.blur}px`,
    ["--auth-glass-border" as string]: isDark
      ? "rgba(255, 255, 255, 0.18)"
      : "rgba(15, 23, 42, 0.14)",
    ["--auth-glass-sheen" as string]: isDark
      ? "rgba(255, 255, 255, 0.12)"
      : "rgba(255, 255, 255, 0.55)",
    ["--auth-glass-tint" as string]: isDark
      ? "rgba(56, 163, 168, 0.1)"
      : "rgba(17, 105, 115, 0.06)",
    ["--auth-glass-shadow" as string]: isDark
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.2), inset 0 -1px 0 rgba(0, 0, 0, 0.25), 0 24px 56px -18px rgba(0, 0, 0, 0.65)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(15, 23, 42, 0.05), 0 22px 50px -18px rgba(10, 35, 40, 0.22)",
    ["--auth-glass-input-bg" as string]: isDark
      ? `rgba(12, 20, 22, ${inputAlpha.toFixed(2)})`
      : `rgba(255, 255, 255, ${inputAlpha.toFixed(2)})`,
    ["--auth-glass-input-border" as string]: isDark
      ? "rgba(255, 255, 255, 0.16)"
      : "rgba(15, 23, 42, 0.15)",
  };
}

export function AuthGlassControls({
  prefs,
  onChange,
  isDark,
}: {
  prefs: AuthGlassPrefs;
  onChange: (next: AuthGlassPrefs) => void;
  isDark: boolean;
}) {
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const activePreset =
    prefs.opacity <= 36
      ? "crystal"
      : prefs.opacity >= 72
        ? "solid"
        : "frosted";

  return (
    <Popover position="bottom-end" width={260} shadow="md" radius="md">
      <Popover.Target>
        <Button
          variant="default"
          size="xs"
          leftSection={<IconAdjustments size={14} />}
          style={{
            backdropFilter: "blur(10px)",
            backgroundColor: isDark
              ? "rgba(14, 22, 24, 0.65)"
              : "rgba(255, 255, 255, 0.78)",
          }}
        >
          {isAr ? "تأثير الزجاج" : "Glass"}
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="sm">
        <Stack gap="sm">
          <Group justify="space-between" align="center">
            <Text fz={12.5} fw={700}>
              {isAr ? "ضبط زجاج البطاقة" : "Card glass effect"}
            </Text>
            <Button
              variant="subtle"
              size="compact-xs"
              leftSection={<IconRotateClockwise size={12} />}
              onClick={() => onChange(DEFAULT_AUTH_GLASS)}
            >
              {isAr ? "إعادة ضبط" : "Reset"}
            </Button>
          </Group>

          <SegmentedControl
            size="xs"
            fullWidth
            value={activePreset}
            onChange={(val) => {
              const preset = PRESETS[val];
              if (preset) onChange(preset);
            }}
            data={[
              { value: "crystal", label: isAr ? "شفاف" : "Crystal" },
              { value: "frosted", label: isAr ? "زجاجي" : "Frosted" },
              { value: "solid", label: isAr ? "واضح" : "Solid" },
            ]}
          />

          <Stack gap={4}>
            <Group justify="space-between">
              <Text fz={11.5} c="var(--acadion-text-secondary)">
                {isAr ? "الكثافة" : "Opacity"}
              </Text>
              <Text fz={11.5} fw={600}>
                {prefs.opacity}%
              </Text>
            </Group>
            <Slider
              size="xs"
              min={8}
              max={88}
              step={2}
              value={prefs.opacity}
              onChange={(opacity) => onChange({ ...prefs, opacity })}
              label={null}
            />
          </Stack>

          <Stack gap={4}>
            <Group justify="space-between">
              <Text fz={11.5} c="var(--acadion-text-secondary)">
                {isAr ? "الضبابية" : "Backdrop blur"}
              </Text>
              <Text fz={11.5} fw={600}>
                {prefs.blur}px
              </Text>
            </Group>
            <Slider
              size="xs"
              min={8}
              max={40}
              step={1}
              value={prefs.blur}
              onChange={(blur) => onChange({ ...prefs, blur })}
              label={null}
            />
          </Stack>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
