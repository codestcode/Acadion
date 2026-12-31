"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Grid,
  Group,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconDatabaseExport,
  IconFileSpreadsheet,
  IconScale,
  IconSearch,
  IconUsersGroup,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { useI18n, useUiPrefs } from "@/components/providers";

interface WorkloadResponse {
  professors: Array<{
    professor_id: string;
    name: string;
    email: string;
    role: string;
    assigned_students: number;
    high_risk_students: number;
    active_cases: number;
    overdue_cases: number;
  }>;
  unassigned_count: number;
  unassigned_students: Array<{
    id: string;
    external_student_id: string;
    full_name?: string | null;
    course: number;
    risk_level: string | null;
    dropout_probability: number | null;
  }>;
}

interface FairnessDriftResponse {
  screened_count: number;
  subgroups: {
    gender: Array<{ group: string; count: number; high_risk_rate: number; avg_probability: number }>;
    scholarship: Array<{ group: string; count: number; high_risk_rate: number; avg_probability: number }>;
    age_band: Array<{ group: string; count: number; high_risk_rate: number; avg_probability: number }>;
  };
  drift: {
    baseline_prevalence: number;
    current_mean_risk: number;
    delta: number;
    alert: boolean;
    status: string;
  };
}

export function AdminOperationsPanel() {
  const { demoMode } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);
  const [unassignedSearch, setUnassignedSearch] = React.useState("");
  const [targetProfId, setTargetProfId] = React.useState<string>("");
  const [assigning, setAssigning] = React.useState(false);

  const [medThresh, setMedThresh] = React.useState<number>(40);
  const [highThresh, setHighThresh] = React.useState<number>(70);
  const [savingThresh, setSavingThresh] = React.useState(false);

  const workloadQuery = useQuery<WorkloadResponse>({
    queryKey: ["admin-workload", demoMode],
    queryFn: () => apiRequest<WorkloadResponse>(`/api/v1/admin/workload?is_demo=${demoMode}`),
  });

  const fairnessQuery = useQuery<FairnessDriftResponse>({
    queryKey: ["admin-fairness-drift", demoMode],
    queryFn: () =>
      apiRequest<FairnessDriftResponse>(`/api/v1/admin/fairness-and-drift?is_demo=${demoMode}`),
  });

  const thresholdsQuery = useQuery<{ medium_threshold: number; high_threshold: number }>({
    queryKey: ["admin-thresholds"],
    queryFn: () =>
      apiRequest<{ medium_threshold: number; high_threshold: number }>("/api/v1/admin/thresholds"),
  });

  React.useEffect(() => {
    if (!thresholdsQuery.data) return;
    setMedThresh(Math.round(thresholdsQuery.data.medium_threshold * 100));
    setHighThresh(Math.round(thresholdsQuery.data.high_threshold * 100));
  }, [thresholdsQuery.data]);

  const handleBulkAssign = async () => {
    if (!targetProfId || selectedStudentIds.length === 0) return;
    setAssigning(true);
    try {
      const res = await apiRequest<{ professor_name: string; assigned_count: number }>(
        "/api/v1/admin/assign-students",
        {
          method: "POST",
          body: { professor_id: targetProfId, student_ids: selectedStudentIds },
        }
      );
      notifications.show({
        title: "Students assigned",
        message: `Assigned ${res.assigned_count} student(s) to ${res.professor_name}.`,
        color: "green",
      });
      setSelectedStudentIds([]);
      queryClient.invalidateQueries({ queryKey: ["admin-workload"] });
    } catch (err) {
      notifications.show({
        title: "Assignment failed",
        message: err instanceof ApiError ? err.message : "Could not assign students.",
        color: "red",
      });
    } finally {
      setAssigning(false);
    }
  };

  const handleSaveThresholds = async () => {
    setSavingThresh(true);
    try {
      await apiRequest("/api/v1/admin/thresholds", {
        method: "PATCH",
        body: {
          medium_threshold: medThresh / 100,
          high_threshold: highThresh / 100,
        },
      });
      notifications.show({
        title: "Risk thresholds updated",
        message: `Medium ≥ ${medThresh}%, High ≥ ${highThresh}%.`,
        color: "green",
      });
    } catch (err) {
      notifications.show({
        title: "Update failed",
        message: err instanceof ApiError ? err.message : "Invalid thresholds.",
        color: "red",
      });
    } finally {
      setSavingThresh(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const data = await apiRequest<Record<string, unknown>>("/api/v1/admin/backup");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `acadion-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      notifications.show({
        title: "Backup failed",
        message: err instanceof ApiError ? err.message : "Could not export backup.",
        color: "red",
      });
    }
  };

  const profOptions = (workloadQuery.data?.professors ?? []).map((p) => ({
    value: p.professor_id,
    label: `${p.name} (${p.assigned_students} assigned)`,
  }));

  const unassigned = React.useMemo(() => {
    const list = workloadQuery.data?.unassigned_students ?? [];
    const q = unassignedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.external_student_id.toLowerCase().includes(q) ||
        (s.full_name ?? "").toLowerCase().includes(q)
    );
  }, [workloadQuery.data?.unassigned_students, unassignedSearch]);

  return (
    <Stack gap="md">
      {/* Professor Workload & Bulk Student Assignment */}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card p={20} h="100%">
            <Group gap="xs" mb="sm">
              <IconUsersGroup size={18} color="var(--acadion-primary)" />
              <Title order={2}>
                {isAr ? "عبء المرشدين الأكاديميين" : "Professor (Advisor) Workload"}
              </Title>
            </Group>
            <Table.ScrollContainer minWidth={420}>
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Professor</Table.Th>
                    <Table.Th>Students</Table.Th>
                    <Table.Th>High Risk</Table.Th>
                    <Table.Th>Cases / Overdue</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {(workloadQuery.data?.professors ?? []).map((p) => (
                    <Table.Tr key={p.professor_id}>
                      <Table.Td fw={500}>{p.name}</Table.Td>
                      <Table.Td className="tabular-nums">{p.assigned_students}</Table.Td>
                      <Table.Td className="tabular-nums">{p.high_risk_students}</Table.Td>
                      <Table.Td className="tabular-nums">
                        {p.active_cases} / {p.overdue_cases}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card p={20} h="100%">
            <Group justify="space-between" mb="sm" wrap="wrap" gap="xs">
              <Group gap="xs">
                <Title order={2}>
                  {isAr ? "طلاب غير معيّنين" : "Unassigned Students"}
                </Title>
                <Badge color="orange" variant="light">
                  {workloadQuery.data?.unassigned_count ?? 0}
                </Badge>
              </Group>
              <Group gap="xs">
                <Select
                  size="xs"
                  w={200}
                  placeholder="Select professor"
                  data={profOptions}
                  value={targetProfId}
                  onChange={(v) => setTargetProfId(v ?? "")}
                />
                <Button
                  size="xs"
                  loading={assigning}
                  disabled={!targetProfId || selectedStudentIds.length === 0}
                  onClick={handleBulkAssign}
                >
                  Assign ({selectedStudentIds.length})
                </Button>
              </Group>
            </Group>

            <TextInput
              size="xs"
              mb="xs"
              placeholder={isAr ? "ابحث باسم الطالب أو الكود..." : "Search by student name or code..."}
              leftSection={<IconSearch size={14} />}
              value={unassignedSearch}
              onChange={(e) => setUnassignedSearch(e.currentTarget.value)}
            />

            <Box mah={220} style={{ overflowY: "auto" }}>
              <Stack gap={6}>
                {unassigned.slice(0, 25).map((st) => (
                  <Paper key={st.id} px="sm" py={6} withBorder>
                    <Group justify="space-between">
                      <Checkbox
                        size="xs"
                        checked={selectedStudentIds.includes(st.id)}
                        onChange={(e) => {
                          const checked = e.currentTarget.checked;
                          setSelectedStudentIds((prev) =>
                            checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                          );
                        }}
                        label={
                          <Text fz={12} fw={600}>
                            {st.full_name ? `${st.full_name} (` : ""}
                            <Text span ff="monospace" fz={11}>
                              {st.external_student_id}
                            </Text>
                            {st.full_name ? ")" : ""} · {getCourseLabel(st.course)}
                          </Text>
                        }
                      />
                      {st.risk_level && (
                        <Badge
                          size="xs"
                          color={
                            st.risk_level === "high"
                              ? "red"
                              : st.risk_level === "medium"
                                ? "yellow"
                                : "green"
                          }
                        >
                          {st.risk_level}
                        </Badge>
                      )}
                    </Group>
                  </Paper>
                ))}
              </Stack>
            </Box>
          </Card>
        </Grid.Col>
      </Grid>

      {/* Fairness, Drift, Thresholds & Exports */}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Card p={20} h="100%">
            <Group justify="space-between" mb="sm">
              <Group gap="xs">
                <IconScale size={18} color="var(--acadion-primary)" />
                <Title order={2}>
                  {isAr ? "مراقبة العدالة وانحراف النموذج" : "Fairness & Model Drift Monitor"}
                </Title>
              </Group>
              {fairnessQuery.data && (
                <Badge color={fairnessQuery.data.drift.alert ? "orange" : "green"} variant="light">
                  {fairnessQuery.data.drift.alert ? "Drift warning" : "Distribution stable"}
                </Badge>
              )}
            </Group>
            {fairnessQuery.data && (
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                {(
                  [
                    ["Gender", fairnessQuery.data.subgroups.gender],
                    ["Scholarship", fairnessQuery.data.subgroups.scholarship],
                    ["Age Band", fairnessQuery.data.subgroups.age_band],
                  ] as const
                ).map(([label, rows]) => (
                  <Paper key={label} p="sm" withBorder>
                    <Text fz={12} fw={700} mb={6}>
                      {label}
                    </Text>
                    <Stack gap={4}>
                      {rows.map((r) => (
                        <Group key={r.group} justify="space-between">
                          <Text fz={11.5}>{r.group}</Text>
                          <Text fz={11.5} fw={600} className="tabular-nums">
                            {(r.high_risk_rate * 100).toFixed(0)}% high ({r.count})
                          </Text>
                        </Group>
                      ))}
                    </Stack>
                  </Paper>
                ))}
              </SimpleGrid>
            )}
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Card p={20} h="100%">
            <Title order={2} mb="sm">
              {isAr ? "حدود الخطر والتصدير والنسخ الاحتياطي" : "Risk Thresholds, Excel & Backup"}
            </Title>
            <Stack gap="sm">
              <SimpleGrid cols={2} spacing="xs">
                <NumberInput
                  label="Medium tier ≥ (%)"
                  min={15}
                  max={60}
                  value={medThresh}
                  onChange={(v) => setMedThresh(Number(v) || 40)}
                />
                <NumberInput
                  label="High tier ≥ (%)"
                  min={45}
                  max={95}
                  value={highThresh}
                  onChange={(v) => setHighThresh(Number(v) || 70)}
                />
              </SimpleGrid>
              <Button size="xs" loading={savingThresh} onClick={handleSaveThresholds}>
                Save risk thresholds
              </Button>
              <Group grow gap="xs" mt="xs">
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconFileSpreadsheet size={14} />}
                  onClick={() =>
                    void apiDownloadFile(
                      `/api/v1/admin/export-excel?is_demo=${demoMode}`,
                      "acadion-outreach.xlsx"
                    )
                  }
                >
                  Export Excel (.xlsx)
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconDatabaseExport size={14} />}
                  onClick={handleExportBackup}
                >
                  JSON Backup
                </Button>
              </Group>
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
