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
  Grid,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCalendarPlus,
  IconCheck,
  IconDownload,
  IconHelpCircle,
  IconMessage,
  IconPlus,
  IconSpeakerphone,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { useI18n } from "@/components/providers";

interface WorkspaceData {
  student_id: string;
  external_student_id: string;
  has_portal_account: boolean;
  major: {
    id: string;
    code: string;
    name_en: string;
    name_ar: string;
    has_training_data: boolean;
  } | null;
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    category: string;
    due_date: string | null;
    completed: boolean;
    submissions: Array<{
      id: string;
      note: string | null;
      original_filename: string | null;
      size_bytes: number | null;
      submitted_at: string;
    }>;
  }>;
  meetings: Array<{
    id: string;
    scheduled_for: string;
    duration_minutes: number;
    topic: string;
    status: string;
  }>;
  help_requests: Array<{
    id: string;
    category: string;
    message: string;
    status: string;
    created_at: string;
  }>;
  recent_messages_count: number;
}

export function ProfessorWorkspacePanel({ studentId }: { studentId: string }) {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  // Task creation state
  const [taskTitle, setTaskTitle] = React.useState("");
  const [taskDesc, setTaskDesc] = React.useState("");
  const [taskDue, setTaskDue] = React.useState("");
  const [savingTask, setSavingTask] = React.useState(false);

  // Availability slot creation state
  const [slotStart, setSlotStart] = React.useState("");
  const [slotEnd, setSlotEnd] = React.useState("");
  const [slotLoc, setSlotLoc] = React.useState("Advising Office / Online");
  const [savingSlot, setSavingSlot] = React.useState(false);

  // Broadcast announcement state
  const [annTitle, setAnnTitle] = React.useState("");
  const [annBody, setAnnBody] = React.useState("");
  const [savingAnn, setSavingAnn] = React.useState(false);

  const [busyHelpId, setBusyHelpId] = React.useState<string | null>(null);

  const workspaceQuery = useQuery<WorkspaceData>({
    queryKey: ["professor-workspace", studentId],
    queryFn: () => apiRequest<WorkspaceData>(`/api/v1/portal/students/${studentId}/workspace`),
    enabled: Boolean(studentId),
  });

  const handleAssignTask = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSavingTask(true);
    try {
      await apiRequest(`/api/v1/portal/students/${studentId}/tasks`, {
        method: "POST",
        body: {
          title: taskTitle.trim(),
          description: taskDesc.trim() || undefined,
          category: "academic",
          due_date: taskDue || undefined,
        },
      });
      setTaskTitle("");
      setTaskDesc("");
      setTaskDue("");
      notifications.show({
        title: isAr ? "تم إرسال المهمة" : "Task assigned",
        message: isAr ? "ستظهر المهمة للطالب في بوابته." : "The task is now visible in the student portal.",
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["professor-workspace", studentId] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إنشاء المهمة" : "Task failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setSavingTask(false);
    }
  };

  const handleUpdateHelp = async (id: string, status: "acknowledged" | "resolved") => {
    setBusyHelpId(id);
    try {
      await apiRequest(`/api/v1/portal/help-requests/${id}`, {
        method: "PATCH",
        body: { status },
      });
      notifications.show({
        title: isAr ? "تم تحديث طلب المساعدة" : "Help request updated",
        message: status,
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["professor-workspace", studentId] });
    } catch (err) {
      notifications.show({
        title: isAr ? "خطأ" : "Error",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setBusyHelpId(null);
    }
  };

  const handleCreateSlot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!slotStart || !slotEnd) return;
    setSavingSlot(true);
    try {
      await apiRequest("/api/v1/portal/slots", {
        method: "POST",
        body: {
          starts_at: new Date(slotStart).toISOString(),
          ends_at: new Date(slotEnd).toISOString(),
          location: slotLoc.trim() || undefined,
        },
      });
      setSlotStart("");
      setSlotEnd("");
      notifications.show({
        title: isAr ? "تم نشر الموعد" : "Slot published",
        message: isAr ? "أصبح الموعد متاحاً للحجز من طلابك." : "Students can now book this slot.",
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر نشر الموعد" : "Could not publish slot",
        message: err instanceof ApiError ? err.message : "Check start/end times.",
        color: "red",
      });
    } finally {
      setSavingSlot(false);
    }
  };

  const handleBroadcast = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSavingAnn(true);
    try {
      const res = await apiRequest<{ notified_students: number }>("/api/v1/portal/announcements", {
        method: "POST",
        body: {
          title: annTitle.trim(),
          body: annBody.trim(),
        },
      });
      setAnnTitle("");
      setAnnBody("");
      notifications.show({
        title: isAr ? "تم نشر الإعلان" : "Announcement sent",
        message: isAr
          ? `تم إشعار ${res.notified_students} طالب.`
          : `Notified ${res.notified_students} assigned student account(s).`,
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر النشر" : "Announcement failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setSavingAnn(false);
    }
  };

  const ws = workspaceQuery.data;

  return (
    <Stack gap="md">
      {workspaceQuery.isError && (
        <Alert color="red" variant="light">
          {workspaceQuery.error instanceof Error
            ? workspaceQuery.error.message
            : "Could not load student workspace."}
        </Alert>
      )}

      {/* Quick Communication Header */}
      <Card padding="md" radius="md" withBorder>
        <Group justify="space-between" wrap="wrap">
          <Box>
            <Group gap="xs">
              <Text fw={700} size="sm">
                {isAr ? "مساحة متابعة الطالب" : "Connected Student Workspace"}
              </Text>
              {ws?.major && (
                <Badge size="xs" variant="light" color="teal">
                  {isAr ? ws.major.name_ar : ws.major.name_en} ({ws.major.code})
                </Badge>
              )}
              {ws && (
                <Badge size="xs" color={ws.has_portal_account ? "green" : "gray"} variant="outline">
                  {ws.has_portal_account
                    ? isAr
                      ? "حساب البوابة مفعل"
                      : "Portal active"
                    : isAr
                      ? "لا يوجد حساب طالب"
                      : "No portal account"}
                </Badge>
              )}
            </Group>
            <Text size="xs" c="dimmed" mt={2}>
              {isAr
                ? "إسناد المهام ومراجعة التسليمات وطلبات المساعدة والمواعيد والإعلانات."
                : "Assign tasks, download submissions, respond to help requests, publish slots, and message."}
            </Text>
          </Box>
          <Button
            component={Link}
            href="/messages"
            size="xs"
            leftSection={<IconMessage size={14} />}
          >
            {isAr ? "مراسلة الطالب" : "Message Student"}
          </Button>
        </Group>
      </Card>

      <Grid gutter="md">
        {/* Assign Task + Submissions */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="md" radius="md" withBorder h="100%">
            <Title order={4} mb="sm">
              {isAr ? "المهام وتسليمات الطالب" : "Tasks & Student Submissions"}
            </Title>
            <form onSubmit={handleAssignTask}>
              <Stack gap="xs" mb="md">
                <TextInput
                  label={isAr ? "عنوان المهمة" : "Task Title"}
                  placeholder={isAr ? "مثال: مراجعة الفصل الثاني" : "e.g. Review Chapter 2 exercises"}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.currentTarget.value)}
                  required
                />
                <Textarea
                  label={isAr ? "التفاصيل (اختياري)" : "Description (optional)"}
                  minRows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.currentTarget.value)}
                />
                <Group align="flex-end">
                  <TextInput
                    label={isAr ? "تاريخ الاستحقاق" : "Due Date"}
                    type="date"
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.currentTarget.value)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    loading={savingTask}
                    leftSection={<IconPlus size={14} />}
                    disabled={!taskTitle.trim()}
                  >
                    {isAr ? "إسناد مهمة" : "Assign Task"}
                  </Button>
                </Group>
              </Stack>
            </form>

            <Stack gap="xs">
              {(ws?.tasks ?? []).length === 0 ? (
                <Text size="xs" c="dimmed">
                  {isAr ? "لا توجد مهام مسندة بعد." : "No tasks assigned yet."}
                </Text>
              ) : (
                (ws?.tasks ?? []).map((t) => (
                  <Paper key={t.id} p="xs" radius="sm" withBorder>
                    <Group justify="space-between" wrap="nowrap">
                      <Text size="sm" fw={600}>
                        {t.title}
                      </Text>
                      <Badge size="xs" color={t.completed ? "green" : "yellow"}>
                        {t.completed ? (isAr ? "مكتملة" : "Done") : (isAr ? "قيد التنفيذ" : "Open")}
                      </Badge>
                    </Group>
                    {t.due_date && (
                      <Text size="xs" c="dimmed">
                        {isAr ? "الاستحقاق:" : "Due:"} {t.due_date}
                      </Text>
                    )}
                    {t.submissions.length > 0 && (
                      <Stack gap={4} mt={6}>
                        {t.submissions.map((sub) => (
                          <Group key={sub.id} justify="space-between">
                            <Text size="xs" c="dimmed">
                              {sub.note || (isAr ? "ملف مرفق" : "Submitted file")} ·{" "}
                              {new Date(sub.submitted_at).toLocaleDateString()}
                            </Text>
                            {sub.original_filename && (
                              <Button
                                size="compact-xs"
                                variant="light"
                                leftSection={<IconDownload size={12} />}
                                onClick={() =>
                                  void apiDownloadFile(
                                    `/api/v1/portal/submissions/${sub.id}/download`,
                                    sub.original_filename || "submission"
                                  )
                                }
                              >
                                {sub.original_filename}
                              </Button>
                            )}
                          </Group>
                        ))}
                      </Stack>
                    )}
                  </Paper>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>

        {/* Help Requests */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="md" radius="md" withBorder h="100%">
            <Group gap="xs" mb="sm">
              <IconHelpCircle size={18} color="var(--mantine-color-orange-6)" />
              <Title order={4}>{isAr ? "طلبات المساعدة" : "Student Help Requests"}</Title>
            </Group>
            <Stack gap="xs">
              {(ws?.help_requests ?? []).length === 0 ? (
                <Text size="xs" c="dimmed">
                  {isAr ? "لا توجد طلبات مساعدة حالياً." : "No help requests submitted by this student."}
                </Text>
              ) : (
                (ws?.help_requests ?? []).map((h) => (
                  <Paper key={h.id} p="sm" radius="sm" withBorder>
                    <Group justify="space-between" mb={4}>
                      <Badge size="xs" variant="outline" color="orange">
                        {h.category}
                      </Badge>
                      <Badge
                        size="xs"
                        color={
                          h.status === "resolved"
                            ? "green"
                            : h.status === "acknowledged"
                              ? "blue"
                              : "orange"
                        }
                      >
                        {h.status}
                      </Badge>
                    </Group>
                    <Text size="sm">{h.message}</Text>
                    <Group justify="space-between" mt="xs">
                      <Text size="xs" c="dimmed">
                        {new Date(h.created_at).toLocaleString()}
                      </Text>
                      {h.status !== "resolved" && (
                        <Group gap={6}>
                          {h.status === "open" && (
                            <Button
                              size="compact-xs"
                              variant="light"
                              loading={busyHelpId === h.id}
                              onClick={() => void handleUpdateHelp(h.id, "acknowledged")}
                            >
                              {isAr ? "تم الاطلاع" : "Acknowledge"}
                            </Button>
                          )}
                          <Button
                            size="compact-xs"
                            color="teal"
                            leftSection={<IconCheck size={12} />}
                            loading={busyHelpId === h.id}
                            onClick={() => void handleUpdateHelp(h.id, "resolved")}
                          >
                            {isAr ? "تم الحل" : "Resolve"}
                          </Button>
                        </Group>
                      )}
                    </Group>
                  </Paper>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>

        {/* Appointments & Publish Open Slot */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="md" radius="md" withBorder h="100%">
            <Group gap="xs" mb="sm">
              <IconCalendarPlus size={18} />
              <Title order={4}>
                {isAr ? "المواعيد ونشر ساعات المكتب" : "Appointments & Office-Hour Slots"}
              </Title>
            </Group>
            <form onSubmit={handleCreateSlot}>
              <Stack gap="xs" mb="md">
                <Group grow>
                  <TextInput
                    label={isAr ? "بداية الموعد" : "Start Time"}
                    type="datetime-local"
                    value={slotStart}
                    onChange={(e) => setSlotStart(e.currentTarget.value)}
                    required
                  />
                  <TextInput
                    label={isAr ? "نهاية الموعد" : "End Time"}
                    type="datetime-local"
                    value={slotEnd}
                    onChange={(e) => setSlotEnd(e.currentTarget.value)}
                    required
                  />
                </Group>
                <Group align="flex-end">
                  <TextInput
                    label={isAr ? "المكان / الرابط" : "Location / Link"}
                    value={slotLoc}
                    onChange={(e) => setSlotLoc(e.currentTarget.value)}
                    style={{ flex: 1 }}
                  />
                  <Button type="submit" size="sm" loading={savingSlot}>
                    {isAr ? "نشر موعد متاح" : "Publish Slot"}
                  </Button>
                </Group>
              </Stack>
            </form>

            <Stack gap="xs">
              {(ws?.meetings ?? []).length === 0 ? (
                <Text size="xs" c="dimmed">
                  {isAr ? "لا توجد مواعيد مسجلة مع هذا الطالب." : "No scheduled meetings with this student."}
                </Text>
              ) : (
                (ws?.meetings ?? []).map((m) => (
                  <Paper key={m.id} p="xs" radius="sm" withBorder>
                    <Group justify="space-between">
                      <Text size="sm" fw={600}>
                        {m.topic}
                      </Text>
                      <Badge size="xs" color={m.status === "confirmed" ? "teal" : "blue"}>
                        {m.status}
                      </Badge>
                    </Group>
                    <Text size="xs" c="dimmed">
                      {new Date(m.scheduled_for).toLocaleString()} · {m.duration_minutes} min
                    </Text>
                  </Paper>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>

        {/* Broadcast Announcement to All Assigned Students */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="md" radius="md" withBorder h="100%">
            <Group gap="xs" mb="sm">
              <IconSpeakerphone size={18} />
              <Title order={4}>
                {isAr ? "إعلان لجميع طلابي المعيّنين" : "Broadcast Announcement to My Students"}
              </Title>
            </Group>
            <form onSubmit={handleBroadcast}>
              <Stack gap="xs">
                <TextInput
                  label={isAr ? "العنوان" : "Title"}
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.currentTarget.value)}
                  required
                />
                <Textarea
                  label={isAr ? "نص الإعلان" : "Announcement Body"}
                  minRows={3}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.currentTarget.value)}
                  required
                />
                <Group justify="flex-end">
                  <Button
                    type="submit"
                    loading={savingAnn}
                    leftSection={<IconSpeakerphone size={14} />}
                    disabled={!annTitle.trim() || !annBody.trim()}
                  >
                    {isAr ? "نشر للجميع" : "Send to All Assigned"}
                  </Button>
                </Group>
              </Stack>
            </form>
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
