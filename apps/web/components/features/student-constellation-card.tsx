"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Box,
  Card,
  Group,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useReducedMotion } from "motion/react";
import { IconUsers } from "@tabler/icons-react";
import { getCourseLabel, RISK_LABELS } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { useI18n, useUiPrefs } from "@/components/providers";
import type { ConstellationPoint, RiskLevel } from "@/types/api";

interface StudentConstellationCardProps {
  points: ConstellationPoint[];
  loading?: boolean;
}

const RISK_DOT_COLOR: Record<RiskLevel, string> = {
  high: "var(--acadion-risk-high)",
  medium: "var(--acadion-risk-medium)",
  low: "var(--acadion-risk-low)",
};

export function StudentConstellationCard({
  points,
  loading = false,
}: StudentConstellationCardProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { maskIds } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const [tierFilter, setTierFilter] = React.useState<"all" | RiskLevel>("all");
  const [caseFilter, setCaseFilter] = React.useState<"all" | "with_case" | "no_case">("all");
  const [courseFilter, setCourseFilter] = React.useState<string>("");

  const courseOptions = React.useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of points) {
      counts.set(p.course, (counts.get(p.course) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    return [
      { value: "", label: isAr ? "كل البرامج" : "All programs" },
      ...sorted.map(([code, count]) => ({
        value: String(code),
        label: `${getCourseLabel(code)} (${count})`,
      })),
    ];
  }, [points, isAr]);

  const filteredPoints = React.useMemo(() => {
    return points.filter((p) => {
      if (tierFilter !== "all" && p.risk_level !== tierFilter) return false;
      if (caseFilter === "with_case" && !p.active_case_id) return false;
      if (caseFilter === "no_case" && p.active_case_id) return false;
      if (courseFilter && String(p.course) !== courseFilter) return false;
      return true;
    });
  }, [points, tierFilter, caseFilter, courseFilter]);

  const groupedByCourse = React.useMemo(() => {
    const map = new Map<number, ConstellationPoint[]>();
    for (const p of filteredPoints) {
      const list = map.get(p.course);
      if (list) list.push(p);
      else map.set(p.course, [p]);
    }
    return Array.from(map.entries())
      .map(([course, items]) => {
        const highCount = items.filter((i) => i.risk_level === "high").length;
        const avgRisk =
          items.reduce((acc, i) => acc + i.dropout_probability, 0) / items.length;
        return { course, items, highCount, avgRisk };
      })
      .sort((a, b) => b.highCount - a.highCount || b.avgRisk - a.avgRisk);
  }, [filteredPoints]);

  return (
    <Card p={20}>
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
        <Box>
          <Group gap="xs">
            <Title order={2}>
              {isAr ? "كوكبة الطلاب المفحوصين" : "Student Constellation"}
            </Title>
            <Badge size="sm" variant="light" color="teal" className="tabular-nums">
              {filteredPoints.length} / {points.length}
            </Badge>
          </Group>
          <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
            {isAr
              ? "نقطة واحدة لكل طالب مفحوص مجمّعة حسب البرنامج ومُلوّنة بمستوى الخطورة. انقر على أي نقطة لفتح ملف الطالب أو حالته."
              : "One dot per screened student, grouped by program and colored by risk. Click any dot to open the student or active case."}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          <SegmentedControl
            size="xs"
            value={tierFilter}
            onChange={(v) => setTierFilter(v as "all" | RiskLevel)}
            data={[
              { value: "all", label: isAr ? "الكل" : "All" },
              { value: "high", label: isAr ? "مرتفع" : "High" },
              { value: "medium", label: isAr ? "متوسط" : "Medium" },
              { value: "low", label: isAr ? "منخفض" : "Low" },
            ]}
          />
          <Select
            size="xs"
            w={136}
            allowDeselect={false}
            aria-label="Filter constellation by case status"
            value={caseFilter}
            onChange={(v) => setCaseFilter((v as "all" | "with_case" | "no_case") ?? "all")}
            data={[
              { value: "all", label: isAr ? "كل الحالات" : "All cases" },
              { value: "with_case", label: isAr ? "لديه حالة" : "Has active case" },
              { value: "no_case", label: isAr ? "بدون حالة" : "No active case" },
            ]}
          />
          <Select
            size="xs"
            w={190}
            searchable
            allowDeselect={false}
            aria-label="Filter constellation by program"
            value={courseFilter}
            onChange={(v) => setCourseFilter(v ?? "")}
            data={courseOptions}
          />
        </Group>
      </Group>

      {/* Legend */}
      <Group gap="md" mb="md" wrap="wrap">
        {(["high", "medium", "low"] as const).map((lvl) => (
          <Group key={lvl} gap={6}>
            <Box
              w={10}
              h={10}
              style={{
                borderRadius: "50%",
                backgroundColor: RISK_DOT_COLOR[lvl],
              }}
            />
            <Text fz={11.5} c="var(--acadion-text-secondary)">
              {RISK_LABELS[lvl]}
            </Text>
          </Group>
        ))}
        <Group gap={6}>
          <Box
            w={10}
            h={10}
            style={{
              borderRadius: "50%",
              backgroundColor: "var(--acadion-primary)",
              boxShadow: "0 0 0 2px var(--acadion-surface), 0 0 0 3.5px var(--acadion-primary)",
            }}
          />
          <Text fz={11.5} c="var(--acadion-text-secondary)">
            {isAr ? "حلقة خارجية = حالة نشطة" : "Outer ring = active case"}
          </Text>
        </Group>
      </Group>

      {loading ? (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} height={104} radius={10} />
          ))}
        </SimpleGrid>
      ) : groupedByCourse.length === 0 ? (
        <Box
          py="xl"
          px="md"
          ta="center"
          style={{
            borderRadius: 10,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface-subtle)",
          }}
        >
          <IconUsers size={22} stroke={1.6} color="var(--acadion-text-secondary)" />
          <Text fz={13} fw={600} mt={6}>
            {isAr ? "لا يوجد طلاب مطابقون للفلتر الحالي" : "No students match these filters"}
          </Text>
          <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
            {isAr
              ? "جرّب توسيع فلتر مستوى الخطورة أو البرنامج."
              : "Try clearing the risk tier, case, or program filter."}
          </Text>
        </Box>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
          {groupedByCourse.map((group) => (
            <Box
              key={group.course}
              p="sm"
              style={{
                borderRadius: 10,
                border: "1px solid var(--acadion-border)",
                backgroundColor: "var(--acadion-surface-subtle)",
              }}
            >
              <Group justify="space-between" align="baseline" gap="xs" mb={10} wrap="nowrap">
                <Text fz={12.5} fw={700} truncate title={getCourseLabel(group.course)}>
                  {getCourseLabel(group.course)}
                </Text>
                <Text
                  fz={11}
                  fw={600}
                  c="var(--acadion-text-secondary)"
                  className="tabular-nums"
                  style={{ flexShrink: 0 }}
                >
                  {group.items.length} · {formatPct(group.avgRisk, 0)}
                </Text>
              </Group>

              <Box
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 7,
                  alignItems: "center",
                }}
              >
                {group.items.map((pt) => {
                  const maskedId = maskStudentId(pt.external_student_id, maskIds);
                  const hasCase = Boolean(pt.active_case_id);
                  const color = RISK_DOT_COLOR[pt.risk_level];
                  return (
                    <Tooltip
                      key={pt.student_id}
                      withArrow
                      multiline
                      w={220}
                      openDelay={80}
                      label={
                        <Stack gap={2}>
                          <Group justify="space-between" gap="xs">
                            <Text ff="monospace" fz={12} fw={700}>
                              {maskedId}
                            </Text>
                            <Text fz={11.5} fw={700} className="tabular-nums">
                              {formatPct(pt.dropout_probability, 1)}
                            </Text>
                          </Group>
                          <Text fz={11} opacity={0.85}>
                            {RISK_LABELS[pt.risk_level]} ·{" "}
                            {isAr ? "نجاح ف٢" : "Sem 2 pass"}{" "}
                            {formatPct(pt.sem2_pass_rate, 0)}
                          </Text>
                          <Text fz={11} opacity={0.85}>
                            {pt.tuition_fees_up_to_date === 0
                              ? isAr
                                ? "الرسوم متأخرة"
                                : "Tuition overdue"
                              : pt.debtor === 1
                                ? isAr
                                  ? "مدين"
                                  : "Debtor"
                                : isAr
                                  ? "الرسوم منتظمة"
                                  : "Tuition current"}
                            {hasCase
                              ? isAr
                                ? ` · حالة: ${pt.active_case_status}`
                                : ` · Case: ${pt.active_case_status}`
                              : ""}
                          </Text>
                          <Text fz={10.5} opacity={0.7}>
                            {hasCase
                              ? isAr
                                ? "انقر لفتح ملف الطالب والحالة"
                                : "Click to open student & case"
                              : isAr
                                ? "انقر لفتح ملف الطالب"
                                : "Click to inspect student"}
                          </Text>
                        </Stack>
                      }
                    >
                      <UnstyledButton
                        aria-label={`${maskedId} — ${RISK_LABELS[pt.risk_level]} (${formatPct(pt.dropout_probability, 0)})`}
                        onClick={() => router.push(`/students/${pt.student_id}`)}
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: "50%",
                          backgroundColor: color,
                          boxShadow: hasCase
                            ? "0 0 0 2px var(--acadion-surface-subtle), 0 0 0 3.5px var(--acadion-primary)"
                            : undefined,
                          transition: prefersReducedMotion ? "none" : "transform 120ms ease",
                          cursor: "pointer",
                        }}
                        onMouseEnter={(e) => {
                          if (!prefersReducedMotion) {
                            e.currentTarget.style.transform = "scale(1.45)";
                          }
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = "scale(1)";
                        }}
                      />
                    </Tooltip>
                  );
                })}
              </Box>
            </Box>
          ))}
        </SimpleGrid>
      )}
    </Card>
  );
}
