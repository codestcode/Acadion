"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  FileInput,
  Grid,
  Group,
  Modal,
  MultiSelect,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconArchive,
  IconEdit,
  IconHistory,
  IconPlus,
  IconSchool,
  IconSearch,
  IconUpload,
  IconUsers,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useI18n, useUiPrefs } from "@/components/providers";
import type { PaginatedStudents, User } from "@/types/api";

interface MajorItem {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  uci_course_code: number | null;
  is_archived: boolean;
  has_training_data: boolean;
  student_count: number;
  professor_ids: string[];
}

interface WorkflowOverview {
  summary: {
    total_students: number;
    unassigned_students: number;
    open_cases: number;
    overdue_followups: number;
    total_majors: number;
    total_professors: number;
  };
  students_per_major: Array<{
    major_id: string;
    code: string;
    name_en: string;
    name_ar: string;
    has_training_data: boolean;
    total_students: number;
    unassigned_students: number;
    high_risk_students: number;
    professors_count: number;
  }>;
  students_per_professor: Array<{
    professor_id: string;
    name: string;
    email: string;
    major_ids: string[];
    majors: Array<{ id: string; code: string; name_en: string; name_ar: string }>;
    assigned_students: number;
    high_risk_students: number;
    open_cases: number;
    overdue_followups: number;
  }>;
}

interface HistoryItem {
  id: string;
  external_student_id: string;
  from_advisor_name: string | null;
  to_advisor_name: string | null;
  changed_by_name: string | null;
  reason: string | null;
  created_at: string;
}

