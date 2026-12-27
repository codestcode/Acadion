"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  FileButton,
  Group,
  Menu,
  Paper,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Stepper,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { DataTable } from "mantine-datatable";
import {
  IconAlertCircle,
  IconArrowRight,
  IconBriefcase,
  IconCircleCheck,
  IconDots,
  IconDownload,
  IconFileSpreadsheet,
  IconFileText,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconSearch,
  IconUpload,
} from "@tabler/icons-react";
import { apiDownloadCsv, apiRequest, ApiError } from "@/lib/api";
import { downloadCsvTemplate } from "@/lib/csv";
import { getCourseLabel, MODEL_DISPLAY_NAMES } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import type {
  BatchJob,
  CaseStatus,
  CohortSummary,
  CsvUploadResponse,
  PaginatedStudents,
  RiskLevel,
  ServableModelKey,
  StudentListItem,
} from "@/types/api";

const MODEL_OPTIONS = [
  {
    group: "All Students (Dropout vs. Not Dropout)",
    items: [
      { value: "lightgbm", label: MODEL_DISPLAY_NAMES.lightgbm },
      { value: "ensemble", label: MODEL_DISPLAY_NAMES.ensemble },
      { value: "mlp", label: MODEL_DISPLAY_NAMES.mlp },
      { value: "tabular_resnet", label: MODEL_DISPLAY_NAMES.tabular_resnet },
    ],
  },
  {
    group: "Confirmed Outcomes (Dropout vs. Graduate · 93.8% Acc)",
    items: [
      { value: "confirmed_ensemble", label: `${MODEL_DISPLAY_NAMES.confirmed_ensemble} (93.8%)` },
      { value: "confirmed_lightgbm", label: `${MODEL_DISPLAY_NAMES.confirmed_lightgbm} (93.7%)` },
    ],
  },
];

