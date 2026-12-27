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
  Checkbox,
  Divider,
  Group,
  Modal,
  MultiSelect,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconDownload,
  IconFolders,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import { apiDownloadCsv, apiRequest, ApiError } from "@/lib/api";
import { formatPct } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { getRoleLabel } from "@/lib/labels";
import { PageHeader } from "@/components/acadion/page-header";
import type { AssignableUser, CohortSummary } from "@/types/api";

export default function CohortsPage() {
  const { user } = useAuth();
  const { demoMode } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [academicYear, setAcademicYear] = React.useState("2026-2027");
  const [selectedAdvisors, setSelectedAdvisors] = React.useState<string[]>([]);
  const [creating, setCreating] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<CohortSummary | null>(null);
  const [permanentPurge, setPermanentPurge] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const canWrite = user?.role === "admin" || user?.role === "advisor";
  const isAdmin = user?.role === "admin";

  const cohortsQuery = useQuery<CohortSummary[]>({
    queryKey: ["cohorts", demoMode],
    queryFn: () => apiRequest<CohortSummary[]>(`/api/v1/cohorts?is_demo=${demoMode}`),
    enabled: Boolean(user),
  });

  const advisorsQuery = useQuery<AssignableUser[]>({
    queryKey: ["assignable-users"],
    queryFn: () => apiRequest<AssignableUser[]>("/api/v1/users/assignable"),
    enabled: Boolean(user && isAdmin),
  });

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await apiRequest<CohortSummary>("/api/v1/cohorts", {
        method: "POST",
        body: {
          name: name.trim(),
          academic_year: academicYear.trim(),
          is_demo: demoMode && isAdmin,
          advisor_ids: selectedAdvisors,
        },
      });
      notifications.show({ title: "Cohort created", message: name.trim(), color: "green" });
      setName("");
      setSelectedAdvisors([]);
      setCreateOpen(false);
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
    } catch (err) {
      notifications.show({
        title: "Creation failed",
        message: err instanceof ApiError ? err.message : "Could not create cohort.",
        color: "red",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const qs = permanentPurge ? "?confirm=true&permanent=true" : "?confirm=true";
      await apiRequest(`/api/v1/cohorts/${deleteTarget.id}${qs}`, { method: "DELETE" });
      notifications.show({
        title: permanentPurge ? "Cohort purged" : "Cohort deleted",
        message: deleteTarget.name,
        color: "green",
      });
      setDeleteTarget(null);
      setPermanentPurge(false);
      queryClient.invalidateQueries({ queryKey: ["cohorts"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
    } catch (err) {
      notifications.show({
        title: "Deletion failed",
        message: err instanceof ApiError ? err.message : "Could not delete cohort.",
        color: "red",
      });
    } finally {
      setDeleting(false);
    }
  };

  const cohorts = cohortsQuery.data ?? [];
  const advisorData = (advisorsQuery.data ?? []).map((u) => ({
    value: u.id,
    label: `${u.name} (${getRoleLabel(u.role, locale)})`,
  }));

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "الدفعات" : "Cohorts"}
        description={
          isAr
            ? "إدارة الدفعات الدراسية ومتابعة تقدم الفحص وتصدير قوائم التواصل أو حذف بيانات الدفعة."
            : "Manage academic year cohorts, review screening progress, export outreach rosters, or purge cohort data."
        }
        action={
          canWrite && (
            <Button leftSection={<IconPlus size={15} />} onClick={() => setCreateOpen(true)}>
              {isAr ? "إنشاء دفعة" : "Create cohort"}
            </Button>
          )
        }
      />

      {cohortsQuery.isLoading && (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height={180} radius="8px" />
          ))}
        </SimpleGrid>
      )}

      {cohortsQuery.isError && (
        <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} title="Unable to load cohorts">
          <Group justify="space-between">
            <Text fz={13}>{cohortsQuery.error.message}</Text>
            <Button size="xs" variant="default" leftSection={<IconRefresh size={13} />} onClick={() => cohortsQuery.refetch()}>
              Retry
            </Button>
          </Group>
        </Alert>
      )}

      {!cohortsQuery.isLoading && !cohortsQuery.isError && cohorts.length === 0 && (
        <Paper
          p={40}
          ta="center"
          style={{
            borderRadius: 8,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface)",
          }}
        >
          <Stack align="center" gap="sm" maw={420} mx="auto">
            <IconFolders size={28} stroke={1.6} color="var(--acadion-text-secondary)" />
            <Title order={2} fz={16}>
              {demoMode
                ? isAr
                  ? "لا توجد دفعات تجريبية متاحة"
                  : "No demo cohorts available"
                : isAr
                  ? "لم يتم إنشاء أي دفعة بعد"
                  : "No cohorts created yet"}
            </Title>
            <Text fz={13} c="var(--acadion-text-secondary)">
              {isAr
                ? "أنشئ دفعة جديدة لرفع قوائم طلاب السنة الأولى ومتابعة احتمال ترك الدراسة."
                : "Create a cohort to upload first-year student rosters and track dropout risk across semesters."}
            </Text>
            {canWrite && (
              <Button leftSection={<IconPlus size={15} />} onClick={() => setCreateOpen(true)}>
                {isAr ? "إنشاء أول دفعة" : "Create first cohort"}
              </Button>
            )}
          </Stack>
        </Paper>
      )}

      {cohorts.length > 0 && (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {cohorts.map((cohort) => {
            const canDelete = isAdmin || cohort.created_by === user?.id;
            return (
              <Card key={cohort.id}>
                <Stack justify="space-between" h="100%" gap="md">
                  <Box>
                    <Group justify="space-between" align="flex-start" gap="xs">
                      <Box>
                        <Title order={2} fz={16}>
                          {cohort.name}
                        </Title>
                        <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
                          {isAr ? "العام الدراسي" : "Academic Year"} {cohort.academic_year}
                          {cohort.source_filename
                            ? ` · ${cohort.source_filename}`
                            : isAr
                              ? " · لم يُرفع ملف CSV"
                              : " · No CSV uploaded"}
                        </Text>
                      </Box>
                      {cohort.is_demo && (
                        <Badge size="sm" variant="light" color="yellow">
                          {isAr ? "تجريبي" : "Demo"}
                        </Badge>
                      )}
                    </Group>

                    <SimpleGrid
                      cols={4}
                      spacing="xs"
                      mt="md"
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
                          {cohort.student_count}
                        </Text>
                      </Box>
                      <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                        <Text fz={11} c="var(--acadion-text-secondary)">
                          {isAr ? "المفحوصون" : "Screened"}
                        </Text>
                        <Text fz={16} fw={600} className="tabular-nums">
                          {cohort.screened_count}
                        </Text>
                      </Box>
                      <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                        <Text fz={11} c="var(--acadion-text-secondary)">
                          {isAr ? "خطر مرتفع" : "High-risk"}
                        </Text>
                        <Text fz={16} fw={600} c="var(--acadion-risk-high-text)" className="tabular-nums">
                          {cohort.high_risk_count}
                        </Text>
                      </Box>
                      <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                        <Text fz={11} c="var(--acadion-text-secondary)">
                          {isAr ? "متوسط الخطر" : "Avg risk"}
                        </Text>
                        <Text fz={16} fw={600} className="tabular-nums">
                          {cohort.average_risk !== null ? formatPct(cohort.average_risk, 1) : "—"}
                        </Text>
                      </Box>
                    </SimpleGrid>
                  </Box>

                  <Box>
                    <Divider mb="sm" color="var(--acadion-border)" />
                    <Group justify="space-between" wrap="wrap" gap="xs">
                      <Group gap="xs">
                        <Button
                          variant="default"
                          size="xs"
                          component={Link}
                          href="/batch"
                          leftSection={<IconUpload size={14} />}
                        >
                          {isAr ? "رفع / فحص" : "Upload / Screen"}
                        </Button>
                        <Button
                          variant="subtle"
                          size="xs"
                          disabled={cohort.student_count === 0}
                          leftSection={<IconDownload size={14} />}
                          onClick={() => {
                            apiDownloadCsv(
                              `/api/v1/cohorts/${cohort.id}/export`,
                              `acadion-outreach-${cohort.id.slice(0, 8)}.csv`
                            )
                              .then(() =>
                                notifications.show({
                                  title: isAr ? "تم تصدير CSV" : "CSV exported",
                                  message: isAr ? "تم تحميل قائمة التواصل." : "Outreach list downloaded.",
                                  color: "green",
                                })
                              )
                              .catch(() =>
                                notifications.show({
                                  title: isAr ? "فشل التصدير" : "Export failed",
                                  message: isAr ? "تعذّر تحميل الملف." : "Could not download CSV.",
                                  color: "red",
                                })
                              );
                          }}
                        >
                          {isAr ? "تصدير CSV" : "Export CSV"}
                        </Button>
                      </Group>

                      {canDelete && (
                        <Button
                          variant="subtle"
                          color="red"
                          size="xs"
                          leftSection={<IconTrash size={14} />}
                          onClick={() => {
                            setDeleteTarget(cohort);
                            setPermanentPurge(false);
                          }}
                        >
                          {isAr ? "حذف" : "Delete"}
                        </Button>
                      )}
                    </Group>
                  </Box>
                </Stack>
              </Card>
            );
          })}
        </SimpleGrid>
      )}

      {/* Create Cohort Modal */}
      <Modal opened={createOpen} onClose={() => setCreateOpen(false)} title="Create cohort">
        <form onSubmit={handleCreate}>
          <Stack gap="md">
            <TextInput
              label="Cohort name"
              placeholder="Fall 2026 Engineering & Sciences"
              required
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <TextInput
              label="Academic year"
              placeholder="2026-2027"
              required
              value={academicYear}
              onChange={(e) => setAcademicYear(e.currentTarget.value)}
            />
            {isAdmin && advisorData.length > 0 && (
              <MultiSelect
                label="Assign advisors (optional)"
                placeholder="Select advisors..."
                data={advisorData}
                value={selectedAdvisors}
                onChange={setSelectedAdvisors}
                searchable
              />
            )}
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={creating}>
                Create cohort
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        opened={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name ?? ""}"?`}
      >
        <Stack gap="md">
          <Text fz={13} c="var(--acadion-text-secondary)">
            Soft deleting hides this cohort and its {deleteTarget?.student_count ?? 0} student
            record(s) from dashboards and advising queues while retaining audit references.
          </Text>

          {isAdmin && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />}>
              <Checkbox
                color="red"
                size="xs"
                checked={permanentPurge}
                onChange={(e) => setPermanentPurge(e.currentTarget.checked)}
                label="Permanent purge (Admin only): irreversibly cascades deletion to students, predictions (including input snapshots), cases, notes, and status events."
              />
            </Alert>
          )}

          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button color="red" loading={deleting} onClick={handleConfirmDelete}>
              {permanentPurge ? "Permanently purge cohort" : "Confirm delete"}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AppShell>
  );
}
