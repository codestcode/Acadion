"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Box, Card, Group, Paper, Select, Stack, Text, TextInput, Title } from "@mantine/core";
import { DataTable } from "mantine-datatable";
import { IconShield } from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import type { PaginatedAuditLog } from "@/types/api";

export default function AdminAuditPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const isAdmin = user?.role === "admin";

  const [actionFilter, setActionFilter] = React.useState("");
  const [entityFilter, setEntityFilter] = React.useState("");
  const [auditPage, setAuditPage] = React.useState(1);

  const auditQuery = useQuery<PaginatedAuditLog>({
    queryKey: ["admin-audit", actionFilter, entityFilter, auditPage],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("page", String(auditPage));
      params.set("page_size", "25");
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      if (entityFilter) params.set("entity_type", entityFilter);
      return apiRequest<PaginatedAuditLog>(`/api/v1/audit-log?${params.toString()}`);
    },
    enabled: Boolean(isAdmin),
  });

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "سجل التدقيق" : "Audit Log"}
        description={
          isAr
            ? "سجل غير قابل للتعديل لعمليات الدخول، التوزيع وإعادة التوزيع، الرسائل، ومسودات المساعد الذكي."
            : "Immutable audit trail of logins, assignments, reassignments, messages, reports, and AI drafts."
        }
      />

      {!isAdmin ? (
        <Paper p={40} ta="center" withBorder radius="md">
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} />
            <Title order={3}>{isAr ? "صلاحية المدير مطلوبة" : "Administrator access required"}</Title>
          </Stack>
        </Paper>
      ) : (
        <Card p={0} style={{ overflow: "hidden" }}>
          <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
            <Group justify="space-between" wrap="wrap" gap="sm">
              <Text fz={13} c="dimmed">
                {isAr ? "تصفية السجل حسب الإجراء أو نوع الكيان" : "Filter audit entries by action or entity type"}
              </Text>
              <Group gap="xs">
                <TextInput
                  size="xs"
                  w={200}
                  placeholder={isAr ? "مثال: student.assign أو ai." : "Filter action (e.g. student.assign)"}
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.currentTarget.value);
                    setAuditPage(1);
                  }}
                />
                <Select
                  size="xs"
                  w={170}
                  allowDeselect={false}
                  data={[
                    { value: "", label: isAr ? "كل الكيانات" : "All entities" },
                    { value: "user", label: "User" },
                    { value: "major", label: "Major" },
                    { value: "student", label: "Student" },
                    { value: "case", label: "Case" },
                    { value: "message_thread", label: "Message Thread" },
                    { value: "ai_generation", label: "AI Draft" },
                    { value: "cohort", label: "Cohort" },
                    { value: "prediction", label: "Prediction" },
                  ]}
                  value={entityFilter}
                  onChange={(v) => {
                    setEntityFilter(v ?? "");
                    setAuditPage(1);
                  }}
                />
              </Group>
            </Group>
          </Box>

          <DataTable
            withTableBorder={false}
            highlightOnHover
            verticalSpacing="xs"
            horizontalSpacing="md"
            fetching={auditQuery.isLoading}
            records={auditQuery.data?.items ?? []}
            totalRecords={auditQuery.data?.total ?? 0}
            recordsPerPage={25}
            page={auditPage}
            onPageChange={setAuditPage}
            noRecordsText={isAr ? "لا توجد سجلات مطابقة." : "No audit log entries match your filter."}
            minHeight={260}
            columns={[
              {
                accessor: "created_at",
                title: isAr ? "الوقت" : "Timestamp",
                render: (e) => (
                  <Text ff="monospace" fz={12} c="dimmed">
                    {new Date(e.created_at).toLocaleString()}
                  </Text>
                ),
              },
              {
                accessor: "actor_email",
                title: isAr ? "المستخدم" : "Actor",
                render: (e) => <Text fz={12}>{e.actor_email ?? "System"}</Text>,
              },
              {
                accessor: "action",
                title: isAr ? "الإجراء" : "Action",
                render: (e) => (
                  <Text ff="monospace" fz={12} fw={600}>
                    {e.action}
                  </Text>
                ),
              },
              {
                accessor: "entity_type",
                title: isAr ? "الكيان" : "Entity",
                render: (e) => (
                  <Text fz={12} c="dimmed">
                    {e.entity_type}
                    {e.entity_id ? ` (${e.entity_id.slice(0, 8)})` : ""}
                  </Text>
                ),
              },
              {
                accessor: "metadata",
                title: isAr ? "التفاصيل" : "Metadata",
                render: (e) => (
                  <Text ff="monospace" fz={11} c="dimmed">
                    {e.metadata ? JSON.stringify(e.metadata) : "—"}
                  </Text>
                ),
              },
            ]}
          />
        </Card>
      )}
    </AppShell>
  );
}