export default function BatchScreeningPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { activeModel, setActiveModel, demoMode, maskIds } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const [selectedCohortId, setSelectedCohortId] = React.useState("");
  const [showCreateCohort, setShowCreateCohort] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newYear, setNewYear] = React.useState("2026-2027");

  const [dragActive, setDragActive] = React.useState(false);
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [validationResult, setValidationResult] = React.useState<CsvUploadResponse | null>(null);
  const [uploading, setUploading] = React.useState(false);

  const [activeJobId, setActiveJobId] = React.useState<string | null>(null);
  const [startingScreen, setStartingScreen] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);

  const [search, setSearch] = React.useState("");
  const [tierFilter, setTierFilter] = React.useState<string>("");
  const [sort, setSort] = React.useState<string>("risk_desc");
  const [page, setPage] = React.useState(1);
  const [selectedRecords, setSelectedRecords] = React.useState<StudentListItem[]>([]);
  const [bulkCreating, setBulkCreating] = React.useState(false);

  const cohortsQuery = useQuery<CohortSummary[]>({
    queryKey: ["cohorts", demoMode],
    queryFn: () => apiRequest<CohortSummary[]>(`/api/v1/cohorts?is_demo=${demoMode}`),
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    const list = cohortsQuery.data ?? [];
    if (list.length > 0 && !list.some((c) => c.id === selectedCohortId)) {
      setSelectedCohortId(list[0]!.id);
    } else if (list.length === 0) {
      setSelectedCohortId("");
    }
  }, [cohortsQuery.data, selectedCohortId]);

  const jobQuery = useQuery<BatchJob>({
    queryKey: ["batch-job", activeJobId],
    queryFn: () => apiRequest<BatchJob>(`/api/v1/batch-jobs/${activeJobId}`),
    enabled: Boolean(activeJobId),
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "queued" || st === "running" ? 1000 : false;
    },
  });

  const prevStatus = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    const st = jobQuery.data?.status;
    if (st && st !== prevStatus.current) {
      if (st === "done") {
        notifications.show({
          title: "Screening complete",
          message: `${jobQuery.data?.processed} students scored.`,
          color: "green",
        });
        queryClient.invalidateQueries({ queryKey: ["batch-students"] });
        queryClient.invalidateQueries({ queryKey: ["cohorts"] });
        queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
      } else if (st === "failed") {
        notifications.show({ title: "Screening failed", message: "Inspect job errors.", color: "red" });
      } else if (st === "cancelled") {
        notifications.show({ title: "Screening cancelled", message: "Job stopped.", color: "yellow" });
      }
      prevStatus.current = st;
    }
  }, [jobQuery.data?.status, jobQuery.data?.processed, queryClient]);

  const studentsQuery = useQuery<PaginatedStudents>({
    queryKey: ["batch-students", selectedCohortId, search, tierFilter, sort, page],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("cohort_id", selectedCohortId);
      params.set("sort", sort);
      params.set("page", String(page));
      params.set("page_size", "25");
      if (search.trim()) params.set("search", search.trim());
      if (tierFilter) params.set("risk_level", tierFilter);
      return apiRequest<PaginatedStudents>(`/api/v1/students?${params.toString()}`);
    },
    enabled: Boolean(user && selectedCohortId),
  });

  const activeCohort = (cohortsQuery.data ?? []).find((c) => c.id === selectedCohortId);
  const job = jobQuery.data;
  const jobPct = job && job.total > 0 ? Math.round((job.processed / job.total) * 100) : 0;

  // Stepper active index: 0 Upload, 1 Validate, 2 Screen, 3 Results
  const stepperIndex = React.useMemo(() => {
    if ((activeCohort?.screened_count ?? 0) > 0 || job?.status === "done") return 3;
    if (job && (job.status === "queued" || job.status === "running")) return 2;
    if (validationResult && !validationResult.dry_run && validationResult.valid) return 2;
    if (validationResult) return 1;
    if ((activeCohort?.student_count ?? 0) > 0) return 2;
    return 0;
  }, [activeCohort, job, validationResult]);

  const handleQuickCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const created = await apiRequest<CohortSummary>("/api/v1/cohorts", {
        method: "POST",
        body: { name: newName.trim(), academic_year: newYear.trim() },
      });
      notifications.show({ title: "Cohort created", message: created.name, color: "green" });
      setNewName("");
      setShowCreateCohort(false);
      await queryClient.invalidateQueries({ queryKey: ["cohorts"] });
      setSelectedCohortId(created.id);
    } catch (err) {
      notifications.show({
        title: "Error",
        message: err instanceof ApiError ? err.message : "Could not create cohort.",
        color: "red",
      });
    }
  };

  const validateFile = async (file: File | null) => {
    if (!file) return;
    if (!selectedCohortId) {
      notifications.show({
        title: "Select a cohort",
        message: "Create or select a cohort before uploading a CSV.",
        color: "yellow",
      });
      return;
    }
    setPendingFile(file);
    setUploading(true);
    setValidationResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest<CsvUploadResponse>(
        `/api/v1/cohorts/${selectedCohortId}/upload?dry_run=true`,
        { method: "POST", formData: fd, timeoutMs: 60_000 }
      );
      setValidationResult(res);
      notifications.show({
        title: res.valid ? "CSV validated" : "Validation issues found",
        message: res.valid
          ? `${res.total_rows} rows ready to import.`
          : `${res.errors.length} row error(s) detected.`,
        color: res.valid ? "green" : "red",
      });
    } catch (err) {
      notifications.show({
        title: "Validation failed",
        message: err instanceof ApiError ? err.message : "Could not validate CSV.",
        color: "red",
      });
    } finally {
      setUploading(false);
    }
  };

  const confirmImport = async () => {
    if (!pendingFile || !selectedCohortId) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", pendingFile);
      const res = await apiRequest<CsvUploadResponse>(
        `/api/v1/cohorts/${selectedCohortId}/upload`,
        { method: "POST", formData: fd, timeoutMs: 60_000 }
      );
      setValidationResult(res);
      if (res.valid) {
        notifications.show({
          title: "Students imported",
          message: `${res.inserted_count} students added to cohort.`,
          color: "green",
        });
        setPendingFile(null);
        queryClient.invalidateQueries({ queryKey: ["batch-students"] });
        queryClient.invalidateQueries({ queryKey: ["cohorts"] });
      }
    } catch (err) {
      notifications.show({
        title: "Import failed",
        message: err instanceof ApiError ? err.message : "Could not import CSV.",
        color: "red",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleStartScreen = async () => {
    if (!selectedCohortId) return;
    setStartingScreen(true);
    try {
      const createdJob = await apiRequest<BatchJob>(`/api/v1/cohorts/${selectedCohortId}/screen`, {
        method: "POST",
        body: { model_name: activeModel },
      });
      setActiveJobId(createdJob.id);
      prevStatus.current = createdJob.status;
      notifications.show({
        title: "Batch screening started",
        message: `Scoring cohort with ${MODEL_DISPLAY_NAMES[activeModel]}.`,
        color: "cobalt",
      });
    } catch (err) {
      notifications.show({
        title: "Could not start screening",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setStartingScreen(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    setCancelling(true);
    try {
      await apiRequest(`/api/v1/batch-jobs/${activeJobId}/cancel`, { method: "POST" });
      queryClient.invalidateQueries({ queryKey: ["batch-job", activeJobId] });
    } catch (err) {
      notifications.show({
        title: "Cancel failed",
        message: err instanceof ApiError ? err.message : "Could not cancel job.",
        color: "red",
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleBulkCreateCases = async () => {
    if (selectedRecords.length === 0) return;
    setBulkCreating(true);
    try {
      const res = await apiRequest<{ created: unknown[]; skipped_student_ids: string[] }>(
        "/api/v1/cases/bulk",
        {
          method: "POST",
          body: { student_ids: selectedRecords.map((r) => r.id) },
        }
      );
      notifications.show({
        title: "Cases created",
        message: `Opened ${res.created.length} case(s)${res.skipped_student_ids.length > 0 ? ` · ${res.skipped_student_ids.length} skipped` : ""}.`,
        color: "green",
      });
      setSelectedRecords([]);
      queryClient.invalidateQueries({ queryKey: ["batch-students"] });
    } catch (err) {
      notifications.show({
        title: "Bulk action failed",
        message: err instanceof ApiError ? err.message : "Could not create cases.",
        color: "red",
      });
    } finally {
      setBulkCreating(false);
    }
  };

  const handleExport = async () => {
    if (!selectedCohortId) return;
    try {
      const qs = tierFilter ? `?risk_level=${tierFilter}` : "";
      await apiDownloadCsv(
        `/api/v1/cohorts/${selectedCohortId}/export${qs}`,
        `acadion-outreach-${selectedCohortId.slice(0, 8)}.csv`
      );
      notifications.show({ title: "CSV exported", message: "Outreach list downloaded.", color: "green" });
    } catch {
      notifications.show({ title: "Export failed", message: "Could not download CSV.", color: "red" });
    }
  };

  const cohortSelectData = (cohortsQuery.data ?? []).map((c) => ({
    value: c.id,
    label: isAr
      ? `${c.name} (${c.academic_year}) — ${c.student_count} طالب`
      : `${c.name} (${c.academic_year}) — ${c.student_count} students`,
  }));

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "الفحص الجماعي" : "Batch Screening"}
        description={
          isAr
            ? "ارفع ملف CSV للدفعة، تحقق من الأعمدة الـ ٣٦ قبل الفحص، قيّم الطلاب على دفعات، وصدّر قائمة التواصل."
            : "Upload a cohort CSV, validate all 36 features before screening, score students in chunks, and export a prioritized outreach list."
        }
        action={
          <>
            <Button
              variant="default"
              leftSection={<IconDownload size={15} />}
              onClick={downloadCsvTemplate}
            >
              {isAr ? "تحميل القالب" : "Download template"}
            </Button>
            {canWrite && (
              <Button
                variant="default"
                leftSection={<IconPlus size={15} />}
                onClick={() => setShowCreateCohort((v) => !v)}
              >
                {isAr ? "دفعة جديدة" : "New cohort"}
              </Button>
            )}
          </>
        }
      />

      <Stack gap="md">
        {/* Workflow Stepper */}
        <Card p="md">
          <Stepper active={stepperIndex} size="sm" allowNextStepsSelect={false}>
            <Stepper.Step
              label={isAr ? "رفع الملف" : "Upload"}
              description={isAr ? "اختر الدفعة وملف CSV" : "Select cohort & CSV"}
            />
            <Stepper.Step
              label={isAr ? "التحقق" : "Validate"}
              description={isAr ? "فحص الأعمدة الـ ٣٦" : "36-column schema check"}
            />
            <Stepper.Step
              label={isAr ? "الفحص" : "Screen"}
              description={isAr ? "حساب احتمال ترك الدراسة" : "Chunked ML inference"}
            />
            <Stepper.Step
              label={isAr ? "النتائج" : "Results"}
              description={isAr ? "التصدير وحالات المتابعة" : "Outreach & bulk cases"}
            />
          </Stepper>
        </Card>

        {/* Inline Quick Create Cohort */}
        {showCreateCohort && canWrite && (
          <Card>
            <form onSubmit={handleQuickCreate}>
              <Group align="flex-end" wrap="wrap" gap="md">
                <TextInput
                  label={isAr ? "اسم الدفعة" : "Cohort name"}
                  placeholder={isAr ? "دفعة الهندسة ٢٠٢٦" : "Fall 2026 Engineering"}
                  required
                  style={{ flex: 1, minWidth: 220 }}
                  value={newName}
                  onChange={(e) => setNewName(e.currentTarget.value)}
                />
                <TextInput
                  label={isAr ? "العام الدراسي" : "Academic year"}
                  placeholder="2026-2027"
                  required
                  w={160}
                  value={newYear}
                  onChange={(e) => setNewYear(e.currentTarget.value)}
                />
                <Button type="submit">{isAr ? "إنشاء الدفعة" : "Create cohort"}</Button>
                <Button variant="subtle" onClick={() => setShowCreateCohort(false)}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
              </Group>
            </form>
          </Card>
        )}

        {/* Upload + Screen Controls */}
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
          <Card>
            <Stack gap="md">
              <Group justify="space-between" align="flex-end" wrap="wrap" gap="sm">
                <Box>
                  <Title order={2}>{isAr ? "رفع ملف CSV والتحقق منه" : "Upload & Validate CSV"}</Title>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {isAr
                      ? "يقبل أسماء الأعمدة القياسية أو UCI 697 (بحد أقصى 10 ميجابايت و10,000 صف)."
                      : "Accepts snake_case or UCI 697 headers (max 10 MB, 10,000 rows)."}
                  </Text>
                </Box>
                <Select
                  aria-label="Target cohort"
                  w={260}
                  placeholder={isAr ? "اختر الدفعة" : "Select cohort"}
                  data={cohortSelectData}
                  value={selectedCohortId || null}
                  onChange={(v) => {
                    setSelectedCohortId(v ?? "");
                    setValidationResult(null);
                    setPendingFile(null);
                    setPage(1);
                  }}
                />
              </Group>

              {canWrite && (
                <Paper
                  p="xl"
                  ta="center"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const f = e.dataTransfer.files[0];
                    if (f) void validateFile(f);
                  }}
                  style={{
                    borderRadius: 8,
                    border: `2px dashed ${dragActive ? "var(--acadion-primary)" : "var(--acadion-border)"}`,
                    backgroundColor: dragActive ? "var(--acadion-primary-tint)" : "var(--acadion-canvas)",
                    transition: "border-color 150ms ease, background-color 150ms ease",
                  }}
                >
                  <Stack align="center" gap="xs">
                    <IconFileSpreadsheet size={28} stroke={1.6} color="var(--acadion-text-secondary)" />
                    <Text fz={14} fw={500}>
                      {pendingFile
                        ? pendingFile.name
                        : isAr
                          ? "اسحب وأفلت ملف CSV للطلاب هنا"
                          : "Drag and drop a student CSV file here"}
                    </Text>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "يُجرى التحقق على مستوى كل صف قبل استيراد أي سجل."
                        : "Row-level validation runs before any records are imported."}
                    </Text>
                    <FileButton onChange={validateFile} accept=".csv,text/csv">
                      {(props) => (
                        <Button
                          {...props}
                          variant="default"
                          size="xs"
                          mt={4}
                          leftSection={<IconUpload size={14} />}
                          loading={uploading}
                          disabled={!selectedCohortId}
                        >
                          {isAr ? "اختر ملف CSV" : "Choose CSV file"}
                        </Button>
                      )}
                    </FileButton>
                  </Stack>
                </Paper>
              )}

              {validationResult && (
                <Stack gap="sm">
                  <Alert
                    color={validationResult.valid ? "green" : "red"}
                    variant="light"
                    icon={
                      validationResult.valid ? (
                        <IconCircleCheck size={16} />
                      ) : (
                        <IconAlertCircle size={16} />
                      )
                    }
                  >
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                      <Text fz={13}>
                        {validationResult.valid
                          ? validationResult.dry_run
                            ? `Validated ${validationResult.total_rows} rows with 0 errors.`
                            : `Imported ${validationResult.inserted_count} students.`
                          : `Found ${validationResult.errors.length} validation error(s).`}
                      </Text>
                      {validationResult.valid && validationResult.dry_run && pendingFile && (
                        <Button size="xs" loading={uploading} onClick={confirmImport}>
                          Import {validationResult.total_rows} students
                        </Button>
                      )}
                    </Group>
                  </Alert>

                  {validationResult.errors.length > 0 && (
                    <Box mah={200} style={{ overflowY: "auto", border: "1px solid var(--acadion-border)", borderRadius: 6 }}>
                      <Table striped highlightOnHover fz={12}>
                        <Table.Thead>
                          <Table.Tr>
                            <Table.Th>Row</Table.Th>
                            <Table.Th>Column</Table.Th>
                            <Table.Th>Reason</Table.Th>
                          </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                          {validationResult.errors.slice(0, 50).map((err, i) => (
                            <Table.Tr key={`${err.row}-${err.column}-${i}`}>
                              <Table.Td ff="monospace">{err.row}</Table.Td>
                              <Table.Td ff="monospace">{err.column}</Table.Td>
                              <Table.Td>{err.reason}</Table.Td>
                            </Table.Tr>
                          ))}
                        </Table.Tbody>
                      </Table>
                    </Box>
                  )}
                </Stack>
              )}
            </Stack>
          </Card>

          <Card>
            <Stack justify="space-between" h="100%" gap="md">
              <Stack gap="md">
                <Box>
                  <Title order={2}>{isAr ? "تشغيل فحص الدفعة" : "Run Cohort Screening"}</Title>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {isAr
                      ? "يقيّم الطلاب النشطين على دفعات في الخلفية مع إمكانية الإلغاء."
                      : "Scores active students in background chunks with cooperative cancellation."}
                  </Text>
                </Box>

                <Select
                  label={isAr ? "نموذج التقييم" : "Inference model"}
                  allowDeselect={false}
                  data={MODEL_OPTIONS}
                  value={activeModel}
                  onChange={(v) => {
                    if (v) setActiveModel(v as ServableModelKey);
                  }}
                />

                {activeCohort && (
                  <SimpleGrid
                    cols={3}
                    spacing="xs"
                    p="sm"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-canvas)",
                      border: "1px solid var(--acadion-border)",
                    }}
                  >
                    <Box ta="center">
                      <Text fz={11} c="var(--acadion-text-secondary)">
                        {isAr ? "الطلاب" : "Students"}
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {activeCohort.student_count}
                      </Text>
                    </Box>
                    <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                      <Text fz={11} c="var(--acadion-text-secondary)">
                        {isAr ? "المفحوصون" : "Screened"}
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {activeCohort.screened_count}
                      </Text>
                    </Box>
                    <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                      <Text fz={11} c="var(--acadion-text-secondary)">
                        {isAr ? "خطر مرتفع" : "High-risk"}
                      </Text>
                      <Text fz={16} fw={600} c="var(--acadion-risk-high-text)" className="tabular-nums">
                        {activeCohort.high_risk_count}
                      </Text>
                    </Box>
                  </SimpleGrid>
                )}

                {job && (
                  <Box
                    p="sm"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-canvas)",
                      border: "1px solid var(--acadion-border)",
                    }}
                  >
                    <Group justify="space-between" mb={6}>
                      <Badge size="sm" variant="light">
                        Status: {job.status}
                      </Badge>
                      <Text fz={12} fw={600} className="tabular-nums">
                        {job.processed} / {job.total} ({jobPct}%)
                      </Text>
                    </Group>
                    <Progress value={jobPct} size="sm" animated={job.status === "running"} />
                    {(job.status === "queued" || job.status === "running") && (
                      <Button
                        mt="xs"
                        size="xs"
                        variant="default"
                        leftSection={<IconPlayerStop size={13} />}
                        loading={cancelling}
                        onClick={handleCancelJob}
                      >
                        Cancel job
                      </Button>
                    )}
                  </Box>
                )}
              </Stack>

              <Group gap="xs">
                {canWrite && (
                  <Button
                    flex={1}
                    leftSection={<IconPlayerPlay size={15} />}
                    loading={startingScreen}
                    disabled={!selectedCohortId || (activeCohort?.student_count ?? 0) === 0}
                    onClick={handleStartScreen}
                  >
                    {isAr ? "فحص الدفعة" : "Screen cohort"}
                  </Button>
                )}
                <Button
                  variant="default"
                  leftSection={<IconDownload size={15} />}
                  disabled={!selectedCohortId || (activeCohort?.student_count ?? 0) === 0}
                  onClick={handleExport}
                >
                  {isAr ? "تصدير قائمة التواصل CSV" : "Export outreach CSV"}
                </Button>
              </Group>
            </Stack>
          </Card>
        </SimpleGrid>

        {/* Results DataTable */}
        {selectedCohortId && (
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Group justify="space-between" wrap="wrap" gap="sm">
                <Group gap="xs" wrap="wrap">
                  <TextInput
                    size="xs"
                    w={200}
                    placeholder={isAr ? "بحث برقم الطالب..." : "Search Student ID..."}
                    leftSection={<IconSearch size={14} />}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.currentTarget.value);
                      setPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={150}
                    allowDeselect={false}
                    data={[
                      { value: "", label: isAr ? "جميع الفئات" : "All tiers" },
                      { value: "high", label: isAr ? "خطر مرتفع" : "High risk" },
                      { value: "medium", label: isAr ? "خطر متوسط" : "Medium risk" },
                      { value: "low", label: isAr ? "خطر منخفض" : "Low risk" },
                    ]}
                    value={tierFilter}
                    onChange={(v) => {
                      setTierFilter(v ?? "");
                      setPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={190}
                    allowDeselect={false}
                    data={[
                      { value: "risk_desc", label: isAr ? "الأعلى خطراً أولاً" : "Highest risk first" },
                      { value: "risk_asc", label: isAr ? "الأقل خطراً أولاً" : "Lowest risk first" },
                      { value: "sem2_pass_rate_asc", label: isAr ? "الأقل نجاحاً في الفصل ٢" : "Lowest Sem 2 pass rate" },
                    ]}
                    value={sort}
                    onChange={(v) => setSort(v ?? "risk_desc")}
                  />
                </Group>

                {canWrite && selectedRecords.length > 0 && (
                  <Button
                    size="xs"
                    leftSection={<IconBriefcase size={14} />}
                    loading={bulkCreating}
                    onClick={handleBulkCreateCases}
                  >
                    {isAr
                      ? `فتح حالات متابعة للمحددين (${selectedRecords.length})`
                      : `Create cases for selected (${selectedRecords.length})`}
                  </Button>
                )}
              </Group>
            </Box>

            <DataTable
              withTableBorder={false}
              borderRadius={0}
              highlightOnHover
              verticalSpacing="sm"
              horizontalSpacing="md"
              fetching={studentsQuery.isLoading}
              records={studentsQuery.data?.items ?? []}
              totalRecords={studentsQuery.data?.total ?? 0}
              recordsPerPage={25}
              page={page}
              onPageChange={setPage}
              selectedRecords={canWrite ? selectedRecords : undefined}
              onSelectedRecordsChange={canWrite ? setSelectedRecords : undefined}
              noRecordsText={
                isAr
                  ? "لا يوجد طلاب في هذه الدفعة يطابقون الفلتر الحالي."
                  : "No students in this cohort match the current filters."
              }
              minHeight={220}
              columns={[
                {
                  accessor: "external_student_id",
                  title: isAr ? "رقم الطالب" : "Student ID",
                  render: (st) => (
                    <Text ff="monospace" fz={13} fw={600}>
                      {maskStudentId(st.external_student_id, maskIds)}
                    </Text>
                  ),
                },
                {
                  accessor: "course",
                  title: isAr ? "التخصص" : "Course",
                  render: (st) => <Text fz={13}>{getCourseLabel(st.course, locale)}</Text>,
                },
                {
                  accessor: "sem2_pass_rate",
                  title: isAr ? "الفصل ١ / الفصل ٢" : "Sem 1 / Sem 2",
                  render: (st) => (
                    <Text ff="monospace" fz={12} className="tabular-nums">
                      {formatPct(st.sem1_pass_rate, 0)} / {formatPct(st.sem2_pass_rate, 0)}
                    </Text>
                  ),
                },
                {
                  accessor: "risk",
                  title: isAr ? "احتمال ترك الدراسة" : "Risk",
                  textAlign: "right",
                  render: (st) =>
                    st.latest_prediction ? (
                      <RiskBadge
                        level={st.latest_prediction.risk_level as RiskLevel}
                        probability={st.latest_prediction.dropout_probability}
                        size="sm"
                      />
                    ) : (
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        {isAr ? "بانتظار الفحص" : "Pending"}
                      </Text>
                    ),
                },
                {
                  accessor: "case",
                  title: isAr ? "حالة المتابعة" : "Case",
                  render: (st) =>
                    st.active_case_status ? (
                      <CaseStatusPill status={st.active_case_status as CaseStatus} />
                    ) : (
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        —
                      </Text>
                    ),
                },
                {
                  accessor: "actions",
                  title: "",
                  width: 52,
                  textAlign: "right",
                  render: (st) => (
                    <Menu position="bottom-end" width={160}>
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" size="sm">
                          <IconDots size={16} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item
                          leftSection={<IconFileText size={14} />}
                          onClick={() => router.push(`/students/${st.id}/report`)}
                        >
                          {isAr ? "تقرير الإنذار (PDF)" : "Warning report (PDF)"}
                        </Menu.Item>
                        <Menu.Item
                          leftSection={<IconArrowRight size={14} />}
                          onClick={() => router.push(`/students/${st.id}`)}
                        >
                          {isAr ? "عرض ملف الطالب" : "Inspect student"}
                        </Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  ),
                },
              ]}
            />
          </Card>
        )}
      </Stack>
    </AppShell>
  );
}