export function AdminMajorsPanel({ users }: { users: User[] }) {
  const { locale } = useI18n();
  const { demoMode } = useUiPrefs();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const professors = React.useMemo(
    () => users.filter((u) => u.role === "advisor" && u.is_active),
    [users]
  );

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingMajor, setEditingMajor] = React.useState<MajorItem | null>(null);
  const [code, setCode] = React.useState("");
  const [nameEn, setNameEn] = React.useState("");
  const [nameAr, setNameAr] = React.useState("");
  const [descEn, setDescEn] = React.useState("");
  const [descAr, setDescAr] = React.useState("");
  const [savingMajor, setSavingMajor] = React.useState(false);

  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);
  const [studentSearch, setStudentSearch] = React.useState("");
  const [targetProfId, setTargetProfId] = React.useState<string | null>(null);
  const [assignReason, setAssignReason] = React.useState("");
  const [assigning, setAssigning] = React.useState(false);
  const [csvFile, setCsvFile] = React.useState<File | null>(null);
  const [uploadingCsv, setUploadingCsv] = React.useState(false);

  const majorsQuery = useQuery<MajorItem[]>({
    queryKey: ["majors", true],
    queryFn: () => apiRequest<MajorItem[]>("/api/v1/majors?include_archived=true"),
  });

  const overviewQuery = useQuery<WorkflowOverview>({
    queryKey: ["admin-workflow-overview", demoMode],
    queryFn: () =>
      apiRequest<WorkflowOverview>(`/api/v1/admin/workflow-overview?is_demo=${demoMode}`),
  });

  const studentsQuery = useQuery<PaginatedStudents>({
    queryKey: ["admin-assign-students", demoMode, studentSearch],
    queryFn: () => {
      const qs = new URLSearchParams({
        is_demo: String(demoMode),
        page: "1",
        page_size: "100",
        sort: "external_student_id",
      });
      if (studentSearch.trim()) qs.set("search", studentSearch.trim());
      return apiRequest<PaginatedStudents>(`/api/v1/students?${qs.toString()}`);
    },
  });

  const historyQuery = useQuery<HistoryItem[]>({
    queryKey: ["admin-assignment-history"],
    queryFn: () => apiRequest<HistoryItem[]>("/api/v1/admin/assignments/history?limit=40"),
  });

  const openCreateModal = () => {
    setEditingMajor(null);
    setCode("");
    setNameEn("");
    setNameAr("");
    setDescEn("");
    setDescAr("");
    setModalOpen(true);
  };

  const openEditModal = (m: MajorItem) => {
    setEditingMajor(m);
    setCode(m.code);
    setNameEn(m.name_en);
    setNameAr(m.name_ar);
    setDescEn(m.description_en || "");
    setDescAr(m.description_ar || "");
    setModalOpen(true);
  };

  const handleSaveMajor = async () => {
    setSavingMajor(true);
    try {
      if (editingMajor) {
        await apiRequest(`/api/v1/majors/${editingMajor.id}`, {
          method: "PATCH",
          body: {
            code: code.trim(),
            name_en: nameEn.trim(),
            name_ar: nameAr.trim(),
            description_en: descEn.trim() || null,
            description_ar: descAr.trim() || null,
          },
        });
      } else {
        await apiRequest("/api/v1/majors", {
          method: "POST",
          body: {
            code: code.trim(),
            name_en: nameEn.trim(),
            name_ar: nameAr.trim(),
            description_en: descEn.trim() || null,
            description_ar: descAr.trim() || null,
          },
        });
      }
      notifications.show({
        title: isAr ? "تم حفظ التخصص" : "Major saved",
        message: nameEn,
        color: "teal",
      });
      setModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["majors"] });
      queryClient.invalidateQueries({ queryKey: ["admin-workflow-overview"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الحفظ" : "Save failed",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setSavingMajor(false);
    }
  };

  const handleToggleArchive = async (m: MajorItem) => {
    try {
      await apiRequest(`/api/v1/majors/${m.id}`, {
        method: "PATCH",
        body: { is_archived: !m.is_archived },
      });
      notifications.show({
        title: m.is_archived
          ? isAr ? "تمت الاستعادة" : "Major restored"
          : isAr ? "تمت الأرشفة" : "Major archived",
        message: isAr ? m.name_ar : m.name_en,
        color: "blue",
      });
      queryClient.invalidateQueries({ queryKey: ["majors"] });
      queryClient.invalidateQueries({ queryKey: ["admin-workflow-overview"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "خطأ" : "Error",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    }
  };

  const handleUpdateMajorProfessors = async (majorId: string, profIds: string[]) => {
    try {
      await apiRequest(`/api/v1/majors/${majorId}/professors`, {
        method: "PUT",
        body: { professor_ids: profIds },
      });
      notifications.show({
        title: isAr ? "تم تحديث الأساتذة" : "Linked professors updated",
        message: isAr ? "تم حفظ الربط بنجاح" : "Major-faculty link saved",
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["majors"] });
      queryClient.invalidateQueries({ queryKey: ["admin-workflow-overview"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "خطأ" : "Error",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    }
  };

  const handleAssignSelected = async () => {
    if (!targetProfId || selectedStudentIds.length === 0) return;
    setAssigning(true);
    try {
      const res = await apiRequest<{ assigned_count: number }>("/api/v1/admin/assignments", {
        method: "POST",
        body: {
          student_ids: selectedStudentIds,
          advisor_id: targetProfId,
          reason: assignReason.trim() || undefined,
        },
      });
      notifications.show({
        title: isAr ? "تم توزيع الطلاب" : "Students assigned",
        message: isAr
          ? `تم تحديث ${res.assigned_count} طالب بنجاح`
          : `Updated ${res.assigned_count} student assignment(s).`,
        color: "teal",
      });
      setSelectedStudentIds([]);
      setAssignReason("");
      queryClient.invalidateQueries({ queryKey: ["admin-assign-students"] });
      queryClient.invalidateQueries({ queryKey: ["admin-workflow-overview"] });
      queryClient.invalidateQueries({ queryKey: ["admin-assignment-history"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر التوزيع" : "Assignment blocked",
        message: err instanceof ApiError ? err.message : "Professor must match student major.",
        color: "red",
      });
    } finally {
      setAssigning(false);
    }
  };

  const handleUploadCsv = async () => {
    if (!csvFile) return;
    setUploadingCsv(true);
    try {
      const form = new FormData();
      form.append("file", csvFile);
      const res = await apiRequest<{ applied: number; error_count: number; errors: Array<{ row: number; error: string }> }>(
        "/api/v1/admin/assignments/csv",
        { method: "POST", body: form }
      );
      notifications.show({
        title: isAr ? "اكتمل استيراد التوزيع" : "CSV Assignment Complete",
        message: `Applied: ${res.applied} · Errors: ${res.error_count}`,
        color: res.error_count > 0 ? "yellow" : "teal",
      });
      setCsvFile(null);
      queryClient.invalidateQueries({ queryKey: ["admin-assign-students"] });
      queryClient.invalidateQueries({ queryKey: ["admin-workflow-overview"] });
      queryClient.invalidateQueries({ queryKey: ["admin-assignment-history"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل الاستيراد" : "CSV upload failed",
        message: err instanceof ApiError ? err.message : "Upload failed",
        color: "red",
      });
    } finally {
      setUploadingCsv(false);
    }
  };

  const summary = overviewQuery.data?.summary;
  const students = studentsQuery.data?.items ?? [];

  return (
    <Stack gap="lg">
      {/* Workflow Summary KPIs */}
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">
        {[
          { label: isAr ? "إجمالي الطلاب" : "Total Students", value: summary?.total_students ?? 0, color: "teal" },
          { label: isAr ? "بدون أستاذ" : "Unassigned", value: summary?.unassigned_students ?? 0, color: "orange" },
          { label: isAr ? "حالات مفتوحة" : "Open Cases", value: summary?.open_cases ?? 0, color: "blue" },
          { label: isAr ? "متابعات متأخرة" : "Overdue Follow-ups", value: summary?.overdue_followups ?? 0, color: "red" },
          { label: isAr ? "التخصصات النشطة" : "Active Majors", value: summary?.total_majors ?? 0, color: "cyan" },
        ].map((kpi) => (
          <Paper key={kpi.label} p="md" radius="md" withBorder>
            <Text size="xs" c="dimmed" fw={600}>
              {kpi.label}
            </Text>
            <Text fz={24} fw={700} c={kpi.color} mt={4}>
              {kpi.value}
            </Text>
          </Paper>
        ))}
      </SimpleGrid>

      {/* Majors CRUD + Professor-Major Linking */}
      <Card padding="lg" radius="lg" withBorder>
        <Group justify="space-between" mb="md" wrap="wrap">
          <Group gap="xs">
            <IconSchool size={20} />
            <Title order={4}>{isAr ? "التخصصات وربط الأساتذة" : "Majors & Faculty Links"}</Title>
          </Group>
          <Button leftSection={<IconPlus size={16} />} size="xs" onClick={openCreateModal}>
            {isAr ? "إضافة تخصص" : "Add Major"}
          </Button>
        </Group>

        <Alert color="yellow" icon={<IconAlertTriangle size={16} />} mb="md" variant="light">
          {isAr
            ? "التخصصات الجديدة التي لا تحتوي على بيانات تدريب سابقة ستعرض تحذير 'موثوقية محدودة' عند التنبؤ ولن يتم اختلاق إحصائيات لها."
            : "Custom majors without historical UCI training data use overall baseline averages and display a 'Limited reliability' warning on predictions."}
        </Alert>

        <Box style={{ overflowX: "auto" }}>
          <Table striped highlightOnHover withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{isAr ? "الرمز" : "Code"}</Table.Th>
                <Table.Th>{isAr ? "الاسم" : "Major Name"}</Table.Th>
                <Table.Th>{isAr ? "الطلاب" : "Students"}</Table.Th>
                <Table.Th>{isAr ? "البيانات" : "ML Data"}</Table.Th>
                <Table.Th>{isAr ? "الأساتذة المرتبطون" : "Linked Professors"}</Table.Th>
                <Table.Th>{isAr ? "إجراءات" : "Actions"}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(majorsQuery.data ?? []).map((m) => (
                <Table.Tr key={m.id} opacity={m.is_archived ? 0.55 : 1}>
                  <Table.Td>
                    <Badge variant="outline" size="sm">
                      {m.code}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {isAr ? m.name_ar : m.name_en}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {isAr ? m.name_en : m.name_ar}
                    </Text>
                  </Table.Td>
                  <Table.Td>{m.student_count}</Table.Td>
                  <Table.Td>
                    {m.has_training_data ? (
                      <Badge color="teal" size="xs">
                        {isAr ? "قياسي" : "Trained"}
                      </Badge>
                    ) : (
                      <Badge color="orange" size="xs">
                        {isAr ? "موثوقية محدودة" : "Limited reliability"}
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td style={{ minWidth: 220 }}>
                    <MultiSelect
                      size="xs"
                      placeholder={isAr ? "اختر الأساتذة" : "Link professors"}
                      data={professors.map((p) => ({ value: p.id, label: p.name }))}
                      value={m.professor_ids}
                      onChange={(vals) => handleUpdateMajorProfessors(m.id, vals)}
                    />
                  </Table.Td>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Button size="compact-xs" variant="light" leftSection={<IconEdit size={12} />} onClick={() => openEditModal(m)}>
                        {isAr ? "تعديل" : "Edit"}
                      </Button>
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color={m.is_archived ? "teal" : "orange"}
                        leftSection={<IconArchive size={12} />}
                        onClick={() => handleToggleArchive(m)}
                      >
                        {m.is_archived ? (isAr ? "استعادة" : "Restore") : (isAr ? "أرشفة" : "Archive")}
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Box>
      </Card>

      {/* Assign / Reassign Students */}
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Card padding="lg" radius="lg" withBorder h="100%">
            <Group justify="space-between" mb="sm">
              <Group gap="xs">
                <IconUsers size={20} />
                <Title order={4}>{isAr ? "توزيع الطلاب وإعادة التوزيع" : "Assign / Reassign Students"}</Title>
              </Group>
              <Badge variant="light">{selectedStudentIds.length} {isAr ? "محدد" : "selected"}</Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="sm">
              {isAr
                ? "لا يُسمح بالتوزيع إلا لأستاذ مرتبط بتخصص الطالب. كل إعادة توزيع تُسحَب فيها صلاحيات الأستاذ السابق فوراً."
                : "Only professors linked to a student's major are accepted. Reassignment immediately revokes the previous professor's access."}
            </Text>
            <Group mb="md" align="flex-end" wrap="wrap">
              <Select
                label={isAr ? "الأستاذ المستهدف" : "Target Professor"}
                placeholder={isAr ? "اختر أستاذاً" : "Choose professor"}
                data={professors.map((p) => ({ value: p.id, label: `${p.name} (${p.email})` }))}
                value={targetProfId}
                onChange={setTargetProfId}
                style={{ flex: 1, minWidth: 200 }}
              />
              <TextInput
                label={isAr ? "السبب (اختياري)" : "Reason (optional)"}
                value={assignReason}
                onChange={(e) => setAssignReason(e.currentTarget.value)}
                style={{ flex: 1, minWidth: 160 }}
              />
              <Button
                loading={assigning}
                disabled={!targetProfId || selectedStudentIds.length === 0}
                onClick={handleAssignSelected}
              >
                {isAr ? "توزيع" : "Assign"}
              </Button>
            </Group>

            <TextInput
              placeholder={isAr ? "ابحث باسم الطالب أو الكود..." : "Search student by name or code..."}
              leftSection={<IconSearch size={15} />}
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.currentTarget.value)}
              mb="sm"
            />

            <Box style={{ maxHeight: 320, overflowY: "auto" }}>
              <Table withTableBorder striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th style={{ width: 40 }} />
                    <Table.Th>{isAr ? "الطالب" : "Student"}</Table.Th>
                    <Table.Th>{isAr ? "التخصص" : "Major"}</Table.Th>
                    <Table.Th>{isAr ? "الأستاذ الحالي" : "Current Professor"}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {students.slice(0, 60).map((s) => {
                    const profName = professors.find((p) => p.id === s.advisor_id)?.name;
                    const checked = selectedStudentIds.includes(s.id);
                    return (
                      <Table.Tr key={s.id}>
                        <Table.Td>
                          <Checkbox
                            checked={checked}
                            onChange={(e) =>
                              setSelectedStudentIds((prev) =>
                                e.currentTarget.checked
                                  ? [...prev, s.id]
                                  : prev.filter((id) => id !== s.id)
                              )
                            }
                          />
                        </Table.Td>
                        <Table.Td>
                          <Text size="xs" fw={600}>
                            {s.full_name || s.external_student_id}
                          </Text>
                          {s.full_name && (
                            <Text size="xs" c="dimmed" ff="monospace">
                              {s.external_student_id}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          <Text size="xs">
                            {isAr ? s.major_name_ar || s.course : s.major_name_en || s.course}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          {profName ? (
                            <Badge size="xs" color="teal" variant="light">
                              {profName}
                            </Badge>
                          ) : (
                            <Badge size="xs" color="orange" variant="light">
                              {isAr ? "غير معيّن" : "Unassigned"}
                            </Badge>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Box>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Stack gap="md">
            <Card padding="lg" radius="lg" withBorder>
              <Group gap="xs" mb="xs">
                <IconUpload size={18} />
                <Title order={5}>{isAr ? "توزيع جماعي عبر CSV" : "Bulk Assign via CSV"}</Title>
              </Group>
              <Text size="xs" c="dimmed" mb="sm">
                {isAr
                  ? "الأعمدة المطلوبة: external_student_id, professor_email, reason"
                  : "Headers: external_student_id, professor_email, reason"}
              </Text>
              <Group align="flex-end">
                <FileInput
                  accept=".csv"
                  placeholder={isAr ? "اختر ملف CSV" : "Choose CSV file"}
                  value={csvFile}
                  onChange={setCsvFile}
                  style={{ flex: 1 }}
                />
                <Button loading={uploadingCsv} disabled={!csvFile} onClick={handleUploadCsv}>
                  {isAr ? "رفع وتطبيق" : "Upload"}
                </Button>
              </Group>
            </Card>

            <Card padding="lg" radius="lg" withBorder>
              <Group gap="xs" mb="sm">
                <IconHistory size={18} />
                <Title order={5}>{isAr ? "سجل التوزيع وإعادة التوزيع" : "Assignment History"}</Title>
              </Group>
              <Box style={{ maxHeight: 240, overflowY: "auto" }}>
                <Stack gap={6}>
                  {(historyQuery.data ?? []).length === 0 ? (
                    <Text size="xs" c="dimmed">
                      {isAr ? "لا توجد تغييرات مسجّلة بعد." : "No assignment history recorded yet."}
                    </Text>
                  ) : (
                    (historyQuery.data ?? []).slice(0, 15).map((h) => (
                      <Paper key={h.id} p="xs" withBorder radius="sm">
                        <Text size="xs" fw={600}>
                          {h.external_student_id}: {h.from_advisor_name || "Unassigned"} →{" "}
                          {h.to_advisor_name || "Unassigned"}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {h.reason || "Assignment"} · {new Date(h.created_at).toLocaleString()}
                        </Text>
                      </Paper>
                    ))
                  )}
                </Stack>
              </Box>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>

      <Modal
        opened={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMajor ? (isAr ? "تعديل التخصص" : "Edit Major") : (isAr ? "إضافة تخصص جديد" : "Create New Major")}
      >
        <Stack gap="sm">
          <TextInput label={isAr ? "الرمز" : "Code"} placeholder="AI-101" value={code} onChange={(e) => setCode(e.currentTarget.value)} required />
          <TextInput label="Name (English)" value={nameEn} onChange={(e) => setNameEn(e.currentTarget.value)} required />
          <TextInput label="الاسم (عربي)" value={nameAr} onChange={(e) => setNameAr(e.currentTarget.value)} required />
          <Textarea label="Description (English)" value={descEn} onChange={(e) => setDescEn(e.currentTarget.value)} />
          <Textarea label="الوصف (عربي)" value={descAr} onChange={(e) => setDescAr(e.currentTarget.value)} />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={() => setModalOpen(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button loading={savingMajor} onClick={handleSaveMajor} disabled={!code.trim() || !nameEn.trim() || !nameAr.trim()}>
              {isAr ? "حفظ" : "Save"}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
