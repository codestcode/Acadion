"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Drawer,
  Grid,
  Group,
  Menu,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { BarChart, DonutChart } from "@mantine/charts";
import { notifications } from "@mantine/notifications";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import {
  IconActivity,
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowRight,
  IconBriefcase,
  IconColumns,
  IconCpu,
  IconDatabase,
  IconDots,
  IconFileText,
  IconFolders,
  IconPrinter,
  IconRefresh,
  IconSearch,
  IconUpload,
  IconUsers,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { COURSE_LABELS, getCourseLabel, getRiskLabel } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { AnimatedStatCard } from "@/components/acadion/animated-stat-card";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { RiskGauge } from "@/components/acadion/risk-gauge";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import { ImportantAlertsCard } from "@/components/features/important-alerts-card";
import { StudentConstellationCard } from "@/components/features/student-constellation-card";
import { StudentReportView } from "@/components/features/student-report-view";
import type {
  AnalyticsConstellationResponse,
  AnalyticsOverview,
  CaseRead,
  CaseStatus,
  CohortSummary,
  PaginatedStudents,
  RiskLevel,
  StudentListItem,
} from "@/types/api";

const COURSE_FILTER_DATA = [
  { value: "", label: "All courses" },
  ...Object.entries(COURSE_LABELS).map(([code, label]) => ({ value: code, label })),
];

export default function OverviewPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeModel, demoMode, setDemoMode, maskIds } = useUiPrefs();
  const { t, locale } = useI18n();
  const isAr = locale === "ar";
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const greetingText = React.useMemo(() => {
    const hour = new Date().getHours();
    const firstName = user?.name?.split(" ").slice(0, 2).join(" ") ?? "";
    if (isAr) {
      const salutation =
        hour < 12 ? "صباح الخير" : hour < 18 ? "مساء الخير" : "مساء الخير";
      return firstName ? `${salutation}، ${firstName}` : t("overviewTitle");
    }
    const salutation =
      hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    return firstName ? `${salutation}, ${firstName}` : t("overviewTitle");
  }, [user?.name, isAr, t]);

  const [selectedCohortId, setSelectedCohortId] = React.useState<string>("");
  const [search, setSearch] = React.useState("");
  const [tierFilter, setTierFilter] = React.useState<string>("all");
  const [courseFilter, setCourseFilter] = React.useState<string>("");
  const [financialFilter, setFinancialFilter] = React.useState<string>("");
  const [caseFilter, setCaseFilter] = React.useState<string>("");
  const [page, setPage] = React.useState(1);
  const [density, setDensity] = React.useState<"compact" | "normal">("normal");
  const [hiddenCols, setHiddenCols] = React.useState<string[]>([]);
  const [reportStudentId, setReportStudentId] = React.useState<string | null>(null);
  const [sortStatus, setSortStatus] = React.useState<DataTableSortStatus<StudentListItem>>({
    columnAccessor: "risk",
    direction: "desc",
  });

  const cohortsQuery = useQuery<CohortSummary[]>({
    queryKey: ["cohorts", demoMode],
    queryFn: () => apiRequest<CohortSummary[]>(`/api/v1/cohorts?is_demo=${demoMode}`),
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    setSelectedCohortId("");
    setPage(1);
  }, [demoMode]);

  const overviewQuery = useQuery<AnalyticsOverview>({
    queryKey: ["analytics-overview", selectedCohortId, demoMode, activeModel],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("is_demo", String(demoMode));
      params.set("model", activeModel);
      if (selectedCohortId) params.set("cohort_id", selectedCohortId);
      return apiRequest<AnalyticsOverview>(`/api/v1/analytics/overview?${params.toString()}`);
    },
    enabled: Boolean(user),
  });

  const overdueCasesQuery = useQuery<CaseRead[]>({
    queryKey: ["overview-overdue-cases", selectedCohortId, demoMode],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("overdue", "true");
      params.set("is_demo", String(demoMode));
      if (selectedCohortId) params.set("cohort_id", selectedCohortId);
      return apiRequest<CaseRead[]>(`/api/v1/cases?${params.toString()}`);
    },
    enabled: Boolean(user) && (cohortsQuery.data?.length ?? 0) > 0,
  });

  const constellationQuery = useQuery<AnalyticsConstellationResponse>({
    queryKey: ["analytics-constellation", selectedCohortId, demoMode],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("is_demo", String(demoMode));
      if (selectedCohortId) params.set("cohort_id", selectedCohortId);
      return apiRequest<AnalyticsConstellationResponse>(
        `/api/v1/analytics/constellation?${params.toString()}`
      );
    },
    enabled: Boolean(user) && (cohortsQuery.data?.length ?? 0) > 0,
  });

  const apiSort = React.useMemo(() => {
    if (sortStatus.columnAccessor === "sem2_pass_rate") return "sem2_pass_rate_asc";
    if (sortStatus.columnAccessor === "external_student_id") return "external_student_id";
    return sortStatus.direction === "asc" ? "risk_asc" : "risk_desc";
  }, [sortStatus]);

  const studentsQuery = useQuery<PaginatedStudents>({
    queryKey: [
      "overview-students",
      selectedCohortId,
      demoMode,
      search,
      tierFilter,
      courseFilter,
      financialFilter,
      caseFilter,
      apiSort,
      page,
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("is_demo", String(demoMode));
      params.set("sort", apiSort);
      params.set("page", String(page));
      params.set("page_size", "15");
      if (selectedCohortId) params.set("cohort_id", selectedCohortId);
      if (search.trim()) params.set("search", search.trim());
      if (tierFilter !== "all") params.set("risk_level", tierFilter);
      if (courseFilter) params.set("course", courseFilter);
      if (financialFilter) params.set("financial_flag", financialFilter);
      if (caseFilter) params.set("case_status", caseFilter);
      return apiRequest<PaginatedStudents>(`/api/v1/students?${params.toString()}`);
    },
    enabled: Boolean(user) && (cohortsQuery.data?.length ?? 0) > 0,
  });

  const handleOpenCase = async (studentId: string) => {
    try {
      await apiRequest("/api/v1/cases", { method: "POST", body: { student_id: studentId } });
      notifications.show({
        title: "Case opened",
        message: "Added student to the intervention queue.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["overview-students"] });
      queryClient.invalidateQueries({ queryKey: ["overview-overdue-cases"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
    } catch (err) {
      notifications.show({
        title: "Could not open case",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    }
  };

  const toggleColumn = (col: string) => {
    setHiddenCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const cohorts = cohortsQuery.data ?? [];
  const overview = overviewQuery.data;
  const cohortSelectData = [
    { value: "", label: demoMode ? t("allCohortsDemo") : t("allCohortsLive") },
    ...cohorts.map((c) => ({ value: c.id, label: `${c.name} (${c.academic_year})` })),
  ];

  const donutData = (overview?.risk_distribution ?? []).map((item) => ({
    name: getRiskLabel(item.risk_level, locale),
    value: item.count,
    color:
      item.risk_level === "high"
        ? "var(--acadion-risk-high)"
        : item.risk_level === "medium"
          ? "var(--acadion-risk-medium)"
          : "var(--acadion-risk-low)",
  }));

  const courseBarData = (overview?.risk_by_course ?? []).slice(0, 7).map((item) => {
    const label = getCourseLabel(item.course, locale);
    return {
      course: label.length > 22 ? `${label.slice(0, 21)}…` : label,
      "Avg risk %": Number((item.average_risk * 100).toFixed(1)),
    };
  });

  const screenedPct =
    overview && overview.total_students > 0
      ? Math.round((overview.screened_students / overview.total_students) * 100)
      : 0;
  const retentionPct =
    overview && overview.average_cohort_risk !== null
      ? Number(((1 - overview.average_cohort_risk) * 100).toFixed(1))
      : null;

  return (
    <AppShell>
      {/* Greeting Header */}
      <Group justify="space-between" align="flex-end" mb={20} gap="md" wrap="wrap">
        <Box>
          <Text
            fz={12}
            fw={600}
            c="var(--acadion-primary)"
            style={{ letterSpacing: "0.02em" }}
            mb={2}
          >
            {demoMode
              ? isAr
                ? "لوحة الإرشاد الأكاديمي · بيانات تجريبية"
                : "Academic Advising Overview · Demo Data"
              : isAr
                ? "لوحة الإرشاد الأكاديمي"
                : "Academic Advising Overview"}
          </Text>
          <Title
            order={1}
            fz={24}
            fw={700}
            lh={1.25}
            style={{ letterSpacing: "-0.02em" }}
          >
            {greetingText}
          </Title>
          <Text fz={13.5} c="var(--acadion-text-secondary)" mt={4}>
            {t("overviewDesc")}
          </Text>
        </Box>

        <Group gap="xs" wrap="wrap">
          {cohorts.length > 0 && (
            <Select
              aria-label="Select cohort"
              w={240}
              allowDeselect={false}
              data={cohortSelectData}
              value={selectedCohortId}
              onChange={(v) => {
                setSelectedCohortId(v ?? "");
                setPage(1);
              }}
            />
          )}
          <Button variant="default" component={Link} href="/predict">
            {t("predictStudentBtn")}
          </Button>
          <Button component={Link} href="/batch" leftSection={<IconUpload size={15} />}>
            {t("batchScreenBtn")}
          </Button>
        </Group>
      </Group>

      {/* Loading */}
      {(cohortsQuery.isLoading || overviewQuery.isLoading) && (
        <Stack gap="md">
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} height={116} radius="8px" />
            ))}
          </SimpleGrid>
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, lg: 4 }}>
              <Skeleton height={260} radius="8px" />
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 8 }}>
              <Skeleton height={260} radius="8px" />
            </Grid.Col>
          </Grid>
        </Stack>
      )}

      {/* Error */}
      {overviewQuery.isError && (
        <Alert
          color="red"
          variant="light"
          icon={<IconAlertCircle size={16} />}
          title="Unable to load overview analytics"
        >
          <Group justify="space-between" align="center">
            <Text fz={13}>{overviewQuery.error.message}</Text>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconRefresh size={13} />}
              onClick={() => overviewQuery.refetch()}
            >
              Retry
            </Button>
          </Group>
        </Alert>
      )}

      {/* Empty State */}
      {!cohortsQuery.isLoading && !overviewQuery.isError && cohorts.length === 0 && (
        <Paper
          p={40}
          ta="center"
          style={{
            borderRadius: 8,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface)",
          }}
        >
          <Stack align="center" gap="sm" maw={440} mx="auto">
            <Box
              w={44}
              h={44}
              style={{
                borderRadius: 8,
                backgroundColor: "var(--acadion-surface-subtle)",
                border: "1px solid var(--acadion-border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--acadion-text-secondary)",
              }}
            >
              <IconFolders size={22} stroke={1.6} />
            </Box>
            <Title order={2} fz={16}>
              {demoMode ? "No demo cohorts seeded yet" : "No cohorts uploaded yet"}
            </Title>
            <Text fz={14} c="var(--acadion-text-secondary)">
              {demoMode
                ? "Run python -m app.scripts.seed_demo in apps/api to populate a 300-student demo cohort."
                : "Upload a first-year student CSV to rank dropout risk, or switch to Demo mode to explore sample advising data."}
            </Text>
            <Group gap="sm" mt="xs">
              <Button component={Link} href="/batch" leftSection={<IconUpload size={15} />}>
                Upload CSV
              </Button>
              {!demoMode && (
                <Button
                  variant="default"
                  leftSection={<IconDatabase size={15} />}
                  onClick={() => setDemoMode(true)}
                >
                  Load demo data
                </Button>
              )}
            </Group>
          </Stack>
        </Paper>
      )}

      {/* Active Dashboard */}
      {overview && cohorts.length > 0 && (
        <Stack gap="md">
          {/* Task 5: Signature Halden Petrol Hero Slab (7/12) + Segmented Tier Breakdown (5/12) */}
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, lg: 7 }}>
              <Card h="100%" p={24} className="hd-hero-slab">
                <Grid gutter="lg" align="stretch" h="100%">
                  <Grid.Col span={{ base: 12, sm: 8 }}>
                    <Stack justify="space-between" h="100%" gap="md">
                      <Box>
                        <Text fz={13} fw={700} c="#C5E0E1">
                          {t("kpiAnalyzed")}
                        </Text>
                        <Group gap="sm" align="baseline" mt={8}>
                          <Text
                            fz={{ base: 44, sm: 54 }}
                            fw={800}
                            lh={1}
                            c="#FFFFFF"
                            className="tabular-nums"
                            style={{ letterSpacing: "-0.045em" }}
                          >
                            {overview.screened_students}
                          </Text>
                          <Box
                            px={8}
                            py={2}
                            style={{
                              borderRadius: 6,
                              backgroundColor: "#A9F0C8",
                              color: "#0B2B1A",
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            {screenedPct}% {isAr ? "مفحوص" : "screened"}
                          </Box>
                        </Group>
                        <Text fz={13} c="#C5E0E1" mt={8}>
                          {overview.total_students} {t("kpiTotalEnrolled")} ·{" "}
                          {overview.active_model.display_name}
                        </Text>
                      </Box>

                      <Box>
                        <Box
                          h={10}
                          style={{
                            borderRadius: 999,
                            backgroundColor: "rgba(238, 247, 247, 0.14)",
                            overflow: "hidden",
                          }}
                        >
                          <Box
                            h="100%"
                            style={{
                              width: `${Math.max(
                                4,
                                Math.min(100, Math.round((1 - (overview.average_cohort_risk ?? 0)) * 100))
                              )}%`,
                              borderRadius: 999,
                              background: "linear-gradient(90deg, #55B4BC, #C6F1F3)",
                            }}
                          />
                        </Box>
                        <Group justify="space-between" mt={8}>
                          <Text fz={13} c="#C5E0E1" className="tabular-nums">
                            <Text span fw={700} c="#FFFFFF">
                              {retentionPct !== null ? `${retentionPct.toFixed(1)}%` : "—"}
                            </Text>{" "}
                            {isAr ? "مؤشر الاستبقاء المتوقع" : "projected retention index"}
                          </Text>
                          <Text fz={13} c="#C5E0E1" className="tabular-nums">
                            {overview.high_risk_count} {isAr ? "مصنّف ≥ 70%" : "flagged ≥ 70%"}
                          </Text>
                        </Group>
                      </Box>
                    </Stack>
                  </Grid.Col>

                  <Grid.Col
                    span={{ base: 12, sm: 4 }}
                    style={{
                      borderInlineStart: "1px solid rgba(238, 247, 247, 0.16)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "center",
                    }}
                  >
                    <Stack gap="sm" pl={{ base: 0, sm: "md" }}>
                      <Box pb="xs" style={{ borderBottom: "1px solid rgba(238, 247, 247, 0.12)" }}>
                        <Text fz={12} fw={600} c="#C5E0E1">
                          {t("kpiHighRisk")}
                        </Text>
                        <Text fz={24} fw={800} c="#FFFFFF" className="tabular-nums" lh={1.15}>
                          {overview.high_risk_count}{" "}
                          <Text span fz={13} fw={700} c="#F08080">
                            ({overview.high_risk_percentage.toFixed(1)}%)
                          </Text>
                        </Text>
                      </Box>
                      <Box pb="xs" style={{ borderBottom: "1px solid rgba(238, 247, 247, 0.12)" }}>
                        <Text fz={12} fw={600} c="#C5E0E1">
                          {t("kpiAvgRisk")}
                        </Text>
                        <Text fz={24} fw={800} c="#FFFFFF" className="tabular-nums" lh={1.15}>
                          {overview.average_cohort_risk !== null
                            ? formatPct(overview.average_cohort_risk, 1)
                            : "—"}
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} fw={600} c="#C5E0E1">
                          {t("kpiActiveModel")}
                        </Text>
                        <Text fz={18} fw={800} c="#FFFFFF" className="tabular-nums" lh={1.2}>
                          {overview.active_model.test_accuracy
                            ? `${(overview.active_model.test_accuracy * 100).toFixed(1)}% Acc`
                            : overview.active_model.display_name}
                        </Text>
                        <Text fz={11.5} c="#C5E0E1" className="tabular-nums">
                          {overview.active_model.test_roc_auc
                            ? `${overview.active_model.test_roc_auc.toFixed(3)} ROC-AUC`
                            : "Verified"}
                        </Text>
                      </Box>
                    </Stack>
                  </Grid.Col>
                </Grid>
              </Card>
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 5 }}>
              <Card h="100%" p={24}>
                <Stack justify="space-between" h="100%" gap="md">
                  <Box>
                    <Group justify="space-between" align="center">
                      <Title order={2}>
                        {isAr ? "توزيع مستويات الخطورة" : "Cohort Tier Breakdown"}
                      </Title>
                      <Button
                        component={Link}
                        href="/cases"
                        variant="subtle"
                        size="compact-xs"
                        px={4}
                      >
                        {t("navCases")} →
                      </Button>
                    </Group>
                    <Text fz={12.5} c="var(--acadion-text-secondary)" mt={2}>
                      {t("cohortRiskIndexDesc")}
                    </Text>

                    <Box
                      mt="md"
                      h={28}
                      style={{
                        display: "flex",
                        gap: 3,
                        borderRadius: 10,
                        overflow: "hidden",
                      }}
                    >
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.low_risk_count),
                          backgroundColor: "var(--acadion-risk-low)",
                        }}
                      />
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.medium_risk_count),
                          backgroundColor: "var(--acadion-risk-medium)",
                        }}
                      />
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.high_risk_count),
                          backgroundColor: "var(--acadion-risk-high)",
                        }}
                      />
                    </Box>
                  </Box>

                  <SimpleGrid cols={3} spacing="sm">
                    <Box
                      p="sm"
                      style={{
                        borderRadius: 12,
                        backgroundColor: "var(--acadion-surface-subtle)",
                        border: "1px solid var(--acadion-border)",
                      }}
                    >
                      <Text fz={11.5} fw={600} c="var(--acadion-text-secondary)">
                        {t("lowRisk")}
                      </Text>
                      <Text fz={22} fw={800} c="var(--acadion-risk-low-text)" className="tabular-nums">
                        {overview.low_risk_count}
                      </Text>
                    </Box>
                    <Box
                      p="sm"
                      style={{
                        borderRadius: 12,
                        backgroundColor: "var(--acadion-surface-subtle)",
                        border: "1px solid var(--acadion-border)",
                      }}
                    >
                      <Text fz={11.5} fw={600} c="var(--acadion-text-secondary)">
                        {t("mediumRisk")}
                      </Text>
                      <Text fz={22} fw={800} c="var(--acadion-risk-medium-text)" className="tabular-nums">
                        {overview.medium_risk_count}
                      </Text>
                    </Box>
                    <Box
                      p="sm"
                      style={{
                        borderRadius: 12,
                        backgroundColor: "var(--acadion-surface-subtle)",
                        border: "1px solid var(--acadion-border)",
                      }}
                    >
                      <Text fz={11.5} fw={600} c="var(--acadion-text-secondary)">
                        {t("highRisk")}
                      </Text>
                      <Text fz={22} fw={800} c="var(--acadion-risk-high-text)" className="tabular-nums">
                        {overview.high_risk_count}
                      </Text>
                    </Box>
                  </SimpleGrid>
                </Stack>
              </Card>
            </Grid.Col>
          </Grid>

          {/* BoardUI Stat-Cards Row with Animated Count-Up */}
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
            <AnimatedStatCard
              label={t("kpiAnalyzed")}
              value={overview.screened_students}
              badgeText={`${screenedPct}% ${isAr ? "مفحوص" : "screened"}`}
              badgeColor="teal"
              subtext={`${overview.total_students.toLocaleString()} ${t("kpiTotalEnrolled")}`}
              icon={<IconUsers size={16} stroke={1.8} />}
              accent="petrol"
              progressValue={screenedPct}
            />

            <AnimatedStatCard
              label={t("kpiHighRisk")}
              value={overview.high_risk_count}
              badgeText={`${overview.high_risk_percentage.toFixed(1)}%`}
              badgeColor="red"
              subtext={
                isAr
                  ? "احتمالية التسرب ≥ 70% · أولوية قصوى"
                  : "Dropout probability ≥ 70% · urgent outreach"
              }
              icon={<IconAlertTriangle size={16} stroke={1.8} />}
              accent="danger"
              progressValue={overview.high_risk_percentage}
              progressColor="red"
            />

            <AnimatedStatCard
              label={t("kpiAvgRisk")}
              value={
                overview.average_cohort_risk !== null
                  ? overview.average_cohort_risk * 100
                  : null
              }
              decimals={1}
              suffix="%"
              badgeText={
                retentionPct !== null
                  ? isAr
                    ? `استبقاء ${retentionPct}%`
                    : `${retentionPct}% retention`
                  : undefined
              }
              badgeColor={
                overview.average_cohort_risk !== null && overview.average_cohort_risk >= 0.7
                  ? "red"
                  : overview.average_cohort_risk !== null && overview.average_cohort_risk >= 0.4
                    ? "yellow"
                    : "green"
              }
              subtext={
                isAr
                  ? "متوسط احتمالية التسرب عبر الدفعة المحددة"
                  : "Mean dropout probability across screened cohort"
              }
              icon={<IconActivity size={16} stroke={1.8} />}
              accent="amber"
            />

            <AnimatedStatCard
              label={t("kpiActiveModel")}
              value={
                overview.active_model.test_accuracy !== null
                  ? overview.active_model.test_accuracy * 100
                  : null
              }
              decimals={1}
              suffix="%"
              fallbackText={overview.active_model.display_name}
              badgeText={
                overview.active_model.test_roc_auc !== null
                  ? `AUC ${overview.active_model.test_roc_auc.toFixed(3)}`
                  : undefined
              }
              badgeColor="teal"
              subtext={overview.active_model.display_name}
              icon={<IconCpu size={16} stroke={1.8} />}
              accent="neutral"
            />
          </SimpleGrid>

          {/* 12-Col Analytics Row: Needs Attention Today (5) + Single Cohort Risk Index (4) + Risk Distribution (3) */}
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, lg: 5 }}>
              <ImportantAlertsCard
                priorityStudents={overview.priority_students}
                overdueCases={overdueCasesQuery.data ?? []}
                canWrite={canWrite}
                onOpenCase={handleOpenCase}
              />
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 4 }}>
              <Card h="100%" p={20} className="acadion-hero-card" data-tint="brand">
                <Stack justify="space-between" h="100%" gap="sm">
                  <Box>
                    <Title order={2}>{t("cohortRiskIndex")}</Title>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {t("cohortRiskIndexDesc")}
                    </Text>
                  </Box>

                  <Group justify="center" py={4}>
                    <RiskGauge
                      probability={overview.average_cohort_risk ?? 0}
                      size="lg"
                      label="Average cohort dropout risk"
                    />
                  </Group>

                  <Box>
                    <Box
                      h={10}
                      mb="sm"
                      style={{
                        display: "flex",
                        gap: 2,
                        borderRadius: 999,
                        overflow: "hidden",
                      }}
                    >
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.low_risk_count),
                          backgroundColor: "var(--acadion-risk-low)",
                        }}
                      />
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.medium_risk_count),
                          backgroundColor: "var(--acadion-risk-medium)",
                        }}
                      />
                      <Box
                        style={{
                          flexGrow: Math.max(0.1, overview.high_risk_count),
                          backgroundColor: "var(--acadion-risk-high)",
                        }}
                      />
                    </Box>

                    <SimpleGrid cols={3} spacing="xs">
                      <Box
                        p={8}
                        style={{
                          borderRadius: 8,
                          backgroundColor: "var(--acadion-surface-subtle)",
                          border: "1px solid var(--acadion-border)",
                        }}
                      >
                        <Text fz={11} fw={600} c="var(--acadion-text-secondary)">
                          {t("lowRisk")}
                        </Text>
                        <Text fz={18} fw={800} c="var(--acadion-risk-low-text)" className="tabular-nums">
                          {overview.low_risk_count}
                        </Text>
                      </Box>
                      <Box
                        p={8}
                        style={{
                          borderRadius: 8,
                          backgroundColor: "var(--acadion-surface-subtle)",
                          border: "1px solid var(--acadion-border)",
                        }}
                      >
                        <Text fz={11} fw={600} c="var(--acadion-text-secondary)">
                          {t("mediumRisk")}
                        </Text>
                        <Text fz={18} fw={800} c="var(--acadion-risk-medium-text)" className="tabular-nums">
                          {overview.medium_risk_count}
                        </Text>
                      </Box>
                      <Box
                        p={8}
                        style={{
                          borderRadius: 8,
                          backgroundColor: "var(--acadion-surface-subtle)",
                          border: "1px solid var(--acadion-border)",
                        }}
                      >
                        <Text fz={11} fw={600} c="var(--acadion-text-secondary)">
                          {t("highRisk")}
                        </Text>
                        <Text fz={18} fw={800} c="var(--acadion-risk-high-text)" className="tabular-nums">
                          {overview.high_risk_count}
                        </Text>
                      </Box>
                    </SimpleGrid>
                  </Box>
                </Stack>
              </Card>
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 3 }}>
              <Card h="100%" p={20}>
                <Title order={2}>{t("riskDistribution")}</Title>
                <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
                  {t("riskDistributionDesc")}
                </Text>
                <Group justify="center" my="md">
                  <DonutChart
                    size={176}
                    thickness={22}
                    paddingAngle={3}
                    data={donutData}
                    tooltipDataSource="segment"
                    chartLabel={`${overview.screened_students} total`}
                  />
                </Group>
                <Stack gap={6}>
                  {overview.risk_distribution.map((item) => (
                    <Group key={item.risk_level} justify="space-between">
                      <Group gap={8}>
                        <Box
                          w={8}
                          h={8}
                          style={{
                            borderRadius: 2,
                            backgroundColor:
                              item.risk_level === "high"
                                ? "var(--acadion-risk-high)"
                                : item.risk_level === "medium"
                                  ? "var(--acadion-risk-medium)"
                                  : "var(--acadion-risk-low)",
                          }}
                        />
                        <Text fz={12}>{getRiskLabel(item.risk_level, locale)}</Text>
                      </Group>
                      <Text fz={12} fw={600} className="tabular-nums">
                        {item.count} ({item.percentage.toFixed(0)}%)
                      </Text>
                    </Group>
                  ))}
                </Stack>
              </Card>
            </Grid.Col>
          </Grid>

          {/* Interactive Student Constellation (1 dot per screened student, grouped by program) */}
          <StudentConstellationCard
            points={constellationQuery.data?.points ?? []}
            loading={constellationQuery.isLoading}
          />

          {/* 12-Col Secondary Row: Risk by Course (7) + Top Dropout Drivers (5) */}
          <Grid gutter="md">
            <Grid.Col span={{ base: 12, lg: 7 }}>
              <Card h="100%" p={20}>
                <Title order={2}>{t("riskByCourse")}</Title>
                <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
                  {t("riskByCourseDesc")}
                </Text>
                {courseBarData.length === 0 ? (
                  <Text fz={13} c="var(--acadion-text-secondary)" py="xl" ta="center">
                    No screened courses yet.
                  </Text>
                ) : (
                  <BarChart
                    h={280}
                    data={courseBarData}
                    dataKey="course"
                    orientation="vertical"
                    yAxisProps={{ width: 152 }}
                    xAxisProps={{ domain: [0, 100] }}
                    valueFormatter={(v) => `${v}%`}
                    series={[{ name: "Avg risk %", color: "cobalt.4" }]}
                    barProps={{ radius: [0, 6, 6, 0], barSize: 22 }}
                    gridAxis="x"
                    withTooltip
                  />
                )}
              </Card>
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 5 }}>
              <Card h="100%" p={20}>
                <Title order={2}>{t("topDrivers")}</Title>
                <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
                  {t("topDriversDesc")}
                </Text>
                {overview.top_drivers.length === 0 ? (
                  <Text fz={13} c="var(--acadion-text-secondary)">
                    Run batch screening to populate risk driver statistics.
                  </Text>
                ) : (
                  <Stack gap="sm">
                    {overview.top_drivers.map((d) => (
                      <Box key={d.code}>
                        <Group justify="space-between" mb={4}>
                          <Text fz={13} fw={500} truncate maw={260}>
                            {d.label}
                          </Text>
                          <Text fz={12} fw={600} className="tabular-nums">
                            {d.count} ({d.percentage.toFixed(0)}%)
                          </Text>
                        </Group>
                        <Progress value={Math.min(100, d.percentage)} size={6} color="cobalt.5" />
                      </Box>
                    ))}
                  </Stack>
                )}
              </Card>
            </Grid.Col>
          </Grid>

          {/* Full-Width "Needs attention" DataTable */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm" mb="sm">
                <Box>
                  <Title order={2}>{t("needsAttention")}</Title>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {t("needsAttentionDesc")}
                  </Text>
                </Box>

                <Group gap="xs">
                  <SegmentedControl
                    size="xs"
                    fullWidth={false}
                    value={density}
                    onChange={(v) => setDensity(v as "compact" | "normal")}
                    data={[
                      { label: "Normal", value: "normal" },
                      { label: "Compact", value: "compact" },
                    ]}
                  />
                  <Menu position="bottom-end" closeOnItemClick={false}>
                    <Menu.Target>
                      <Button variant="default" size="xs" leftSection={<IconColumns size={14} />}>
                        Columns
                      </Button>
                    </Menu.Target>
                    <Menu.Dropdown p="xs">
                      <Stack gap={6}>
                        {[
                          { key: "course", label: "Course" },
                          { key: "sem2_pass_rate", label: "Sem 1 / Sem 2 Pass" },
                          { key: "tuition", label: "Tuition status" },
                          { key: "case", label: "Case status" },
                        ].map((col) => (
                          <Checkbox
                            key={col.key}
                            size="xs"
                            label={col.label}
                            checked={!hiddenCols.includes(col.key)}
                            onChange={() => toggleColumn(col.key)}
                          />
                        ))}
                      </Stack>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
              </Group>

              {/* Tier Filter Chips + Search & Filters */}
              <Group justify="space-between" wrap="wrap" gap="sm">
                <Chip.Group
                  multiple={false}
                  value={tierFilter}
                  onChange={(v) => {
                    setTierFilter(v);
                    setPage(1);
                  }}
                >
                  <Group gap={6}>
                    <Chip value="all" size="xs" variant="light">
                      {t("allTiers")}
                    </Chip>
                    <Chip value="high" size="xs" color="red" variant="light">
                      {t("highRisk")}
                    </Chip>
                    <Chip value="medium" size="xs" color="yellow" variant="light">
                      {t("mediumRisk")}
                    </Chip>
                    <Chip value="low" size="xs" color="green" variant="light">
                      {t("lowRisk")}
                    </Chip>
                  </Group>
                </Chip.Group>

                <Group gap="xs" wrap="wrap">
                  <TextInput
                    size="xs"
                    w={190}
                    placeholder="Search Student ID..."
                    leftSection={<IconSearch size={14} />}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.currentTarget.value);
                      setPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={190}
                    searchable
                    allowDeselect={false}
                    placeholder="Course"
                    data={COURSE_FILTER_DATA}
                    value={courseFilter}
                    onChange={(v) => {
                      setCourseFilter(v ?? "");
                      setPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={160}
                    allowDeselect={false}
                    data={[
                      { value: "", label: "All financial" },
                      { value: "any_financial", label: "Overdue or Debtor" },
                      { value: "overdue", label: "Tuition overdue" },
                      { value: "debtor", label: "Debtor flagged" },
                      { value: "clear", label: "Financially current" },
                    ]}
                    value={financialFilter}
                    onChange={(v) => {
                      setFinancialFilter(v ?? "");
                      setPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={150}
                    allowDeselect={false}
                    data={[
                      { value: "", label: "All cases" },
                      { value: "none", label: "No active case" },
                      { value: "new", label: "New" },
                      { value: "contacted", label: "Contacted" },
                      { value: "in_progress", label: "In progress" },
                      { value: "resolved", label: "Resolved" },
                    ]}
                    value={caseFilter}
                    onChange={(v) => {
                      setCaseFilter(v ?? "");
                      setPage(1);
                    }}
                  />
                </Group>
              </Group>
            </Box>

            <DataTable
              withTableBorder={false}
              borderRadius={0}
              highlightOnHover
              verticalSpacing={density === "compact" ? "xs" : "sm"}
              horizontalSpacing="md"
              fetching={studentsQuery.isLoading}
              records={studentsQuery.data?.items ?? []}
              totalRecords={studentsQuery.data?.total ?? 0}
              recordsPerPage={15}
              page={page}
              onPageChange={setPage}
              sortStatus={sortStatus}
              onSortStatusChange={setSortStatus}
              noRecordsText="No students match the current filters."
              minHeight={240}
              columns={[
                {
                  accessor: "external_student_id",
                  title: "Student",
                  sortable: true,
                  render: (st) => (
                    <Box>
                      <Text ff="monospace" fz={13} fw={600} lh={1.3}>
                        {maskStudentId(st.external_student_id, maskIds)}
                      </Text>
                      <Text fz={12} c="var(--acadion-text-secondary)" lh={1.3}>
                        Age {st.age_at_enrollment} ·{" "}
                        {st.scholarship_holder === 1 ? "Scholarship" : "No scholarship"}
                      </Text>
                    </Box>
                  ),
                },
                {
                  accessor: "course",
                  title: "Course",
                  hidden: hiddenCols.includes("course"),
                  render: (st) => <Text fz={13}>{getCourseLabel(st.course, locale)}</Text>,
                },
                {
                  accessor: "sem2_pass_rate",
                  title: "Sem 1 / Sem 2 Pass",
                  sortable: true,
                  hidden: hiddenCols.includes("sem2_pass_rate"),
                  render: (st) => (
                    <Box w={116}>
                      <Text ff="monospace" fz={12} fw={500} className="tabular-nums" mb={4}>
                        {formatPct(st.sem1_pass_rate, 0)} → {formatPct(st.sem2_pass_rate, 0)}
                      </Text>
                      <Progress
                        value={Math.round(st.sem2_pass_rate * 100)}
                        size={4}
                        color={st.sem2_pass_rate < 0.5 ? "red" : "cobalt.5"}
                      />
                    </Box>
                  ),
                },
                {
                  accessor: "tuition",
                  title: "Tuition",
                  hidden: hiddenCols.includes("tuition"),
                  render: (st) =>
                    st.tuition_fees_up_to_date === 0 ? (
                      <Text fz={12} fw={600} c="var(--acadion-risk-high-text)">
                        Overdue
                      </Text>
                    ) : st.debtor === 1 ? (
                      <Text fz={12} fw={600} c="var(--acadion-risk-medium-text)">
                        Debtor
                      </Text>
                    ) : (
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        Current
                      </Text>
                    ),
                },
                {
                  accessor: "risk",
                  title: "Risk",
                  sortable: true,
                  textAlign: "right",
                  render: (st) =>
                    st.latest_prediction ? (
                      <Group justify="flex-end" gap="xs" wrap="nowrap">
                        <RiskBadge
                          level={st.latest_prediction.risk_level as RiskLevel}
                          probability={st.latest_prediction.dropout_probability}
                          size="sm"
                        />
                      </Group>
                    ) : (
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        Unscreened
                      </Text>
                    ),
                },
                {
                  accessor: "case",
                  title: "Case",
                  hidden: hiddenCols.includes("case"),
                  render: (st) =>
                    st.active_case_status ? (
                      <CaseStatusPill status={st.active_case_status as CaseStatus} />
                    ) : (
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        None
                      </Text>
                    ),
                },
                {
                  accessor: "actions",
                  title: "",
                  textAlign: "right",
                  width: 56,
                  render: (st) => (
                    <Menu position="bottom-end" width={170}>
                      <Menu.Target>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="sm"
                          aria-label={`Actions for ${st.external_student_id}`}
                        >
                          <IconDots size={16} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          leftSection={<IconFileText size={14} />}
                          onClick={() => setReportStudentId(st.id)}
                        >
                          {t("previewReport")}
                        </Menu.Item>
                        <Menu.Item
                          leftSection={<IconPrinter size={14} />}
                          onClick={() => router.push(`/students/${st.id}/report`)}
                        >
                          {t("fullReportPdf")}
                        </Menu.Item>
                        <Menu.Item
                          leftSection={<IconArrowRight size={14} />}
                          onClick={() => router.push(`/students/${st.id}`)}
                        >
                          {t("inspectStudent")}
                        </Menu.Item>
                        {canWrite && !st.active_case_id && (
                          <Menu.Item
                            leftSection={<IconBriefcase size={14} />}
                            onClick={() => handleOpenCase(st.id)}
                          >
                            {t("openCase")}
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  ),
                },
              ]}
            />
          </Card>
        </Stack>
      )}

      <Drawer
        opened={Boolean(reportStudentId)}
        onClose={() => setReportStudentId(null)}
        position="right"
        size="xl"
        title="Student Early-Warning & Improvement Report"
      >
        {reportStudentId && <StudentReportView studentId={reportStudentId} compactDrawer />}
      </Drawer>
    </AppShell>
  );
}
