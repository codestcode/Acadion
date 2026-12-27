"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Group,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconBriefcase,
  IconClockExclamation,
  IconShieldCheck,
} from "@tabler/icons-react";
import { getCourseLabel } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { useI18n, useUiPrefs } from "@/components/providers";
import type { CaseRead, StudentListItem } from "@/types/api";

interface ImportantAlertsCardProps {
  priorityStudents: StudentListItem[];
  overdueCases: CaseRead[];
  canWrite: boolean;
  onOpenCase: (studentId: string) => void;
}

type AlertFilter = "all" | "risk" | "overdue";

interface AlertRow {
  id: string;
  kind: "overdue" | "risk";
  studentId: string;
  externalId: string;
  course: number;
  subtitle: string;
  metricLabel: string;
  severity: "high" | "medium";
  hasActiveCase: boolean;
}

export function ImportantAlertsCard({
  priorityStudents,
  overdueCases,
  canWrite,
  onOpenCase,
}: ImportantAlertsCardProps) {
  const router = useRouter();
  const { maskIds } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const [filter, setFilter] = React.useState<AlertFilter>("all");

  const rows = React.useMemo<AlertRow[]>(() => {
    const overdueRows: AlertRow[] = overdueCases.slice(0, 8).map((c) => ({
      id: `case-${c.id}`,
      kind: "overdue",
      studentId: c.student_id,
      externalId: c.student_external_id,
      course: c.student_course,
      subtitle: isAr
        ? `حالة متأخرة · موعد الاستحقاق ${c.due_date ?? "—"}`
        : `Overdue case · Due ${c.due_date ?? "—"}`,
      metricLabel:
        c.current_risk !== null ? formatPct(c.current_risk, 0) : isAr ? "متأخر" : "Overdue",
      severity: "high",
      hasActiveCase: true,
    }));

    const seenStudentIds = new Set(overdueRows.map((r) => r.studentId));
    const riskRows: AlertRow[] = priorityStudents
      .filter((s) => s.latest_prediction && s.latest_prediction.risk_level === "high")
      .filter((s) => !seenStudentIds.has(s.id))
      .slice(0, 8)
      .map((s) => {
        const reasons: string[] = [];
        if (s.tuition_fees_up_to_date === 0) {
          reasons.push(isAr ? "رسوم متأخرة" : "Tuition overdue");
        }
        if (s.sem2_pass_rate < 0.5) {
          reasons.push(
            isAr
              ? `نجاح الفصل ٢: ${formatPct(s.sem2_pass_rate, 0)}`
              : `Sem 2 pass ${formatPct(s.sem2_pass_rate, 0)}`
          );
        }
        if (!s.active_case_id) {
          reasons.push(isAr ? "بدون حالة مفتوحة" : "No active case");
        }
        return {
          id: `stu-${s.id}`,
          kind: "risk",
          studentId: s.id,
          externalId: s.external_student_id,
          course: s.course,
          subtitle:
            reasons.length > 0
              ? reasons.join(" · ")
              : getCourseLabel(s.course),
          metricLabel: s.latest_prediction
            ? formatPct(s.latest_prediction.dropout_probability, 0)
            : "—",
          severity: "high",
          hasActiveCase: Boolean(s.active_case_id),
        };
      });

    if (filter === "overdue") return overdueRows;
    if (filter === "risk") return riskRows;
    return [...overdueRows, ...riskRows].slice(0, 8);
  }, [overdueCases, priorityStudents, filter, isAr]);

  const totalAlerts =
    overdueCases.length +
    priorityStudents.filter((s) => s.latest_prediction?.risk_level === "high" && !s.active_case_id)
      .length;

  return (
    <Card h="100%" p={20} className="bui-card-rail" style={{ display: "flex", flexDirection: "column" }}>
      <Group justify="space-between" align="flex-start" gap="xs" mb="sm" wrap="wrap">
        <Box>
          <Group gap="xs">
            <Title order={2}>
              {isAr ? "تحتاج إلى متابعة اليوم" : "Needs attention today"}
            </Title>
            <Badge
              size="sm"
              variant="light"
              color={totalAlerts > 0 ? "red" : "teal"}
              className="tabular-nums"
            >
              {totalAlerts}
            </Badge>
          </Group>
          <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
            {isAr
              ? "حالات متأخرة وطلاب ذوو خطورة مرتفعة دون متابعة نشطة."
              : "Overdue advising cases and high-risk students awaiting outreach."}
          </Text>
        </Box>

        <Button
          component={Link}
          href="/cases"
          variant="subtle"
          size="compact-xs"
          rightSection={<IconArrowUpRight size={13} />}
        >
          {isAr ? "كل الحالات" : "All cases"}
        </Button>
      </Group>

      <SegmentedControl
        size="xs"
        mb="sm"
        value={filter}
        onChange={(v) => setFilter(v as AlertFilter)}
        data={[
          { value: "all", label: isAr ? "الكل" : "All" },
          {
            value: "overdue",
            label: isAr
              ? `متأخرة (${overdueCases.length})`
              : `Overdue (${overdueCases.length})`,
          },
          { value: "risk", label: isAr ? "خطورة مرتفعة" : "High risk" },
        ]}
      />

      {rows.length === 0 ? (
        <Box
          py="xl"
          px="md"
          ta="center"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 10,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface-subtle)",
          }}
        >
          <IconShieldCheck size={24} stroke={1.6} color="var(--acadion-risk-low)" />
          <Text fz={13} fw={600} mt={8}>
            {isAr ? "لا توجد تنبيهات عاجلة الآن" : "All caught up for today"}
          </Text>
          <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
            {isAr
              ? "لا توجد حالات متأخرة أو طلاب عالي الخطورة بانتظار المراجعة."
              : "No overdue cases or unaddressed high-risk alerts match this filter."}
          </Text>
        </Box>
      ) : (
        <ScrollArea.Autosize mah={290} offsetScrollbars type="auto">
          <Stack gap={6}>
            {rows.map((row) => (
              <Group
                key={row.id}
                justify="space-between"
                wrap="nowrap"
                gap="xs"
                px={10}
                py={8}
                style={{
                  borderRadius: 10,
                  border: "1px solid var(--acadion-border)",
                  backgroundColor: "var(--acadion-surface-subtle)",
                }}
              >
                <Group gap={10} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                  <Box
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor:
                        row.kind === "overdue"
                          ? "var(--acadion-risk-medium-bg)"
                          : "var(--acadion-risk-high-bg)",
                      color:
                        row.kind === "overdue"
                          ? "var(--acadion-risk-medium-text)"
                          : "var(--acadion-risk-high-text)",
                    }}
                  >
                    {row.kind === "overdue" ? (
                      <IconClockExclamation size={15} stroke={1.8} />
                    ) : (
                      <IconAlertTriangle size={15} stroke={1.8} />
                    )}
                  </Box>

                  <Box style={{ minWidth: 0 }}>
                    <Group gap={6} wrap="nowrap">
                      <Text ff="monospace" fz={12.5} fw={700} truncate>
                        {maskStudentId(row.externalId, maskIds)}
                      </Text>
                      <Badge
                        size="xs"
                        variant="light"
                        color={row.kind === "overdue" ? "orange" : "red"}
                        className="tabular-nums"
                      >
                        {row.metricLabel}
                      </Badge>
                    </Group>
                    <Text fz={11.5} c="var(--acadion-text-secondary)" truncate>
                      {row.subtitle}
                    </Text>
                  </Box>
                </Group>

                <Group gap={4} wrap="nowrap">
                  {canWrite && !row.hasActiveCase && (
                    <Tooltip label={isAr ? "فتح حالة" : "Open case"}>
                      <ActionIcon
                        variant="light"
                        color="teal"
                        size="sm"
                        aria-label={`Open case for ${row.externalId}`}
                        onClick={() => onOpenCase(row.studentId)}
                      >
                        <IconBriefcase size={14} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                  <Tooltip label={isAr ? "عرض ملف الطالب" : "Inspect student"}>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="sm"
                      aria-label={`Inspect ${row.externalId}`}
                      onClick={() => router.push(`/students/${row.studentId}`)}
                    >
                      <IconArrowUpRight size={15} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Group>
            ))}
          </Stack>
        </ScrollArea.Autosize>
      )}
    </Card>
  );
}
