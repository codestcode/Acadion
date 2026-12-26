"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Timeline,
  Title,
} from "@mantine/core";
import { BarChart, LineChart } from "@mantine/charts";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconArrowDownRight,
  IconArrowUpRight,
  IconBriefcase,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconFileTypePdf,
  IconMail,
  IconRefresh,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { EmailFeedbackModal } from "@/components/features/email-feedback-modal";
import {
  CASE_STATUS_LABELS,
  getCourseLabel,
  getOptionLabel,
  MODEL_DISPLAY_NAMES,
  PREVIOUS_QUALIFICATION_LABELS,
  RISK_LABELS,
} from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import { InterventionTag } from "@/components/acadion/intervention-tag";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { RiskGauge } from "@/components/acadion/risk-gauge";
import type {
  CaseDetail,
  CaseStatus,
  CompareModelsResponse,
  EnrichedPrediction,
  PredictionRecord,
  ServableModelKey,
  StudentDetail,
  WhatIfResponse,
} from "@/types/api";

interface ImprovementScenario {
  id: string;
  title: string;
  description: string;
  overrides: Record<string, number>;
}

interface ScenarioOutcome extends ImprovementScenario {
  beforeProb: number;
  afterProb: number;
  deltaPoints: number;
}

function buildPlainVerdict(student: StudentDetail, prob: number, tier: string): string {
  const app2 = student.features.cu_2nd_sem_approved;
  const enr2 = student.features.cu_2nd_sem_enrolled;
  const tuitionOverdue = student.tuition_fees_up_to_date === 0;
  const debtor = student.debtor === 1;
  const tierLabel = RISK_LABELS[tier as "low" | "medium" | "high"] ?? tier;

  const parts: string[] = [];
  if (enr2 > 0) {
    parts.push(`${app2} of ${enr2} courses passed in Semester 2 (${formatPct(student.sem2_pass_rate, 0)})`);
  }
  if (tuitionOverdue) {
    parts.push("tuition fees are overdue");
  } else if (debtor) {
    parts.push("an outstanding institutional debt balance is recorded");
  } else if (student.scholarship_holder === 1 && tier === "low") {
    parts.push("tuition is current with scholarship support");
  }

  return `${tierLabel} (${formatPct(prob, 1)}): ${parts.join(" and ") || "review full academic and financial indicators below"}.`;
}

function buildImprovementScenarios(student: StudentDetail): ImprovementScenario[] {
  const f = student.features;
  const maxUnits = Math.max(f.cu_2nd_sem_enrolled, 6);
  const boostedApproved = Math.min(maxUnits, f.cu_2nd_sem_approved + 2);
  const boostedGrade = Math.min(20, Math.max(12.5, Number((f.cu_2nd_sem_grade + 2.5).toFixed(1))));

  const scenarios: ImprovementScenario[] = [];

  if (f.tuition_fees_up_to_date === 0 || f.debtor === 1) {
    scenarios.push({
      id: "financial",
      title: "Resolve tuition arrears & debt plan",
      description: "Arrange emergency financial aid or an approved institutional payment plan.",
      overrides: { tuition_fees_up_to_date: 1, debtor: 0 },
    });
  }

  if (boostedApproved > f.cu_2nd_sem_approved || boostedGrade > f.cu_2nd_sem_grade) {
    scenarios.push({
      id: "academic",
      title: `Pass ${boostedApproved} of ${maxUnits} Sem 2 courses (grade ${boostedGrade.toFixed(1)})`,
      description: "Targeted tutoring, study skills coaching, and exam retake preparation.",
      overrides: {
        cu_2nd_sem_approved: boostedApproved,
        cu_2nd_sem_grade: boostedGrade,
      },
    });
  }

  scenarios.push({
    id: "grade_eval_boost",
    title: `Complete all evaluations & raise Sem 2 average to 14.0/20`,
    description: "Structured weekly study lab, formative assessment check-ins, and faculty office hours.",
    overrides: {
      cu_2nd_sem_evaluations: Math.max(f.cu_2nd_sem_evaluations, maxUnits),
      cu_2nd_sem_approved: Math.min(maxUnits, Math.max(f.cu_2nd_sem_approved + 1, Math.ceil(maxUnits * 0.7))),
      cu_2nd_sem_grade: 14.0,
    },
  });

  scenarios.push({
    id: "combined",
    title: "Combined academic + financial support plan",
    description: "Coordinated advisor check-ins, course tutoring, and up-to-date tuition standing.",
    overrides: {
      cu_2nd_sem_approved: Math.min(maxUnits, Math.max(boostedApproved, Math.ceil(maxUnits * 0.8))),
      cu_2nd_sem_grade: Math.min(20, Math.max(13.5, boostedGrade)),
      tuition_fees_up_to_date: 1,
      debtor: 0,
    },
  });

  return scenarios.slice(0, 4);
}

