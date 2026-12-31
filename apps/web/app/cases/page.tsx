"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { DataTable } from "mantine-datatable";
import {
  IconAlertCircle,
  IconBriefcase,
  IconCalendar,
  IconGripVertical,
  IconPrinter,
  IconRefresh,
  IconSearch,
} from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import { InterventionTag } from "@/components/acadion/intervention-tag";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { CaseDrawer } from "@/components/features/case-drawer";
import type { AssignableUser, CaseRead, CaseStatus } from "@/types/api";

const COLUMNS: CaseStatus[] = ["new", "contacted", "in_progress", "resolved", "dropped_out"];

export default function CasesPage() {
  const { user } = useAuth();
  const { demoMode, maskIds } = useUiPrefs();
  const { t, locale } = useI18n();
  const isAr = locale === "ar";

  const [view, setView] = React.useState<"kanban" | "table">("kanban");
  const [search, setSearch] = React.useState("");
  const [assigneeFilter, setAssigneeFilter] = React.useState("");
  const [overdueOnly, setOverdueOnly] = React.useState(false);
  const [activeCaseId, setActiveCaseId] = React.useState<string | null>(null);

  const assignableQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => apiRequest<AssignableUser[]>("/api/v1/users/assignable"),
    enabled: Boolean(user),
  });

  const casesQuery = useQuery<CaseRead[]>({
    queryKey: ["cases", demoMode, assigneeFilter, overdueOnly, search],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("is_demo", String(demoMode));
      if (assigneeFilter) params.set("assignee_id", assigneeFilter);
      if (overdueOnly) params.set("overdue", "true");
      if (search.trim()) params.set("search", search.trim());
      return apiRequest<CaseRead[]>(`/api/v1/cases?${params.toString()}`);
    },
    enabled: Boolean(user),
  });

  const cases = casesQuery.data ?? [];
  const assignable = assignableQuery.data ?? [];
  const assigneeData = [
    { value: "", label: isAr ? "جميع المرشدين الأكاديميين" : "All assignees" },
    ...assignable.map((u) => ({ value: u.id, label: u.name })),
  ];

  return (
    <AppShell>
      <PageHeader
        title={t("casesTitle")}
        description={t("casesDesc")}
        action={
          <>
            <TextInput
              aria-label="Search cases by student name or code"
              w={220}
              placeholder={isAr ? "ابحث باسم الطالب أو الكود..." : "Search name or code..."}
              leftSection={<IconSearch size={14} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            <Select
              aria-label="Filter by assignee"
              w={200}
              allowDeselect={false}
              data={assigneeData}
              value={assigneeFilter}
              onChange={(v) => setAssigneeFilter(v ?? "")}
            />
            <Switch
              size="sm"
              label={isAr ? "المتأخرة فقط" : "Overdue only"}
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.currentTarget.checked)}
            />
            <SegmentedControl
              fullWidth={false}
              value={view}
              onChange={(v) => setView(v as "kanban" | "table")}
              data={[
                { label: t("kanbanView"), value: "kanban" },
                { label: t("tableView"), value: "table" },
              ]}
            />
          </>
        }
      />

      {casesQuery.isLoading && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="md">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} height={260} radius="8px" />
          ))}
        </SimpleGrid>
      )}

      {casesQuery.isError && (
        <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} title="Unable to load cases">
          <Group justify="space-between">
            <Text fz={13}>{casesQuery.error.message}</Text>
            <Button size="xs" variant="default" leftSection={<IconRefresh size={13} />} onClick={() => casesQuery.refetch()}>
              Retry
            </Button>
          </Group>
        </Alert>
      )}

      {!casesQuery.isLoading && !casesQuery.isError && cases.length === 0 && (
        <Paper
          p={40}
          ta="center"
          style={{
            borderRadius: 8,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface)",
          }}
        >
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconBriefcase size={28} stroke={1.6} color="var(--acadion-text-secondary)" />
            <Title order={2} fz={16}>
              {isAr ? "لا توجد حالات متابعة" : "No intervention cases found"}
            </Title>
            <Text fz={13} c="var(--acadion-text-secondary)">
              {isAr
                ? "يمكنك فتح حالة متابعة من الرئيسية أو الفحص الجماعي أو ملف الطالب."
                : "Open a case from Overview, Batch Screening, Predict Student, or any Student Detail page."}
            </Text>
          </Stack>
        </Paper>
      )}

      {/* Kanban Board */}
      {!casesQuery.isLoading && cases.length > 0 && view === "kanban" && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="md">
          {COLUMNS.map((colStatus) => {
            const colCases = cases.filter((c) => c.status === colStatus);
            return (
              <Box
                key={colStatus}
                p="sm"
                style={{
                  borderRadius: 8,
                  backgroundColor: "var(--acadion-surface-subtle)",
                  border: "1px solid var(--acadion-border)",
                }}
              >
                <Group justify="space-between" mb="sm">
                  <CaseStatusPill status={colStatus} />
                  <Text fz={12} fw={600} c="var(--acadion-text-secondary)" className="tabular-nums">
                    {colCases.length}
                  </Text>
                </Group>

                <Stack gap="xs">
                  {colCases.map((c) => (
                    <Card
                      key={c.id}
                      p="sm"
                      style={{ cursor: "pointer" }}
                      onClick={() => setActiveCaseId(c.id)}
                    >
                      <Group justify="space-between" gap={4} wrap="nowrap">
                        <Group gap={4} wrap="nowrap">
                          <IconGripVertical size={13} color="var(--acadion-text-secondary)" />
                          <Box>
                            {c.student_full_name && (
                              <Text fz={12} fw={600} truncate maw={140}>
                                {c.student_full_name}
                              </Text>
                            )}
                            <Text ff="monospace" fz={11} c={c.student_full_name ? "dimmed" : undefined} fw={c.student_full_name ? 500 : 600}>
                              {maskStudentId(c.student_external_id, maskIds)}
                            </Text>
                          </Box>
                        </Group>
                        {c.current_risk !== null && (
                          <Text ff="monospace" fz={12} fw={600} className="tabular-nums">
                            {formatPct(c.current_risk, 0)}
                          </Text>
                        )}
                      </Group>

                      <Text fz={12} c="var(--acadion-text-secondary)" truncate mt={4}>
                        {getCourseLabel(c.student_course, locale)}
                      </Text>

                      {c.recommended_interventions.length > 0 && (
                        <Group gap={4} mt="xs">
                          {c.recommended_interventions.slice(0, 2).map((tag) => (
                            <InterventionTag key={tag} category={tag} compact />
                          ))}
                        </Group>
                      )}

                      <Divider my="xs" color="var(--acadion-border)" />

                      <Group justify="space-between" gap={4}>
                        <Text fz={11} c="var(--acadion-text-secondary)" truncate maw={110}>
                          {c.assignee_name ?? (isAr ? "غير معيّن" : "Unassigned")}
                        </Text>
                        {c.due_date && (
                          <Badge
                            size="xs"
                            variant="light"
                            color={c.is_overdue ? "red" : "gray"}
                            leftSection={<IconCalendar size={10} />}
                          >
                            {c.due_date}
                          </Badge>
                        )}
                      </Group>

                      <Button
                        component={Link}
                        href={`/students/${c.student_id}/report`}
                        size="compact-xs"
                        variant="light"
                        fullWidth
                        mt="xs"
                        leftSection={<IconPrinter size={12} />}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {t("downloadCasePdf")}
                      </Button>
                    </Card>
                  ))}
                </Stack>
              </Box>
            );
          })}
        </SimpleGrid>
      )}

      {/* Table View */}
      {!casesQuery.isLoading && cases.length > 0 && view === "table" && (
        <Card p={0} style={{ overflow: "hidden" }}>
          <DataTable
            withTableBorder={false}
            highlightOnHover
            verticalSpacing="sm"
            horizontalSpacing="md"
            records={cases}
            onRowClick={({ record }) => setActiveCaseId(record.id)}
            columns={[
              {
                accessor: "student_external_id",
                title: isAr ? "رقم الطالب" : "Student ID",
                render: (c) => (
                  <Text ff="monospace" fz={13} fw={600}>
                    {maskStudentId(c.student_external_id, maskIds)}
                  </Text>
                ),
              },
              {
                accessor: "student_course",
                title: isAr ? "التخصص" : "Course",
                render: (c) => <Text fz={13}>{getCourseLabel(c.student_course, locale)}</Text>,
              },
              {
                accessor: "status",
                title: isAr ? "الحالة" : "Status",
                render: (c) => <CaseStatusPill status={c.status} />,
              },
              {
                accessor: "assignee_name",
                title: isAr ? "المرشد الأكاديمي" : "Assignee",
                render: (c) => (
                  <Text fz={13} c="var(--acadion-text-secondary)">
                    {c.assignee_name ?? (isAr ? "غير معيّن" : "Unassigned")}
                  </Text>
                ),
              },
              {
                accessor: "due_date",
                title: isAr ? "تاريخ الاستحقاق" : "Due date",
                render: (c) =>
                  c.due_date ? (
                    <Badge size="sm" variant="light" color={c.is_overdue ? "red" : "gray"}>
                      {c.due_date} {c.is_overdue ? (isAr ? "· متأخرة" : "· Overdue") : ""}
                    </Badge>
                  ) : (
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      —
                    </Text>
                  ),
              },
              {
                accessor: "current_risk",
                title: isAr ? "الخطر عند الفتح ← الحالي" : "Creation → Current Risk",
                textAlign: "right",
                render: (c) => (
                  <Group justify="flex-end" gap="xs" wrap="nowrap">
                    <Text ff="monospace" fz={12} c="var(--acadion-text-secondary)" className="tabular-nums">
                      {c.risk_at_creation !== null ? formatPct(c.risk_at_creation, 1) : "—"} →
                    </Text>
                    {c.current_risk !== null && c.current_risk_level ? (
                      <RiskBadge
                        level={c.current_risk_level}
                        probability={c.current_risk}
                        size="sm"
                      />
                    ) : (
                      <Text fz={12}>—</Text>
                    )}
                  </Group>
                ),
              },
              {
                accessor: "report",
                title: isAr ? "التقرير" : "Report",
                textAlign: "right",
                width: 155,
                render: (c) => (
                  <Button
                    component={Link}
                    href={`/students/${c.student_id}/report`}
                    size="compact-xs"
                    variant="light"
                    leftSection={<IconPrinter size={12} />}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t("downloadCasePdf")}
                  </Button>
                ),
              },
            ]}
          />
        </Card>
      )}

      <CaseDrawer
        caseId={activeCaseId}
        onClose={() => setActiveCaseId(null)}
        assignableUsers={assignable}
      />
    </AppShell>
  );
}
