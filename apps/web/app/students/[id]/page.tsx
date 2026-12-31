"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Card,
  Group,
  Progress,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { BarChart, LineChart } from "@mantine/charts";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconArrowLeft,
  IconBriefcase,
  IconFileText,
  IconGitCompare,
  IconMessagePlus,
  IconRefresh,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import {
  APPLICATION_MODE_LABELS,
  CASE_STATUS_LABELS,
  getCourseLabel,
  getOptionLabel,
  MARITAL_STATUS_LABELS,
  MODEL_DISPLAY_NAMES,
  PREVIOUS_QUALIFICATION_LABELS,
} from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import { InterventionTag } from "@/components/acadion/intervention-tag";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { RiskGauge } from "@/components/acadion/risk-gauge";
import { WhatIfPanel } from "@/components/features/what-if-panel";
import { ProfessorAiPanel } from "@/components/features/professor-ai-panel";
import { ProfessorWorkspacePanel } from "@/components/features/professor-workspace-panel";
import type {
  CaseDetail,
  CaseStatus,
  CompareModelsResponse,
  PredictionRecord,
  ServableModelKey,
  StudentDetail,
} from "@/types/api";

export default function StudentDetailPage() {
  const params = useParams<{ id: string }>();
  const studentId = params?.id ?? "";
  const { user } = useAuth();
  const { activeModel, maskIds } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const [activeTab, setActiveTab] = React.useState<string | null>("summary");
  const [comparison, setComparison] = React.useState<CompareModelsResponse | null>(null);
  const [comparing, setComparing] = React.useState(false);
  const [openingCase, setOpeningCase] = React.useState(false);
  const [noteBody, setNoteBody] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);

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

  const activeCaseId = studentQuery.data?.active_case_id ?? null;

  const caseDetailQuery = useQuery<CaseDetail>({
    queryKey: ["case-detail", activeCaseId],
    queryFn: () => apiRequest<CaseDetail>(`/api/v1/cases/${activeCaseId}`),
    enabled: Boolean(user && activeCaseId),
  });

  const student = studentQuery.data;
  const latest = student?.latest_prediction;
  const history = historyQuery.data ?? [];

  const handleCompare = async () => {
    if (!student) return;
    setComparing(true);
    try {
      const res = await apiRequest<CompareModelsResponse>("/api/v1/predict/compare", {
        method: "POST",
        body: student.features,
      });
      setComparison(res);
    } catch (err) {
      notifications.show({
        title: "Comparison failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setComparing(false);
    }
  };

  const handleOpenCase = async () => {
    if (!student) return;
    setOpeningCase(true);
    try {
      await apiRequest("/api/v1/cases", { method: "POST", body: { student_id: student.id } });
      notifications.show({ title: "Case opened", message: "Advisor case created.", color: "green" });
      queryClient.invalidateQueries({ queryKey: ["student-detail", studentId] });
      setActiveTab("case");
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

  const handleAddNote = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeCaseId || !noteBody.trim()) return;
    setSavingNote(true);
    try {
      await apiRequest(`/api/v1/cases/${activeCaseId}/notes`, {
        method: "POST",
        body: { body: noteBody.trim() },
      });
      setNoteBody("");
      notifications.show({ title: "Note saved", message: "Advisor note recorded.", color: "green" });
      queryClient.invalidateQueries({ queryKey: ["case-detail", activeCaseId] });
    } catch (err) {
      notifications.show({
        title: "Failed",
        message: err instanceof ApiError ? err.message : "Could not save note.",
        color: "red",
      });
    } finally {
      setSavingNote(false);
    }
  };

  const handleCaseStatus = async (status: CaseStatus) => {
    if (!activeCaseId) return;
    try {
      await apiRequest(`/api/v1/cases/${activeCaseId}/status`, {
        method: "PATCH",
        body: { status },
      });
      notifications.show({
        title: "Status updated",
        message: CASE_STATUS_LABELS[status],
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["case-detail", activeCaseId] });
      queryClient.invalidateQueries({ queryKey: ["student-detail", studentId] });
    } catch (err) {
      notifications.show({
        title: "Update failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    }
  };

  const semesterChartData = student
    ? [
        {
          metric: "Enrolled",
          "1st Sem": student.features.cu_1st_sem_enrolled,
          "2nd Sem": student.features.cu_2nd_sem_enrolled,
        },
        {
          metric: "Evaluations",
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
      ]
    : [];

  const historyChartData = [...history].reverse().map((p, idx) => ({
    run: `#${idx + 1}`,
    "Risk %": Number((p.dropout_probability * 100).toFixed(1)),
  }));

  return (
    <AppShell>
      <Stack gap="md">
        <Box>
          <Button
            component={Link}
            href="/"
            variant="subtle"
            size="compact-xs"
            px={0}
            leftSection={<IconArrowLeft size={14} />}
          >
            {isAr ? "العودة إلى الرئيسية" : "Back to Overview"}
          </Button>
        </Box>

        {studentQuery.isLoading && (
          <Stack gap="md">
            <Skeleton height={150} radius="8px" />
            <Skeleton height={300} radius="8px" />
          </Stack>
        )}

        {studentQuery.isError && (
          <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} title="Unable to load student">
            <Group justify="space-between">
              <Text fz={13}>{studentQuery.error.message}</Text>
              <Button size="xs" variant="default" leftSection={<IconRefresh size={13} />} onClick={() => studentQuery.refetch()}>
                Retry
              </Button>
            </Group>
          </Alert>
        )}

        {student && (
          <>
            {latest?.limited_reliability && (
              <Alert color="orange" variant="light" icon={<IconAlertCircle size={16} />} title={isAr ? "موثوقية محدودة للتنبؤ" : "Limited prediction reliability"}>
                <Text fz={13}>
                  {isAr
                    ? "هذا التخصص جديد ولا يحتوي على بيانات تدريب تاريخية، لذا اعتمد النموذج على المتوسطات العامة للدفعة دون اختلاق إحصائيات خاصة بالتخصص."
                    : latest.reliability_reason || "This custom major has no historical training data; overall baseline averages were used."}
                </Text>
              </Alert>
            )}

            {/* Header Card */}
            <Card className="acadion-hero-card" data-tint={latest?.risk_level ?? "brand"}>
              <Group justify="space-between" align="center" wrap="wrap" gap="lg">
                <Stack gap="xs">
                  <Group gap="sm" wrap="wrap">
                    <Title order={1} fz={22}>
                      {student.full_name
                        ? `${student.full_name} `
                        : ""}
                      <Text span ff="monospace" fz={student.full_name ? 16 : 22} c={student.full_name ? "dimmed" : undefined}>
                        {student.full_name
                          ? `(${maskStudentId(student.external_student_id, maskIds)})`
                          : maskStudentId(student.external_student_id, maskIds)}
                      </Text>
                    </Title>
                    {latest && (
                      <RiskBadge
                        level={latest.risk_level}
                        probability={latest.dropout_probability}
                      />
                    )}
                    {student.active_case_status && (
                      <CaseStatusPill status={student.active_case_status} />
                    )}
                  </Group>
                  <Text fz={14} c="var(--acadion-text-secondary)">
                    {getCourseLabel(student.course, locale)} · {isAr ? "العمر" : "Age"}{" "}
                    {student.age_at_enrollment} · {isAr ? "الفصل ١" : "Sem 1"}{" "}
                    <Text span fw={600} c="var(--acadion-text)" className="tabular-nums">
                      {formatPct(student.sem1_pass_rate, 0)}
                    </Text>{" "}
                    → {isAr ? "الفصل ٢" : "Sem 2"}{" "}
                    <Text span fw={600} c="var(--acadion-text)" className="tabular-nums">
                      {formatPct(student.sem2_pass_rate, 0)}
                    </Text>
                  </Text>
                  <Group gap="xs" mt={4}>
                    <Button
                      size="xs"
                      component={Link}
                      href={`/students/${student.id}/report`}
                      leftSection={<IconFileText size={14} />}
                    >
                      {isAr ? "تقرير الإنذار والتحسين (PDF)" : "Warning & Improvement Report (PDF)"}
                    </Button>
                    {canWrite && !activeCaseId && (
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconBriefcase size={14} />}
                        loading={openingCase}
                        onClick={handleOpenCase}
                      >
                        {isAr ? "فتح حالة متابعة" : "Open intervention case"}
                      </Button>
                    )}
                    {activeCaseId && (
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconBriefcase size={14} />}
                        onClick={() => setActiveTab("case")}
                      >
                        {isAr ? "عرض حالة المتابعة" : "View active case"}
                      </Button>
                    )}
                    {canWrite && (
                      <Button size="xs" variant="default" onClick={() => setActiveTab("simulate")}>
                        {isAr ? "جرّب سيناريو" : "Simulate interventions"}
                      </Button>
                    )}
                  </Group>
                </Stack>

                {latest && (
                  <RiskGauge
                    probability={latest.dropout_probability}
                    riskLevel={latest.risk_level}
                    size="md"
                  />
                )}
              </Group>
            </Card>

            {/* 7 Mantine Tabs */}
            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List mb="md">
                <Tabs.Tab value="summary">{isAr ? "الملخص" : "Summary"}</Tabs.Tab>
                <Tabs.Tab value="academic">{isAr ? "المسار الأكاديمي" : "Academic timeline"}</Tabs.Tab>
                <Tabs.Tab value="financial">{isAr ? "الوضع المالي" : "Financial status"}</Tabs.Tab>
                <Tabs.Tab value="history">{isAr ? "سجل الخطر" : "Risk history"}</Tabs.Tab>
                <Tabs.Tab value="compare">{isAr ? "مقارنة النماذج" : "Model comparison"}</Tabs.Tab>
                <Tabs.Tab value="case">{isAr ? "الملاحظات وحالة المتابعة" : "Notes & case"}</Tabs.Tab>
                <Tabs.Tab value="simulate">{isAr ? "جرّب سيناريو" : "Simulate"}</Tabs.Tab>
                {canWrite && (
                  <Tabs.Tab value="workspace">
                    {isAr ? "المهام والمواعيد والدعم" : "Tasks, Slots & Support"}
                  </Tabs.Tab>
                )}
                {canWrite && (
                  <Tabs.Tab value="ai">{isAr ? "المساعد الذكي (مسودات)" : "AI Drafts"}</Tabs.Tab>
                )}
              </Tabs.List>

              <Tabs.Panel value="summary">
                <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
                  <Card>
                    <Title order={2} mb="sm">
                      {isAr ? "عوامل احتمال ترك الدراسة والتدخلات" : "Risk drivers & interventions"}
                    </Title>
                    <Stack gap="xs">
                      {latest?.reasons?.length ? (
                        latest.reasons.map((r) => (
                          <Group
                            key={r.code}
                            gap="xs"
                            align="flex-start"
                            wrap="nowrap"
                            p={8}
                            style={{
                              borderRadius: 6,
                              backgroundColor: "var(--acadion-canvas)",
                              border: "1px solid var(--acadion-border)",
                            }}
                          >
                            <Box
                              w={7}
                              h={7}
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
                            <Text fz={13}>{r.label}</Text>
                          </Group>
                        ))
                      ) : (
                        <Text fz={13} c="var(--acadion-text-secondary)">
                          No screening reasons available yet.
                        </Text>
                      )}

                      {latest?.interventions && latest.interventions.length > 0 && (
                        <Stack gap="xs" mt="sm">
                          <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                            Recommended actions
                          </Text>
                          {latest.interventions.map((i) => (
                            <InterventionTag
                              key={i.category}
                              category={i.category}
                              action={i.action}
                              priority={i.priority}
                            />
                          ))}
                        </Stack>
                      )}
                    </Stack>
                  </Card>

                  <Card>
                    <Title order={2} mb="sm">
                      Student profile
                    </Title>
                    <SimpleGrid cols={2} spacing="md">
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Course
                        </Text>
                        <Text fz={14} fw={500}>
                          {getCourseLabel(student.course)}
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Admission grade
                        </Text>
                        <Text fz={14} fw={600} className="tabular-nums">
                          {student.features.admission_grade.toFixed(1)} / 200
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Application mode
                        </Text>
                        <Text fz={14} fw={500}>
                          {getOptionLabel(APPLICATION_MODE_LABELS, student.features.application_mode)}
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Previous qualification
                        </Text>
                        <Text fz={14} fw={500}>
                          {getOptionLabel(
                            PREVIOUS_QUALIFICATION_LABELS,
                            student.features.previous_qualification
                          )}
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Marital status
                        </Text>
                        <Text fz={14} fw={500}>
                          {getOptionLabel(MARITAL_STATUS_LABELS, student.features.marital_status)}
                        </Text>
                      </Box>
                      <Box>
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          Attendance
                        </Text>
                        <Text fz={14} fw={500}>
                          {student.features.daytime_evening_attendance === 1 ? "Daytime" : "Evening"}
                        </Text>
                      </Box>
                    </SimpleGrid>
                  </Card>
                </SimpleGrid>
              </Tabs.Panel>

              <Tabs.Panel value="academic">
                <Card>
                  <Title order={2} mb="md">
                    Semester 1 vs Semester 2
                  </Title>
                  <BarChart
                    h={260}
                    data={semesterChartData}
                    dataKey="metric"
                    withLegend
                    series={[
                      { name: "1st Sem", color: "gray.5" },
                      { name: "2nd Sem", color: "cobalt.5" },
                    ]}
                    barProps={{ radius: [4, 4, 0, 0] }}
                  />
                </Card>
              </Tabs.Panel>

              <Tabs.Panel value="financial">
                <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
                  <Card>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      Tuition status
                    </Text>
                    <Text
                      fz={18}
                      fw={600}
                      mt={6}
                      c={
                        student.tuition_fees_up_to_date === 1
                          ? "var(--acadion-risk-low-text)"
                          : "var(--acadion-risk-high-text)"
                      }
                    >
                      {student.tuition_fees_up_to_date === 1 ? "Up to date" : "Overdue"}
                    </Text>
                  </Card>
                  <Card>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      Debtor flag
                    </Text>
                    <Text
                      fz={18}
                      fw={600}
                      mt={6}
                      c={student.debtor === 1 ? "var(--acadion-risk-medium-text)" : "var(--acadion-text)"}
                    >
                      {student.debtor === 1 ? "Debtor balance" : "No institutional debt"}
                    </Text>
                  </Card>
                  <Card>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      Scholarship
                    </Text>
                    <Text fz={18} fw={600} mt={6}>
                      {student.scholarship_holder === 1 ? "Scholarship holder" : "No scholarship"}
                    </Text>
                  </Card>
                </SimpleGrid>
              </Tabs.Panel>

              <Tabs.Panel value="history">
                <Card>
                  <Title order={2} mb="md">
                    Stored prediction history ({history.length})
                  </Title>
                  {historyChartData.length > 1 && (
                    <Box mb="lg">
                      <LineChart
                        h={220}
                        data={historyChartData}
                        dataKey="run"
                        yAxisProps={{ domain: [0, 100] }}
                        valueFormatter={(v) => `${v}%`}
                        series={[{ name: "Risk %", color: "cobalt.5" }]}
                      />
                    </Box>
                  )}
                  <Table striped highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Date</Table.Th>
                        <Table.Th>Model</Table.Th>
                        <Table.Th ta="right">Probability</Table.Th>
                        <Table.Th>Tier</Table.Th>
                        <Table.Th>Source</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {history.map((p) => (
                        <Table.Tr key={p.id}>
                          <Table.Td ff="monospace" fz={12}>
                            {new Date(p.created_at).toLocaleString()}
                          </Table.Td>
                          <Table.Td fz={13}>
                            {MODEL_DISPLAY_NAMES[p.model_name as ServableModelKey] ?? p.model_name}
                          </Table.Td>
                          <Table.Td ta="right" ff="monospace" fw={600}>
                            {formatPct(p.dropout_probability, 1)}
                          </Table.Td>
                          <Table.Td>
                            <RiskBadge level={p.risk_level} size="sm" />
                          </Table.Td>
                          <Table.Td fz={12} c="var(--acadion-text-secondary)">
                            {p.batch_job_id ? "Batch screening" : "Manual save"}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Card>
              </Tabs.Panel>

              <Tabs.Panel value="compare">
                <Card>
                  <Group justify="space-between" mb="md">
                    <Box>
                      <Title order={2}>Compare all 4 verified models</Title>
                      <Text fz={12} c="var(--acadion-text-secondary)">
                        Verify model agreement across LightGBM, Weighted Ensemble, MLP, and Tabular ResNet.
                      </Text>
                    </Box>
                    <Button
                      size="xs"
                      leftSection={<IconGitCompare size={14} />}
                      loading={comparing}
                      disabled={!canWrite}
                      onClick={handleCompare}
                    >
                      Run comparison
                    </Button>
                  </Group>

                  {comparison && (
                    <Stack gap="sm">
                      <Alert
                        color={comparison.agreement.all_agree ? "green" : "yellow"}
                        variant="light"
                      >
                        {comparison.agreement.summary}
                      </Alert>
                      {comparison.results.map((r) => (
                        <Box key={r.model}>
                          <Group justify="space-between" mb={4}>
                            <Text fz={13} fw={500}>
                              {MODEL_DISPLAY_NAMES[r.model]}
                            </Text>
                            <Group gap="xs">
                              <Text fz={13} fw={600} className="tabular-nums">
                                {formatPct(r.dropout_probability, 1)}
                              </Text>
                              <RiskBadge level={r.risk_level} size="sm" />
                            </Group>
                          </Group>
                          <Progress
                            value={r.dropout_probability * 100}
                            size={6}
                            color={
                              r.risk_level === "high"
                                ? "red"
                                : r.risk_level === "medium"
                                  ? "yellow"
                                  : "green"
                            }
                          />
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Card>
              </Tabs.Panel>

              <Tabs.Panel value="case">
                <Card>
                  {!activeCaseId ? (
                    <Stack align="center" py="lg" gap="xs">
                      <Title order={2} fz={16}>
                        No active case for this student
                      </Title>
                      <Text fz={13} c="var(--acadion-text-secondary)">
                        Open a case to assign an advisor, set a due date, and log outreach notes.
                      </Text>
                      {canWrite && (
                        <Button
                          size="xs"
                          leftSection={<IconBriefcase size={14} />}
                          loading={openingCase}
                          onClick={handleOpenCase}
                        >
                          Open intervention case
                        </Button>
                      )}
                    </Stack>
                  ) : caseDetailQuery.data ? (
                    <Stack gap="md">
                      <Group justify="space-between" wrap="wrap">
                        <Group gap="sm">
                          <CaseStatusPill status={caseDetailQuery.data.status} />
                          <Text fz={13} c="var(--acadion-text-secondary)">
                            Assignee: {caseDetailQuery.data.assignee_name ?? "Unassigned"}
                          </Text>
                        </Group>
                        {canWrite && (
                          <Select
                            aria-label="Update case status"
                            w={170}
                            allowDeselect={false}
                            value={caseDetailQuery.data.status}
                            onChange={(v) => {
                              if (v) void handleCaseStatus(v as CaseStatus);
                            }}
                            data={[
                              { value: "new", label: CASE_STATUS_LABELS.new },
                              { value: "contacted", label: CASE_STATUS_LABELS.contacted },
                              { value: "in_progress", label: CASE_STATUS_LABELS.in_progress },
                              { value: "resolved", label: CASE_STATUS_LABELS.resolved },
                              { value: "dropped_out", label: CASE_STATUS_LABELS.dropped_out },
                            ]}
                          />
                        )}
                      </Group>

                      {caseDetailQuery.data.notes.map((n) => (
                        <Box
                          key={n.id}
                          p="sm"
                          style={{
                            borderRadius: 6,
                            backgroundColor: "var(--acadion-canvas)",
                            border: "1px solid var(--acadion-border)",
                          }}
                        >
                          <Group justify="space-between" mb={4}>
                            <Text fz={12} fw={600}>
                              {n.author_name ?? "Advisor"}
                            </Text>
                            <Text fz={11} c="var(--acadion-text-secondary)">
                              {new Date(n.created_at).toLocaleString()}
                            </Text>
                          </Group>
                          <Text fz={13}>{n.body}</Text>
                        </Box>
                      ))}

                      {canWrite && (
                        <form onSubmit={handleAddNote}>
                          <Stack gap="xs">
                            <Textarea
                              rows={3}
                              placeholder="Add an advisor note..."
                              value={noteBody}
                              onChange={(e) => setNoteBody(e.currentTarget.value)}
                            />
                            <Group justify="flex-end">
                              <Button
                                type="submit"
                                size="xs"
                                leftSection={<IconMessagePlus size={14} />}
                                disabled={!noteBody.trim()}
                                loading={savingNote}
                              >
                                Add note
                              </Button>
                            </Group>
                          </Stack>
                        </form>
                      )}
                    </Stack>
                  ) : (
                    <Skeleton height={120} />
                  )}
                </Card>
              </Tabs.Panel>

              <Tabs.Panel value="simulate">
                <Box maw={560}>
                  {canWrite ? (
                    <WhatIfPanel base={student.features} model={activeModel} />
                  ) : (
                    <Alert color="yellow" variant="light">
                      What-if simulation requires an advisor or administrator account.
                    </Alert>
                  )}
                </Box>
              </Tabs.Panel>

              {canWrite && (
                <Tabs.Panel value="workspace">
                  <ProfessorWorkspacePanel studentId={student.id} />
                </Tabs.Panel>
              )}

              {canWrite && (
                <Tabs.Panel value="ai">
                  <ProfessorAiPanel studentId={student.id} />
                </Tabs.Panel>
              )}
            </Tabs>
          </>
        )}
      </Stack>
    </AppShell>
  );
}