function suggestedActionMeta(category: string): { owner: string; timeframe: string } {
  const lower = category.toLowerCase();
  if (lower.includes("urgent")) {
    return { owner: "Primary Academic Advisor", timeframe: "Within 48 hours" };
  }
  if (lower.includes("financial")) {
    return { owner: "Financial Aid & Bursar Office", timeframe: "Within 5 business days" };
  }
  return { owner: "Academic Success & Tutoring Center", timeframe: "Within 7 days" };
}

interface StudentReportViewProps {
  studentId: string;
  compactDrawer?: boolean;
}

export function StudentReportView({ studentId, compactDrawer = false }: StudentReportViewProps) {
  const { user } = useAuth();
  const { maskIds, activeModel } = useUiPrefs();
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const [openingCase, setOpeningCase] = React.useState(false);
  const [downloadingPdf, setDownloadingPdf] = React.useState<"advisor" | "student" | null>(null);
  const [emailModalRole, setEmailModalRole] = React.useState<"student" | "advisor" | null>(null);
  const [copied, setCopied] = React.useState(false);
  const autoPrintedRef = React.useRef(false);

  const studentQuery = useQuery<StudentDetail>({
    queryKey: ["student-detail", studentId],
    queryFn: () => apiRequest<StudentDetail>(`/api/v1/students/${studentId}`),
    enabled: Boolean(user && studentId),
  });

  const historyQuery = useQuery<PredictionRecord[]>({
    queryKey: ["student-predictions", studentId],
    queryFn: () => apiRequest<PredictionRecord[]>(`/api/v1/students/${studentId}/predictions`),
    enabled: Boolean(user && studentId),
  });

  const student = studentQuery.data;
  const activeCaseId = student?.active_case_id ?? null;

  const caseQuery = useQuery<CaseDetail>({
    queryKey: ["case-detail", activeCaseId],
    queryFn: () => apiRequest<CaseDetail>(`/api/v1/cases/${activeCaseId}`),
    enabled: Boolean(user && activeCaseId),
  });

  // Live 4-model agreement + SHAP contributions + What-If improvement scenarios
  const compareQuery = useQuery<CompareModelsResponse>({
    queryKey: ["report-compare", studentId],
    queryFn: () =>
      apiRequest<CompareModelsResponse>("/api/v1/predict/compare", {
        method: "POST",
        body: student!.features,
      }),
    enabled: Boolean(student && canWrite),
    staleTime: 120_000,
  });

  const shapQuery = useQuery<EnrichedPrediction>({
    queryKey: ["report-shap", studentId],
    queryFn: () =>
      apiRequest<EnrichedPrediction>("/api/v1/predict/lightgbm?explain=true", {
        method: "POST",
        body: student!.features,
      }),
    enabled: Boolean(student && canWrite),
    staleTime: 120_000,
  });

  const scenariosQuery = useQuery<ScenarioOutcome[]>({
    queryKey: ["report-whatif", studentId, activeModel],
    queryFn: async () => {
      const specs = buildImprovementScenarios(student!);
      const results = await Promise.all(
        specs.map(async (spec) => {
          const res = await apiRequest<WhatIfResponse>("/api/v1/predict/whatif", {
            method: "POST",
            body: { model: activeModel, base: student!.features, overrides: spec.overrides },
          });
          return {
            ...spec,
            beforeProb: res.before.dropout_probability,
            afterProb: res.after.dropout_probability,
            deltaPoints: res.delta_points,
          };
        })
      );
      return results;
    },
    enabled: Boolean(student && canWrite),
    staleTime: 120_000,
  });

  // Auto-download backend A4 PDF when launched from Case "Download Report (PDF)"
  React.useEffect(() => {
    if (compactDrawer || autoPrintedRef.current || !student) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("autoprint") === "1") {
      autoPrintedRef.current = true;
      const lang = locale === "ar" ? "ar" : "en";
      apiDownloadFile(
        `/api/v1/reports/students/${student.id}/pdf?version=advisor&lang=${lang}`,
        `acadion-advisor-briefing-${student.external_student_id}.pdf`
      ).catch(() => {});
    }
  }, [compactDrawer, student, locale]);

  if (studentQuery.isLoading) {
    return (
      <Stack gap="md">
        <Skeleton height={110} radius="12px" />
        <Skeleton height={180} radius="12px" />
        <Skeleton height={220} radius="12px" />
      </Stack>
    );
  }

  if (studentQuery.isError || !student) {
    return (
      <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} title="Unable to load student report">
        <Group justify="space-between">
          <Text fz={13}>{studentQuery.error?.message ?? "Student record not found."}</Text>
          <Button
            size="xs"
            variant="default"
            leftSection={<IconRefresh size={13} />}
            onClick={() => studentQuery.refetch()}
          >
            Retry
          </Button>
        </Group>
      </Alert>
    );
  }

  const latest = student.latest_prediction;
  const history = historyQuery.data ?? [];
  const previous = history.length >= 2 ? history[1] : null;
  const prob = latest?.dropout_probability ?? shapQuery.data?.dropout_probability ?? 0;
  const riskLevel = latest?.risk_level ?? shapQuery.data?.risk_level ?? "low";
  const deltaVsPrev =
    latest && previous
      ? Number(((latest.dropout_probability - previous.dropout_probability) * 100).toFixed(1))
      : null;

  const displayId = maskStudentId(student.external_student_id, maskIds);
  const verdict = buildPlainVerdict(student, prob, riskLevel);
  const shapBars = shapQuery.data?.feature_contributions ?? latest?.feature_contributions ?? null;
  const reasons = latest?.reasons ?? shapQuery.data?.reasons ?? [];
  const interventions = latest?.interventions ?? shapQuery.data?.interventions ?? [];
  const scenarios = scenariosQuery.data ?? [];
  const agreement = compareQuery.data?.agreement;

  const handleDownloadPdf = async (version: "advisor" | "student") => {
    setDownloadingPdf(version);
    try {
      const lang = locale === "ar" ? "ar" : "en";
      const fname =
        version === "student"
          ? `acadion-student-support-${student.external_student_id}.pdf`
          : `acadion-advisor-briefing-${student.external_student_id}.pdf`;
      await apiDownloadFile(
        `/api/v1/reports/students/${student.id}/pdf?version=${version}&lang=${lang}`,
        fname
      );
    } catch (err) {
      notifications.show({
        title: "PDF export failed",
        message: err instanceof ApiError ? err.message : "Could not generate PDF.",
        color: "red",
      });
    } finally {
      setDownloadingPdf(null);
    }
  };

  const handleCopySummary = async () => {
    const lines = [
      `ACADION STUDENT EARLY-WARNING & IMPROVEMENT REPORT`,
      `Student ID: ${displayId} | Course: ${getCourseLabel(student.course)}`,
      `Generated: ${new Date().toLocaleDateString()} by ${user?.name ?? "Advisor"}`,
      ``,
      `VERDICT: ${verdict}`,
      agreement ? `Model Agreement: ${agreement.summary}` : "",
      ``,
      `KEY WARNING INDICATORS:`,
      ...reasons.slice(0, 4).map((r) => `- ${r.label}`),
      ``,
      `HOW THIS STUDENT CAN IMPROVE (SIMULATED SCENARIOS):`,
      ...scenarios.map(
        (s) =>
          `- ${s.title}: ${formatPct(s.beforeProb, 1)} -> ${formatPct(s.afterProb, 1)} (${s.deltaPoints > 0 ? "+" : ""}${s.deltaPoints.toFixed(1)} pts)`
      ),
      ``,
      `RECOMMENDED ADVISOR ACTIONS:`,
      ...(interventions.length > 0
        ? interventions.map((i) => `- [${i.category}] ${i.action}`)
        : ["- Continue standard semester check-in."]),
      ``,
      `Notice: This report supports advisor judgment and must not be used for automatic penalties.`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      await apiRequest(`/api/v1/students/${student.id}/report-export?format=copy`, {
        method: "POST",
      }).catch(() => {});
      notifications.show({
        title: "Summary copied",
        message: "Ready to paste into email or advising notes.",
        color: "green",
      });
    } catch {
      notifications.show({
        title: "Copy failed",
        message: "Clipboard access was blocked by the browser.",
        color: "red",
      });
    }
  };

  const handleOpenCase = async () => {
    setOpeningCase(true);
    try {
      await apiRequest("/api/v1/cases", {
        method: "POST",
        body: {
          student_id: student.id,
          recommended_interventions: interventions.map((i) => i.category),
        },
      });
      notifications.show({
        title: "Case opened",
        message: "Intervention case created for this student.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["student-detail", studentId] });
    } catch (err) {
      notifications.show({
        title: "Could not open case",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setOpeningCase(false);
    }
  };

  const semChartData = [
    {
      metric: "Enrolled",
      "1st Sem": student.features.cu_1st_sem_enrolled,
      "2nd Sem": student.features.cu_2nd_sem_enrolled,
    },
    {
      metric: "Evaluated",
      "1st Sem": student.features.cu_1st_sem_evaluations,
      "2nd Sem": student.features.cu_2nd_sem_evaluations,
    },
    {
      metric: "Approved",
      "1st Sem": student.features.cu_1st_sem_approved,
      "2nd Sem": student.features.cu_2nd_sem_approved,
    },
    {
      metric: "Avg Grade",
      "1st Sem": Number(student.features.cu_1st_sem_grade.toFixed(1)),
      "2nd Sem": Number(student.features.cu_2nd_sem_grade.toFixed(1)),
    },
  ];

  const historyChartData = [...history].reverse().map((p, idx) => ({
    run: `Run ${idx + 1}`,
    "Risk %": Number((p.dropout_probability * 100).toFixed(1)),
  }));

  return (
    <Stack gap="md">
      {/* 1. Report Header */}
      <Card className="acadion-print-break">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
          <Box>
            <Group gap="xs" mb={4}>
              <Badge size="sm" variant="light" color="cobalt">
                {t("reportBadge")}
              </Badge>
              {student.active_case_status && (
                <CaseStatusPill status={student.active_case_status} />
              )}
            </Group>
            <Title order={1} fz={22} fw={600} ff="monospace">
              {displayId}
            </Title>
            <Text fz={13} c="var(--acadion-text-secondary)" mt={4}>
              {getCourseLabel(student.course)} · Generated {new Date().toLocaleDateString()} by{" "}
              {user?.name ?? "Advisor"} · Model:{" "}
              {MODEL_DISPLAY_NAMES[(latest?.model_name as ServableModelKey) ?? "lightgbm"] ??
                "LightGBM"}{" "}
              v{latest?.model_version ?? "1.0.0"}
            </Text>
          </Box>

          <Group gap="xs" className="acadion-no-print">
            {compactDrawer && (
              <Button
                component={Link}
                href={`/students/${student.id}/report`}
                variant="default"
                size="xs"
                rightSection={<IconExternalLink size={14} />}
              >
                {t("fullPageBtn")}
              </Button>
            )}
            <Button
              variant="default"
              size="xs"
              leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              onClick={handleCopySummary}
            >
              {copied ? "✓" : t("copySummaryBtn")}
            </Button>
            {canWrite && !student.active_case_id && (
              <Button
                variant="default"
                size="xs"
                leftSection={<IconBriefcase size={14} />}
                loading={openingCase}
                onClick={handleOpenCase}
              >
                {t("openCase")}
              </Button>
            )}
            <Button
              size="xs"
              variant="default"
              loading={downloadingPdf === "student"}
              leftSection={<IconFileTypePdf size={14} />}
              onClick={() => void handleDownloadPdf("student")}
            >
              {locale === "ar" ? "PDF للطالب" : "Student PDF"}
            </Button>
            <Button
              size="xs"
              loading={downloadingPdf === "advisor"}
              leftSection={<IconFileTypePdf size={14} />}
              onClick={() => void handleDownloadPdf("advisor")}
            >
              {locale === "ar" ? "PDF للمرشد" : "Advisor PDF"}
            </Button>
            {canWrite && (
              <>
                <Button
                  size="xs"
                  variant="light"
                  color="teal"
                  leftSection={<IconMail size={14} />}
                  onClick={() => setEmailModalRole("student")}
                >
                  {locale === "ar" ? "إرسال للطالب" : "Send to student"}
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  color="gray"
                  leftSection={<IconMail size={14} />}
                  onClick={() => setEmailModalRole("advisor")}
                >
                  {locale === "ar" ? "إرسال للمرشد" : "Send to advisor"}
                </Button>
              </>
            )}
          </Group>
        </Group>
      </Card>

      {/* 2. Summary Hero Strip */}
      <Card
        className="acadion-hero-card acadion-print-break"
        data-tint={riskLevel}
      >
        <Grid gutter="md" align="center">
          <Grid.Col span={{ base: 12, sm: compactDrawer ? 12 : 4 }}>
            <Group justify="center">
              <RiskGauge probability={prob} riskLevel={riskLevel} size="md" />
            </Group>
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: compactDrawer ? 12 : 8 }}>
            <Stack gap="sm">
              <Group gap="xs" wrap="wrap">
                <RiskBadge level={riskLevel} probability={prob} size="lg" />
                {deltaVsPrev !== null && (
                  <Badge
                    size="md"
                    variant="light"
                    color={deltaVsPrev < 0 ? "green" : deltaVsPrev > 0 ? "red" : "gray"}
                    leftSection={
                      deltaVsPrev < 0 ? (
                        <IconArrowDownRight size={14} />
                      ) : (
                        <IconArrowUpRight size={14} />
                      )
                    }
                  >
                    {deltaVsPrev > 0 ? "+" : ""}
                    {deltaVsPrev.toFixed(1)} pts vs previous
                  </Badge>
                )}
                {agreement && (
                  <Badge
                    size="md"
                    variant="light"
                    color={agreement.all_agree ? "cobalt" : "yellow"}
                  >
                    {agreement.all_agree
                      ? `4 of 4 models agree (${agreement.majority_label})`
                      : `${agreement.dropout_votes} of 4 flag Dropout`}
                  </Badge>
                )}
              </Group>

              <Text fz={16} fw={600} lh="24px" c="var(--acadion-text)">
                {verdict}
              </Text>

              <Text fz={13} c="var(--acadion-text-secondary)">
                This briefing summarizes why this student was flagged, how their academic trajectory
                shifted between semesters, and which concrete interventions lower dropout risk most.
              </Text>
            </Stack>
          </Grid.Col>
        </Grid>
      </Card>

      {/* 3. Why Flagged + 4. How to Improve (What-If Scenarios) */}
      <SimpleGrid cols={{ base: 1, lg: compactDrawer ? 1 : 2 }} spacing="md">
        <Card className="acadion-print-break">
          <Title order={2} mb={4}>
            {t("whyFlaggedTitle")}
          </Title>
          <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
            {t("whyFlaggedDesc")}
          </Text>

          <Stack gap="xs">
            {reasons.slice(0, 5).map((r) => (
              <Group
                key={r.code}
                gap="xs"
                align="flex-start"
                wrap="nowrap"
                p="xs"
                style={{
                  borderRadius: 6,
                  backgroundColor: "var(--acadion-canvas)",
                  border: "1px solid var(--acadion-border)",
                }}
              >
                <Box
                  w={8}
                  h={8}
                  mt={6}
                  style={{
                    borderRadius: "50%",
                    flexShrink: 0,
                    backgroundColor:
                      r.direction === "risk"
                        ? "var(--acadion-risk-high)"
                        : "var(--acadion-risk-low)",
                  }}
                />
                <Text fz={13} lh="19px">
                  {r.label}
                </Text>
              </Group>
            ))}

            {shapBars && shapBars.length > 0 && (
              <Box mt="xs">
                <Divider my="xs" color="var(--acadion-border)" />
                <Text fz={11} fw={600} tt="uppercase" c="var(--acadion-text-secondary)" mb="xs">
                  Top SHAP feature drivers
                </Text>
                <Stack gap={6}>
                  {shapBars.slice(0, 5).map((c) => {
                    const maxAbs = Math.max(...shapBars.map((x) => Math.abs(x.contribution)), 0.01);
                    const pct = Math.min(100, (Math.abs(c.contribution) / maxAbs) * 100);
                    return (
                      <Box key={c.feature}>
                        <Group justify="space-between" mb={2}>
                          <Text ff="monospace" fz={11}>
                            {c.feature}
                          </Text>
                          <Text
                            ff="monospace"
                            fz={11}
                            fw={600}
                            c={
                              c.contribution > 0
                                ? "var(--acadion-risk-high-text)"
                                : "var(--acadion-risk-low-text)"
                            }
                          >
                            {c.contribution > 0 ? "+" : ""}
                            {c.contribution.toFixed(3)}
                          </Text>
                        </Group>
                        <Progress value={pct} size={5} color={c.contribution > 0 ? "red" : "green"} />
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            )}
          </Stack>
        </Card>

        {/* How to Improve — Live What-If Scenarios */}
        <Card className="acadion-print-break">
          <Title order={2} mb={4}>
            {t("howImproveTitle")}
          </Title>
          <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
            {t("howImproveDesc")}
          </Text>

          {scenariosQuery.isLoading ? (
            <Stack gap="sm">
              <Skeleton height={68} radius="8px" />
              <Skeleton height={68} radius="8px" />
              <Skeleton height={68} radius="8px" />
            </Stack>
          ) : scenarios.length === 0 ? (
            <Text fz={13} c="var(--acadion-text-secondary)">
              What-if scenarios require advisor or administrator access.
            </Text>
          ) : (
            <Stack gap="sm">
              {scenarios.map((sc) => (
                <Box
                  key={sc.id}
                  p="sm"
                  style={{
                    borderRadius: 8,
                    backgroundColor: "var(--acadion-canvas)",
                    border: "1px solid var(--acadion-border)",
                  }}
                >
                  <Group justify="space-between" align="flex-start" gap="xs" wrap="nowrap">
                    <Box>
                      <Text fz={13} fw={600}>
                        {sc.title}
                      </Text>
                      <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
                        {sc.description}
                      </Text>
                    </Box>
                    <Badge
                      size="md"
                      variant="light"
                      color={sc.deltaPoints < 0 ? "green" : "gray"}
                      style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}
                    >
                      {sc.deltaPoints > 0 ? "+" : ""}
                      {sc.deltaPoints.toFixed(1)} pts
                    </Badge>
                  </Group>
                  <Group gap="xs" mt="xs">
                    <Text ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                      {formatPct(sc.beforeProb, 1)} →{" "}
                      <Text span fw={600} c="var(--acadion-risk-low-text)">
                        {formatPct(sc.afterProb, 1)}
                      </Text>
                    </Text>
                  </Group>
                </Box>
              ))}
            </Stack>
          )}
        </Card>
      </SimpleGrid>

      {/* 5. Academic Performance (Grouped Bars + Compact Table) */}
      <Card className="acadion-print-break">
        <Title order={2} mb={4}>
          Academic performance (Semester 1 vs Semester 2)
        </Title>
        <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
          Course load, pass rate trajectory, and grade comparison across the first year
        </Text>
        <Grid gutter="md" align="center">
          <Grid.Col span={{ base: 12, md: compactDrawer ? 12 : 6 }}>
            <BarChart
              h={200}
              data={semChartData}
              dataKey="metric"
              withLegend
              series={[
                { name: "1st Sem", color: "gray.5" },
                { name: "2nd Sem", color: "cobalt.4" },
              ]}
              barProps={{ radius: [4, 4, 0, 0] }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: compactDrawer ? 12 : 6 }}>
            <Table fz={13} verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Metric</Table.Th>
                  <Table.Th ta="right">1st Sem</Table.Th>
                  <Table.Th ta="right">2nd Sem</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                <Table.Tr>
                  <Table.Td>Units enrolled</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_enrolled}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_enrolled}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>Units evaluated</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_evaluations}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_evaluations}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>Units approved</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_approved}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_approved}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>Pass rate</Table.Td>
                  <Table.Td ta="right" ff="monospace">{formatPct(student.sem1_pass_rate, 1)}</Table.Td>
                  <Table.Td ta="right" ff="monospace" fw={600}>{formatPct(student.sem2_pass_rate, 1)}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>Average grade (0–20)</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_grade.toFixed(1)}</Table.Td>
                  <Table.Td ta="right" ff="monospace" fw={600}>{student.features.cu_2nd_sem_grade.toFixed(1)}</Table.Td>
                </Table.Tr>
              </Table.Tbody>
            </Table>
          </Grid.Col>
        </Grid>
      </Card>

      {/* 6. Financial & Enrollment Profile + 7. Risk History */}
      <SimpleGrid cols={{ base: 1, lg: compactDrawer ? 1 : 2 }} spacing="md">
        <Card className="acadion-print-break">
          <Title order={2} mb="sm">
            Financial & enrollment status
          </Title>
          <Group gap="xs" mb="md" wrap="wrap">
            <Badge
              size="md"
              variant="light"
              color={student.tuition_fees_up_to_date === 1 ? "green" : "red"}
            >
              Tuition: {student.tuition_fees_up_to_date === 1 ? "Up to date" : "Overdue"}
            </Badge>
            <Badge size="md" variant="light" color={student.debtor === 1 ? "yellow" : "gray"}>
              Debtor: {student.debtor === 1 ? "Yes" : "No"}
            </Badge>
            <Badge
              size="md"
              variant="light"
              color={student.scholarship_holder === 1 ? "green" : "gray"}
            >
              Scholarship: {student.scholarship_holder === 1 ? "Holder" : "None"}
            </Badge>
          </Group>

          <SimpleGrid cols={2} spacing="sm">
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">Age at enrollment</Text>
              <Text fz={14} fw={600} className="tabular-nums">{student.age_at_enrollment} years</Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">Admission grade</Text>
              <Text fz={14} fw={600} className="tabular-nums">{student.features.admission_grade.toFixed(1)} / 200</Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">Previous qualification</Text>
              <Text fz={13} fw={500}>
                {getOptionLabel(PREVIOUS_QUALIFICATION_LABELS, student.features.previous_qualification)}
              </Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">Attendance</Text>
              <Text fz={13} fw={500}>
                {student.features.daytime_evening_attendance === 1 ? "Daytime" : "Evening"}
              </Text>
            </Box>
          </SimpleGrid>
        </Card>

        <Card className="acadion-print-break">
          <Title order={2} mb={4}>
            Risk history ({history.length} saved run{history.length === 1 ? "" : "s"})
          </Title>
          <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
            Immutable prediction snapshots over time (High &ge; 70%, Medium 40–69%)
          </Text>
          {historyChartData.length >= 2 ? (
            <LineChart
              h={170}
              data={historyChartData}
              dataKey="run"
              yAxisProps={{ domain: [0, 100] }}
              valueFormatter={(v) => `${v}%`}
              series={[{ name: "Risk %", color: "cobalt.4" }]}
              referenceLines={[
                { y: 70, label: "High (70%)", color: "red.5" },
                { y: 40, label: "Medium (40%)", color: "yellow.6" },
              ]}
            />
          ) : (
            <Text fz={13} c="var(--acadion-text-secondary)" py="md">
              1 prediction recorded ({formatPct(prob, 1)}). Re-screening this student later will
              plot risk trend changes here.
            </Text>
          )}
        </Card>
      </SimpleGrid>

      {/* 8. Recommended Action Plan + Linked Case Timeline */}
      <Card className="acadion-print-break">
        <Title order={2} mb={4}>
          {t("caseDossierTitle")}
        </Title>
        <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
          {t("caseDossierDesc")}
        </Text>

        {interventions.length === 0 ? (
          <Text fz={13} c="var(--acadion-text-secondary)">
            No urgent interventions triggered. Maintain regular semester advising check-ins.
          </Text>
        ) : (
          <SimpleGrid cols={{ base: 1, md: compactDrawer ? 1 : 3 }} spacing="sm" mb="md">
            {interventions.map((item) => {
              const meta = suggestedActionMeta(item.category);
              return (
                <Stack key={item.category} gap={6}>
                  <InterventionTag
                    category={item.category}
                    action={item.action}
                    priority={item.priority}
                  />
                  <Text fz={11} c="var(--acadion-text-secondary)">
                    Owner: <strong>{meta.owner}</strong> · Target: <strong>{meta.timeframe}</strong>
                  </Text>
                </Stack>
              );
            })}
          </SimpleGrid>
        )}

        {caseQuery.data && (
          <>
            <Divider my="md" color="var(--acadion-border)" />
            <Group justify="space-between" mb="sm">
              <Group gap="xs">
                <Text fz={13} fw={600}>
                  Linked case
                </Text>
                <CaseStatusPill status={caseQuery.data.status} />
              </Group>
              <Text fz={12} c="var(--acadion-text-secondary)">
                Assignee: {caseQuery.data.assignee_name ?? "Unassigned"}
                {caseQuery.data.due_date ? ` · Due ${caseQuery.data.due_date}` : ""}
              </Text>
            </Group>

            {caseQuery.data.notes.length > 0 && (
              <Timeline active={caseQuery.data.notes.length - 1} bulletSize={14} lineWidth={2}>
                {caseQuery.data.notes.map((n) => (
                  <Timeline.Item
                    key={n.id}
                    title={
                      <Text fz={12} fw={600}>
                        {n.author_name ?? "Advisor"} · {new Date(n.created_at).toLocaleDateString()}
                      </Text>
                    }
                  >
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {n.body}
                    </Text>
                  </Timeline.Item>
                ))}
              </Timeline>
            )}
            {caseQuery.data.notes.length === 0 && caseQuery.data.events.length > 0 && (
              <Text fz={12} c="var(--acadion-text-secondary)">
                Latest event: {CASE_STATUS_LABELS[caseQuery.data.status as CaseStatus]} on{" "}
                {new Date(caseQuery.data.updated_at).toLocaleDateString()}
              </Text>
            )}
          </>
        )}
      </Card>

      {/* 9. Responsible Use Footer */}
      <Text fz={12} c="var(--acadion-text-secondary)" ta="center" py="xs">
        This report supports advisor judgment and must not be used for automatic penalties or
        decisions about the student.
      </Text>

      {emailModalRole && (
        <EmailFeedbackModal
          opened={Boolean(emailModalRole)}
          onClose={() => setEmailModalRole(null)}
          studentId={student.id}
          recipientRole={emailModalRole}
        />
      )}
    </Stack>
  );
}
