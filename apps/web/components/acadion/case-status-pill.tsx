"use client";

import { Badge } from "@mantine/core";
import {
  IconCircle,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconMailCheck,
} from "@tabler/icons-react";
import { getCaseStatusLabel } from "@/lib/labels";
import { useI18n } from "@/components/providers";
import type { CaseStatus } from "@/types/api";

const STATUS_STYLE: Record<
  CaseStatus,
  { bg: string; color: string; border: string; icon: typeof IconCircle }
> = {
  new: {
    bg: "var(--acadion-surface-subtle)",
    color: "var(--acadion-text)",
    border: "var(--acadion-border)",
    icon: IconCircle,
  },
  contacted: {
    bg: "var(--acadion-primary-tint)",
    color: "var(--acadion-primary)",
    border: "var(--acadion-border)",
    icon: IconMailCheck,
  },
  in_progress: {
    bg: "var(--acadion-risk-medium-bg)",
    color: "var(--acadion-risk-medium-text)",
    border: "var(--acadion-risk-medium-border)",
    icon: IconClock,
  },
  resolved: {
    bg: "var(--acadion-risk-low-bg)",
    color: "var(--acadion-risk-low-text)",
    border: "var(--acadion-risk-low-border)",
    icon: IconCircleCheck,
  },
  dropped_out: {
    bg: "var(--acadion-risk-high-bg)",
    color: "var(--acadion-risk-high-text)",
    border: "var(--acadion-risk-high-border)",
    icon: IconCircleX,
  },
};

export function CaseStatusPill({ status }: { status: CaseStatus }) {
  const { locale } = useI18n();
  const cfg = STATUS_STYLE[status];
  const Icon = cfg.icon;
  return (
    <Badge
      size="sm"
      variant="light"
      leftSection={<Icon size={12} stroke={1.8} aria-hidden="true" />}
      styles={{
        root: {
          backgroundColor: cfg.bg,
          color: cfg.color,
          border: `1px solid ${cfg.border}`,
          textTransform: "none",
          fontWeight: 500,
        },
      }}
    >
      {getCaseStatusLabel(status, locale)}
    </Badge>
  );
}
