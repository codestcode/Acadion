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
  Modal,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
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
  IconMessageForward,
  IconRefresh,
  IconSend,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { EmailFeedbackModal } from "@/components/features/email-feedback-modal";
import {
  getCaseStatusLabel,
  getCourseLabel,
  getOptionLabel,
  getRiskLabel,
  MODEL_DISPLAY_NAMES,
  PREVIOUS_QUALIFICATION_LABELS,
  PREVIOUS_QUALIFICATION_LABELS_AR,
  translateReason,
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

function buildPlainVerdict(student: StudentDetail, prob: number, tier: string, isAr: boolean): string {
  const app2 = student.features.cu_2nd_sem_approved;
  const enr2 = student.features.cu_2nd_sem_enrolled;
  const tuitionOverdue = student.tuition_fees_up_to_date === 0;
  const debtor = student.debtor === 1;
  const tierLabel = getRiskLabel(tier as "low" | "medium" | "high", isAr ? "ar" : "en");

  if (isAr) {
    const parts: string[] = [];
    if (enr2 > 0) {
      parts.push(`اجتاز ${app2} من ${enr2} مقررات في الفصل الثاني (${formatPct(student.sem2_pass_rate, 0)})`);
    }
    if (tuitionOverdue) {
      parts.push("الرسوم الدراسية متأخرة عن السداد");
    } else if (debtor) {
      parts.push("توجد مديونية مالية مسجلة");
    } else if (student.scholarship_holder === 1 && tier === "low") {
      parts.push("الرسوم منتظمة مع وجود منحة دراسية");
    }
    return `${tierLabel} (${formatPct(prob, 1)}): ${parts.join("، و") || "يُرجى مراجعة المؤشرات الأكاديمية والمالية أدناه"}.`;
  }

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

function buildImprovementScenarios(student: StudentDetail, isAr: boolean): ImprovementScenario[] {
  const f = student.features;
  const maxUnits = Math.max(f.cu_2nd_sem_enrolled, 6);
  const boostedApproved = Math.min(maxUnits, f.cu_2nd_sem_approved + 2);
  const boostedGrade = Math.min(20, Math.max(12.5, Number((f.cu_2nd_sem_grade + 2.5).toFixed(1))));

  const scenarios: ImprovementScenario[] = [];

  if (f.tuition_fees_up_to_date === 0 || f.debtor === 1) {
    scenarios.push({
      id: "financial",
      title: isAr ? "تسوية الرسوم الدراسية وجدولة المديونية" : "Resolve tuition arrears & debt plan",
      description: isAr
        ? "ترتيب دعم مالي طارئ أو خطة سداد معتمدة بالتنسيق مع مكتب الدعم المالي."
        : "Arrange emergency financial aid or an approved institutional payment plan.",
      overrides: { tuition_fees_up_to_date: 1, debtor: 0 },
    });
  }

  if (boostedApproved > f.cu_2nd_sem_approved || boostedGrade > f.cu_2nd_sem_grade) {
    scenarios.push({
      id: "academic",
      title: isAr
        ? `اجتياز ${boostedApproved} من ${maxUnits} مقررات في الفصل ٢ (معدل ${boostedGrade.toFixed(1)})`
        : `Pass ${boostedApproved} of ${maxUnits} Sem 2 courses (grade ${boostedGrade.toFixed(1)})`,
      description: isAr
        ? "جلسات تقوية مركّزة، مهارات تنظيم الدراسة، واستعداد للاختبارات."
        : "Targeted tutoring, study skills coaching, and exam retake preparation.",
      overrides: {
        cu_2nd_sem_approved: boostedApproved,
        cu_2nd_sem_grade: boostedGrade,
      },
    });
  }

  scenarios.push({
    id: "grade_eval_boost",
    title: isAr
      ? "استكمال جميع التقييمات ورفع متوسط الفصل ٢ إلى 14.0/20"
      : `Complete all evaluations & raise Sem 2 average to 14.0/20`,
    description: isAr
      ? "متابعة أسبوعية منظّمة، اختبارات تجريبية، وحضور الساعات المكتبية."
      : "Structured weekly study lab, formative assessment check-ins, and faculty office hours.",
    overrides: {
      cu_2nd_sem_evaluations: Math.max(f.cu_2nd_sem_evaluations, maxUnits),
      cu_2nd_sem_approved: Math.min(maxUnits, Math.max(f.cu_2nd_sem_approved + 1, Math.ceil(maxUnits * 0.7))),
      cu_2nd_sem_grade: 14.0,
    },
  });

  scenarios.push({
    id: "combined",
    title: isAr ? "خطة دعم أكاديمي ومالي متكاملة" : "Combined academic + financial support plan",
    description: isAr
      ? "متابعة دورية مع المرشد الأكاديمي، دعم دراسي، وانتظام سداد الرسوم."
      : "Coordinated advisor check-ins, course tutoring, and up-to-date tuition standing.",
    overrides: {
      cu_2nd_sem_approved: Math.min(maxUnits, Math.max(boostedApproved, Math.ceil(maxUnits * 0.8))),
      cu_2nd_sem_grade: Math.min(20, Math.max(13.5, boostedGrade)),
      tuition_fees_up_to_date: 1,
      debtor: 0,
    },
  });

  return scenarios.slice(0, 4);
}

function suggestedActionMeta(category: string, isAr: boolean): { owner: string; timeframe: string } {
  const lower = category.toLowerCase();
  if (lower.includes("urgent")) {
    return isAr
      ? { owner: "المرشد الأكاديمي المباشر", timeframe: "خلال ٤٨ ساعة" }
      : { owner: "Primary Academic Advisor", timeframe: "Within 48 hours" };
  }
  if (lower.includes("financial")) {
    return isAr
      ? { owner: "مكتب الدعم المالي والمنح", timeframe: "خلال ٥ أيام عمل" }
      : { owner: "Financial Aid & Bursar Office", timeframe: "Within 5 business days" };
  }
  return isAr
    ? { owner: "مركز الدعم والتقوية الأكاديمية", timeframe: "خلال ٧ أيام" }
    : { owner: "Academic Success & Tutoring Center", timeframe: "Within 7 days" };
}

interface StudentReportViewProps {
  studentId: string;
  compactDrawer?: boolean;
}

export function StudentReportView({ studentId, compactDrawer = false }: StudentReportViewProps) {
  const { user } = useAuth();
  const { maskIds, activeModel } = useUiPrefs();
  const { t, locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const [openingCase, setOpeningCase] = React.useState(false);
  const [downloadingPdf, setDownloadingPdf] = React.useState<"advisor" | "student" | null>(null);
  const [emailModalRole, setEmailModalRole] = React.useState<"student" | "advisor" | null>(null);
  const [inAppRole, setInAppRole] = React.useState<"student" | "advisor" | null>(null);
  const [inAppLoading, setInAppLoading] = React.useState(false);
  const [inAppSending, setInAppSending] = React.useState(false);
  const [inAppSubject, setInAppSubject] = React.useState("");
  const [inAppMessage, setInAppMessage] = React.useState("");
  const [inAppPdfName, setInAppPdfName] = React.useState("");
  const [inAppRecipientName, setInAppRecipientName] = React.useState("");
  const [inAppHasAccount, setInAppHasAccount] = React.useState(true);

  const openInAppModal = async (role: "student" | "advisor") => {
    setInAppRole(role);
    setInAppLoading(true);
    try {
      const preview = await apiRequest<{
        recipient_name: string;
        has_recipient_account: boolean;
        subject: string;
        message: string;
        pdf_filename: string;
      }>(`/api/v1/reports/students/${studentId}/send-in-app/preview`, {
        method: "POST",
        body: { recipient_role: role, lang: isAr ? "ar" : "en" },
      });
      setInAppRecipientName(preview.recipient_name);
      setInAppHasAccount(preview.has_recipient_account);
      setInAppSubject(preview.subject);
      setInAppMessage(preview.message);
      setInAppPdfName(preview.pdf_filename);
    } catch (err) {
      setInAppRole(null);
      notifications.show({
        title: isAr ? "تعذّر تجهيز الرسالة" : "Could not prepare in-app report",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setInAppLoading(false);
    }
  };

  const handleSendInApp = async () => {
    if (!inAppRole || !inAppMessage.trim()) return;
    setInAppSending(true);
    try {
      const res = await apiRequest<{ recipient_name: string; pdf_filename: string }>(
        `/api/v1/reports/students/${studentId}/send-in-app`,
        {
          method: "POST",
          body: {
            recipient_role: inAppRole,
            subject: inAppSubject.trim(),
            message: inAppMessage.trim(),
            lang: isAr ? "ar" : "en",
          },
        }
      );
      notifications.show({
        title: isAr ? "تم إرسال التقرير داخل المنصة" : "Report sent in Messages",
        message: isAr
          ? `تم إرسال الرسالة ومرفق ${res.pdf_filename} إلى ${res.recipient_name}.`
          : `Sent message + attached ${res.pdf_filename} to ${res.recipient_name}.`,
        color: "teal",
      });
      setInAppRole(null);
      queryClient.invalidateQueries({ queryKey: ["messaging-threads"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الإرسال" : "Send failed",
        message: err instanceof ApiError ? err.message : "Could not send in-app report.",
        color: "red",
      });
    } finally {
      setInAppSending(false);
    }
  };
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
    queryKey: ["report-whatif", studentId, activeModel, locale],
    queryFn: async () => {
      const specs = buildImprovementScenarios(student!, isAr);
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
  const verdict = buildPlainVerdict(student, prob, riskLevel, isAr);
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

  const sem1Series = isAr ? "الفصل الأول" : "1st Sem";
  const sem2Series = isAr ? "الفصل الثاني" : "2nd Sem";
  const riskSeries = isAr ? "نسبة الخطر %" : "Risk %";

  const semChartData = [
    {
      metric: isAr ? "مسجّلة" : "Enrolled",
      [sem1Series]: student.features.cu_1st_sem_enrolled,
      [sem2Series]: student.features.cu_2nd_sem_enrolled,
    },
    {
      metric: isAr ? "مقيّمة" : "Evaluated",
      [sem1Series]: student.features.cu_1st_sem_evaluations,
      [sem2Series]: student.features.cu_2nd_sem_evaluations,
    },
    {
      metric: isAr ? "مجتازة" : "Approved",
      [sem1Series]: student.features.cu_1st_sem_approved,
      [sem2Series]: student.features.cu_2nd_sem_approved,
    },
    {
      metric: isAr ? "المعدل" : "Avg Grade",
      [sem1Series]: Number(student.features.cu_1st_sem_grade.toFixed(1)),
      [sem2Series]: Number(student.features.cu_2nd_sem_grade.toFixed(1)),
    },
  ];

  const historyChartData = [...history].reverse().map((p, idx) => ({
    run: isAr ? `تقييم ${idx + 1}` : `Run ${idx + 1}`,
    [riskSeries]: Number((p.dropout_probability * 100).toFixed(1)),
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
            <Title order={1} fz={22} fw={600}>
              {student.full_name ? `${student.full_name} ` : ""}
              <Text span ff="monospace" fz={student.full_name ? 16 : 22} c={student.full_name ? "dimmed" : undefined}>
                {student.full_name ? `(${displayId})` : displayId}
              </Text>
            </Title>
            <Text fz={13} c="var(--acadion-text-secondary)" mt={4}>
              {getCourseLabel(student.course, locale)} ·{" "}
              {isAr
                ? `تاريخ التقرير: ${new Date().toLocaleDateString("ar-EG")} · بواسطة ${user?.name ?? "المرشد الأكاديمي"}`
                : `Generated ${new Date().toLocaleDateString()} by ${user?.name ?? "Advisor"} · Model: ${
                    MODEL_DISPLAY_NAMES[(latest?.model_name as ServableModelKey) ?? "lightgbm"] ??
                    "LightGBM"
                  } v${latest?.model_version ?? "1.0.0"}`}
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
                  color="teal"
                  leftSection={<IconMessageForward size={14} />}
                  onClick={() => void openInAppModal("student")}
                >
                  {isAr ? "إرسال للطالب داخل المنصة" : "Send in App → Student"}
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  color="blue"
                  leftSection={<IconMessageForward size={14} />}
                  onClick={() => void openInAppModal("advisor")}
                >
                  {isAr ? "إرسال للمرشد داخل المنصة" : "Send in App → Advisor"}
                </Button>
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
                    {deltaVsPrev.toFixed(1)} {isAr ? "نقطة عن السابق" : "pts vs previous"}
                  </Badge>
                )}
                {agreement && (
                  <Badge
                    size="md"
                    variant="light"
                    color={agreement.all_agree ? "cobalt" : "yellow"}
                  >
                    {isAr
                      ? agreement.all_agree
                        ? "اتفاق ٤ من ٤ نماذج"
                        : `${agreement.dropout_votes} من ٤ نماذج تشير لاحتمال ترك الدراسة`
                      : agreement.all_agree
                        ? `4 of 4 models agree (${agreement.majority_label})`
                        : `${agreement.dropout_votes} of 4 flag Dropout`}
                  </Badge>
                )}
              </Group>

              <Text fz={16} fw={600} lh="24px" c="var(--acadion-text)">
                {verdict}
              </Text>

              <Text fz={13} c="var(--acadion-text-secondary)">
                {isAr
                  ? "يلخّص هذا التقرير أسباب التنبيه المبكر، وكيف تغيّر المسار الدراسي بين الفصلين، وأكثر التدخلات العملية التي تساعد الطالب على التحسن."
                  : "This briefing summarizes why this student was flagged, how their academic trajectory shifted between semesters, and which concrete interventions lower dropout risk most."}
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
                  {translateReason(r, locale)}
                </Text>
              </Group>
            ))}

            {shapBars && shapBars.length > 0 && (
              <Box mt="xs">
                <Divider my="xs" color="var(--acadion-border)" />
                <Text fz={11} fw={600} tt="uppercase" c="var(--acadion-text-secondary)" mb="xs">
                  {isAr ? "أبرز المؤشرات المؤثرة (SHAP)" : "Top SHAP feature drivers"}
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
                      {sc.deltaPoints.toFixed(1)} {isAr ? "نقطة" : "pts"}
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
          {isAr ? "الأداء الأكاديمي (الفصل الأول مقابل الثاني)" : "Academic performance (Semester 1 vs Semester 2)"}
        </Title>
        <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
          {isAr
            ? "مقارنة المقررات ونسبة النجاح ومتوسط الدرجات خلال السنة الأولى"
            : "Course load, pass rate trajectory, and grade comparison across the first year"}
        </Text>
        <Grid gutter="md" align="center">
          <Grid.Col span={{ base: 12, md: compactDrawer ? 12 : 6 }}>
            <BarChart
              h={200}
              data={semChartData}
              dataKey="metric"
              withLegend
              series={[
                { name: sem1Series, color: "gray.5" },
                { name: sem2Series, color: "cobalt.4" },
              ]}
              barProps={{ radius: [4, 4, 0, 0] }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: compactDrawer ? 12 : 6 }}>
            <Table fz={13} verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{isAr ? "المؤشر" : "Metric"}</Table.Th>
                  <Table.Th ta="right">{sem1Series}</Table.Th>
                  <Table.Th ta="right">{sem2Series}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                <Table.Tr>
                  <Table.Td>{isAr ? "المقررات المسجلة" : "Units enrolled"}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_enrolled}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_enrolled}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>{isAr ? "المقررات المقيّمة" : "Units evaluated"}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_evaluations}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_evaluations}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>{isAr ? "المقررات المجتازة" : "Units approved"}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_1st_sem_approved}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{student.features.cu_2nd_sem_approved}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>{isAr ? "نسبة النجاح" : "Pass rate"}</Table.Td>
                  <Table.Td ta="right" ff="monospace">{formatPct(student.sem1_pass_rate, 1)}</Table.Td>
                  <Table.Td ta="right" ff="monospace" fw={600}>{formatPct(student.sem2_pass_rate, 1)}</Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Td>{isAr ? "متوسط الدرجات (٠–٢٠)" : "Average grade (0–20)"}</Table.Td>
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
            {isAr ? "الوضع المالي وبيانات الالتحاق" : "Financial & enrollment status"}
          </Title>
          <Group gap="xs" mb="md" wrap="wrap">
            <Badge
              size="md"
              variant="light"
              color={student.tuition_fees_up_to_date === 1 ? "green" : "red"}
            >
              {isAr
                ? `الرسوم: ${student.tuition_fees_up_to_date === 1 ? "مسدّدة" : "متأخرة"}`
                : `Tuition: ${student.tuition_fees_up_to_date === 1 ? "Up to date" : "Overdue"}`}
            </Badge>
            <Badge size="md" variant="light" color={student.debtor === 1 ? "yellow" : "gray"}>
              {isAr
                ? `مديونية: ${student.debtor === 1 ? "نعم" : "لا"}`
                : `Debtor: ${student.debtor === 1 ? "Yes" : "No"}`}
            </Badge>
            <Badge
              size="md"
              variant="light"
              color={student.scholarship_holder === 1 ? "green" : "gray"}
            >
              {isAr
                ? `منحة دراسية: ${student.scholarship_holder === 1 ? "نعم" : "لا"}`
                : `Scholarship: ${student.scholarship_holder === 1 ? "Holder" : "None"}`}
            </Badge>
          </Group>

          <SimpleGrid cols={2} spacing="sm">
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "العمر عند الالتحاق" : "Age at enrollment"}
              </Text>
              <Text fz={14} fw={600} className="tabular-nums">
                {student.age_at_enrollment} {isAr ? "سنة" : "years"}
              </Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "درجة القبول" : "Admission grade"}
              </Text>
              <Text fz={14} fw={600} className="tabular-nums">{student.features.admission_grade.toFixed(1)} / 200</Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "المؤهل السابق" : "Previous qualification"}
              </Text>
              <Text fz={13} fw={500}>
                {getOptionLabel(
                  isAr ? PREVIOUS_QUALIFICATION_LABELS_AR : PREVIOUS_QUALIFICATION_LABELS,
                  student.features.previous_qualification
                )}
              </Text>
            </Box>
            <Box>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "نظام الدوام" : "Attendance"}
              </Text>
              <Text fz={13} fw={500}>
                {isAr
                  ? student.features.daytime_evening_attendance === 1
                    ? "صباحي"
                    : "مسائي"
                  : student.features.daytime_evening_attendance === 1
                    ? "Daytime"
                    : "Evening"}
              </Text>
            </Box>
          </SimpleGrid>
        </Card>

        <Card className="acadion-print-break">
          <Title order={2} mb={4}>
            {isAr
              ? `سجل تطور الخطورة (${history.length} تقييم)`
              : `Risk history (${history.length} saved run${history.length === 1 ? "" : "s"})`}
          </Title>
          <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
            {isAr
              ? "تغيّر احتمال ترك الدراسة عبر الزمن (مرتفع ≥ ٧٠٪، متوسط ٤٠–٦٩٪)"
              : "Immutable prediction snapshots over time (High ≥ 70%, Medium 40–69%)"}
          </Text>
          {historyChartData.length >= 2 ? (
            <LineChart
              h={170}
              data={historyChartData}
              dataKey="run"
              yAxisProps={{ domain: [0, 100] }}
              valueFormatter={(v) => `${v}%`}
              series={[{ name: riskSeries, color: "cobalt.4" }]}
              referenceLines={[
                { y: 70, label: isAr ? "مرتفع (70%)" : "High (70%)", color: "red.5" },
                { y: 40, label: isAr ? "متوسط (40%)" : "Medium (40%)", color: "yellow.6" },
              ]}
            />
          ) : (
            <Text fz={13} c="var(--acadion-text-secondary)" py="md">
              {isAr
                ? `تم تسجيل تقييم واحد (${formatPct(prob, 1)}). عند إعادة التقييم لاحقاً سيظهر منحنى التطور هنا.`
                : `1 prediction recorded (${formatPct(prob, 1)}). Re-screening this student later will plot risk trend changes here.`}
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
            {isAr
              ? "لا توجد تدخلات عاجلة حالياً. يُنصح بالاستمرار في المتابعة الفصلية الدورية."
              : "No urgent interventions triggered. Maintain regular semester advising check-ins."}
          </Text>
        ) : (
          <SimpleGrid cols={{ base: 1, md: compactDrawer ? 1 : 3 }} spacing="sm" mb="md">
            {interventions.map((item) => {
              const meta = suggestedActionMeta(item.category, isAr);
              return (
                <Stack key={item.category} gap={6}>
                  <InterventionTag
                    category={item.category}
                    action={item.action}
                    priority={item.priority}
                  />
                  <Text fz={11} c="var(--acadion-text-secondary)">
                    {isAr ? "الجهة المسؤولة:" : "Owner:"} <strong>{meta.owner}</strong> ·{" "}
                    {isAr ? "الإطار الزمني:" : "Target:"} <strong>{meta.timeframe}</strong>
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
                  {isAr ? "حالة المتابعة المرتبطة" : "Linked case"}
                </Text>
                <CaseStatusPill status={caseQuery.data.status} />
              </Group>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "المسؤول:" : "Assignee:"}{" "}
                {caseQuery.data.assignee_name ?? (isAr ? "غير معيّن" : "Unassigned")}
                {caseQuery.data.due_date
                  ? ` · ${isAr ? "الاستحقاق" : "Due"} ${caseQuery.data.due_date}`
                  : ""}
              </Text>
            </Group>

            {caseQuery.data.notes.length > 0 && (
              <Timeline active={caseQuery.data.notes.length - 1} bulletSize={14} lineWidth={2}>
                {caseQuery.data.notes.map((n) => (
                  <Timeline.Item
                    key={n.id}
                    title={
                      <Text fz={12} fw={600}>
                        {n.author_name ?? (isAr ? "المرشد الأكاديمي" : "Advisor")} ·{" "}
                        {new Date(n.created_at).toLocaleDateString(isAr ? "ar-EG" : undefined)}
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
                {isAr ? "آخر تحديث:" : "Latest event:"}{" "}
                {getCaseStatusLabel(caseQuery.data.status as CaseStatus, locale)} —{" "}
                {new Date(caseQuery.data.updated_at).toLocaleDateString(isAr ? "ar-EG" : undefined)}
              </Text>
            )}
          </>
        )}
      </Card>

      {/* 9. Responsible Use Footer */}
      <Text fz={12} c="var(--acadion-text-secondary)" ta="center" py="xs">
        {isAr
          ? "يدعم هذا التقرير قرار المرشد الأكاديمي البشري فقط، ولا يجوز استخدامه لفرض عقوبات تلقائية على الطالب."
          : "This report supports advisor judgment and must not be used for automatic penalties or decisions about the student."}
      </Text>

      {emailModalRole && (
        <EmailFeedbackModal
          opened={Boolean(emailModalRole)}
          onClose={() => setEmailModalRole(null)}
          studentId={student.id}
          recipientRole={emailModalRole}
        />
      )}

      <Modal
        opened={Boolean(inAppRole)}
        onClose={() => setInAppRole(null)}
        size="lg"
        title={
          inAppRole === "student"
            ? isAr
              ? "إرسال التقرير وخطة العمل للطالب داخل المنصة"
              : "Send Report & Action Plan to Student (In-App)"
            : isAr
              ? "إرسال التقرير المفصّل للمرشد داخل المنصة"
              : "Send Detailed Report to Advisor (In-App)"
        }
      >
        {inAppLoading ? (
          <Stack gap="sm">
            <Skeleton height={36} />
            <Skeleton height={200} />
          </Stack>
        ) : (
          <Stack gap="sm">
            {!inAppHasAccount && inAppRole === "student" && (
              <Alert color="orange" variant="light">
                {isAr
                  ? "لا يملك هذا الطالب حساب بوابة مفعّل بعد. أنشئ له حساب طالب أولاً أو أرسل التقرير عبر البريد."
                  : "This student does not have an active portal account yet. Create a student account first or send via email."}
              </Alert>
            )}
            <Group justify="space-between" wrap="wrap">
              <Text size="xs" c="dimmed">
                {isAr ? "المستلم:" : "Recipient:"}{" "}
                <Text span fw={600} c="var(--acadion-text)">
                  {inAppRecipientName}
                </Text>
              </Text>
              <Badge size="sm" variant="light" color="teal" leftSection={<IconFileTypePdf size={12} />}>
                {inAppPdfName}
              </Badge>
            </Group>
            <TextInput
              label={isAr ? "العنوان" : "Subject"}
              value={inAppSubject}
              onChange={(e) => setInAppSubject(e.currentTarget.value)}
            />
            <Textarea
              label={
                inAppRole === "student"
                  ? isAr
                    ? "الرسالة وخطة العمل ورابط التقرير (قابلة للتعديل)"
                    : "Message, Action Plan & Report Link (editable)"
                  : isAr
                    ? "ملخص التقرير ورابط صفحة الطالب (قابل للتعديل)"
                    : "Advisor Summary & Report Link (editable)"
              }
              minRows={10}
              autosize
              value={inAppMessage}
              onChange={(e) => setInAppMessage(e.currentTarget.value)}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setInAppRole(null)}>
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
              <Button
                color="teal"
                leftSection={<IconSend size={14} />}
                loading={inAppSending}
                disabled={!inAppHasAccount || !inAppMessage.trim()}
                onClick={() => void handleSendInApp()}
              >
                {isAr ? "إرسال الآن داخل الرسائل" : "Send in App Now"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
