"use client";

import { Badge, Box, Group, Text } from "@mantine/core";
import { IconBook2, IconBuildingBank, IconPhoneCall } from "@tabler/icons-react";
import { translateIntervention } from "@/lib/labels";
import { useI18n } from "@/components/providers";

interface InterventionTagProps {
  category: string;
  action?: string;
  priority?: "high" | "medium" | "low";
  compact?: boolean;
}

export function InterventionTag({
  category,
  action,
  priority = "medium",
  compact = false,
}: InterventionTagProps) {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const translated = translateIntervention(category, action, locale);
  const lower = category.toLowerCase();
  const isUrgent = lower.includes("urgent");
  const isFinancial = lower.includes("financial");

  const Icon = isUrgent ? IconPhoneCall : isFinancial ? IconBuildingBank : IconBook2;

  const colors = isUrgent
    ? {
        bg: "var(--acadion-risk-high-bg)",
        text: "var(--acadion-risk-high-text)",
        border: "var(--acadion-risk-high-border)",
      }
    : isFinancial
      ? {
          bg: "var(--acadion-risk-medium-bg)",
          text: "var(--acadion-risk-medium-text)",
          border: "var(--acadion-risk-medium-border)",
        }
      : {
          bg: "var(--acadion-primary-tint)",
          text: "var(--acadion-primary)",
          border: "var(--acadion-border)",
        };

  if (compact) {
    return (
      <Badge
        size="sm"
        variant="light"
        leftSection={<Icon size={12} stroke={1.8} aria-hidden="true" />}
        styles={{
          root: {
            backgroundColor: colors.bg,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            textTransform: "none",
            fontWeight: 500,
          },
        }}
      >
        {translated.category}
      </Badge>
    );
  }

  return (
    <Box
      p="xs"
      style={{
        borderRadius: 6,
        backgroundColor: colors.bg,
        border: `1px solid ${colors.border}`,
        color: colors.text,
      }}
    >
      <Group gap="xs" align="flex-start" wrap="nowrap">
        <Box mt={2}>
          <Icon size={15} stroke={1.8} aria-hidden="true" />
        </Box>
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Group gap={6} align="center">
            <Text fz={12} fw={600} c={colors.text}>
              {translated.category}
            </Text>
            {priority === "high" && (
              <Text
                fz={10}
                fw={600}
                tt="uppercase"
                px={5}
                py={1}
                style={{
                  borderRadius: 4,
                  backgroundColor: "var(--acadion-surface)",
                  color: colors.text,
                }}
              >
                {isAr ? "أولوية" : "Priority"}
              </Text>
            )}
          </Group>
          {translated.action && (
            <Text fz={12} lh="16px" c={colors.text} mt={2} style={{ opacity: 0.92 }}>
              {translated.action}
            </Text>
          )}
        </Box>
      </Group>
    </Box>
  );
}
