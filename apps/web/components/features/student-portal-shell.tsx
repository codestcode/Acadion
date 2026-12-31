"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  FileInput,
  Grid,
  Group,
  Modal,
  NumberInput,
  Paper,
  Progress,
  Rating,
  ScrollArea,
  Select,
  SimpleGrid,
  Skeleton,
  Slider,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconAward,
  IconBook,
  IconCalendarEvent,
  IconCalendarPlus,
  IconCheck,
  IconFileTypePdf,
  IconHeartHandshake,
  IconHelpCircle,
  IconMessage,
  IconSend,
  IconSparkles,
  IconTarget,
  IconUpload,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";

export type StudentSection = "overview" | "tasks" | "meetings" | "coach" | "wellbeing";

interface PortalData {
  student_id: string;
  external_student_id: string;
  full_name?: string | null;
  course: number;
  major?: { id: string; code: string; name_en: string; name_ar: string } | null;
  email: string | null;
  academics: {
    sem1_enrolled: number;
    sem1_approved: number;
    sem1_grade: number;
    sem1_pass_rate: number;
    sem2_enrolled: number;
    sem2_approved: number;
    sem2_grade: number;
    sem2_pass_rate: number;
  };
  feedback: {
    headline: string;
    opening_note: string;
    going_well: string[];
    needs_attention: string[];
    action_plan: Array<{ title: string; detail: string; timeline: string; category: string }>;
    meeting_invitation: string;
  };
  advisor: {
    id: string | null;
    name: string;
    email: string;
    office_hours: string;
  };
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    category: string;
    due_date: string | null;
    completed: boolean;
    submissions?: Array<{ id: string; original_filename: string | null; submitted_at: string }>;
  }>;
  meetings: Array<{
    id: string;
    scheduled_for: string;
    duration_minutes: number;
    topic: string;
    status: string;
  }>;
  checkins: Array<{
    id: string;
    course_label: string;
    attendance_rate: number;
    midterm_score: number;
    warning_level: string;
    warning_reasons: string[];
    created_at: string;
  }>;
  achievements: Array<{ id: string; title: string }>;
  goals?: Array<{ id: string; title: string; target_date: string | null; progress: number; status: string }>;
  resources?: Array<{
    id: string;
    title_en: string;
    title_ar: string;
    description_en: string | null;
    description_ar: string | null;
    url: string | null;
    resource_type: string;
  }>;
  announcements?: Array<{ id: string; title: string; body: string; created_at: string }>;
  available_slots?: Array<{ id: string; starts_at: string; ends_at: string; location: string | null }>;
  help_requests?: Array<{ id: string; category: string; message: string; status: string; created_at: string }>;
  progress_timeline?: Array<{ kind: string; title: string; timestamp: string }>;
}

interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string | null;
  crisis_flagged?: boolean;
  created_at: string;
}

export function StudentPortalShell({ section }: { section: StudentSection }) {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  // Meetings state
  const [meetingTopic, setMeetingTopic] = React.useState("");
  const [meetingDate, setMeetingDate] = React.useState("");
  const [bookingMeeting, setBookingMeeting] = React.useState(false);
  const [bookingSlotId, setBookingSlotId] = React.useState<string | null>(null);

  // Help request state
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [helpCategory, setHelpCategory] = React.useState("academic");
  const [helpMessage, setHelpMessage] = React.useState("");
  const [sendingHelp, setSendingHelp] = React.useState(false);

  // Goals & Task submission state
  const [goalTitle, setGoalTitle] = React.useState("");
  const [addingGoal, setAddingGoal] = React.useState(false);
  const [submitTaskId, setSubmitTaskId] = React.useState<string | null>(null);
  const [submitFile, setSubmitFile] = React.useState<File | null>(null);
  const [submitNote, setSubmitNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // GPA Calculator state
  const [gpaCourses, setGpaCourses] = React.useState([
    { name: "Course 1", credits: 6, grade: 14 },
    { name: "Course 2", credits: 6, grade: 13 },
    { name: "Course 3", credits: 6, grade: 15 },
  ]);

  // Wellbeing & anonymous help state
  const [mood, setMood] = React.useState(4);
  const [stress, setStress] = React.useState(2);
  const [wellbeingNote, setWellbeingNote] = React.useState("");
  const [shareWellbeing, setShareWellbeing] = React.useState(false);
  const [courseHelpTopic, setCourseHelpTopic] = React.useState("");
  const [courseHelpDetails, setCourseHelpDetails] = React.useState("");

  // AI Study Coach state
  const [chatInput, setChatInput] = React.useState("");
  const [chatBusy, setChatBusy] = React.useState(false);

  const portalQuery = useQuery<PortalData>({
    queryKey: ["student-portal-me", locale],
    queryFn: () => apiRequest<PortalData>(`/api/v1/portal/me?lang=${isAr ? "ar" : "en"}`),
    enabled: Boolean(user && user.role === "viewer"),
  });

  const chatHistoryQuery = useQuery<{ privacy_notice: string; messages: AiChatMessage[] }>({
    queryKey: ["ai-student-chat", locale],
    queryFn: () =>
      apiRequest<{ privacy_notice: string; messages: AiChatMessage[] }>(
        `/api/v1/ai/student/chat/history?lang=${isAr ? "ar" : "en"}`
      ),
    enabled: Boolean(user && user.role === "viewer" && section === "coach"),
  });

  const data = portalQuery.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["student-portal-me"] });

  const toggleTask = async (taskId: string, completed: boolean) => {
    try {
      await apiRequest(`/api/v1/portal/tasks/${taskId}`, { method: "PATCH", body: { completed } });
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر التحديث" : "Update failed",
        message: err instanceof ApiError ? err.message : "Failed.",
        color: "red",
      });
    }
  };

  const handleBookMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTopic = meetingTopic.trim() || (isAr ? "جلسة إرشاد أكاديمي" : "Advising check-in");
    if (!meetingDate) {
      notifications.show({
        title: isAr ? "اختر التاريخ والوقت" : "Select date & time",
        message: isAr ? "يرجى تحديد تاريخ ووقت الموعد أولاً." : "Please pick a date and time first.",
        color: "orange",
      });
      return;
    }
    const parsed = new Date(meetingDate);
    if (Number.isNaN(parsed.getTime())) {
      notifications.show({
        title: isAr ? "تاريخ غير صالح" : "Invalid date",
        message: isAr ? "يرجى اختيار تاريخ ووقت صحيحين." : "Please choose a valid date and time.",
        color: "red",
      });
      return;
    }
    setBookingMeeting(true);
    try {
      await apiRequest("/api/v1/portal/meetings", {
        method: "POST",
        body: {
          scheduled_for: parsed.toISOString(),
          duration_minutes: 30,
          topic: trimmedTopic,
        },
      });
      setMeetingTopic("");
      setMeetingDate("");
      notifications.show({
        title: isAr ? "تم إرسال طلب الاجتماع" : "Meeting requested",
        message: isAr ? "تم إشعار مرشدك الأكاديمي بالموعد." : "Your professor has been notified.",
        color: "teal",
      });
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر حجز الموعد" : "Could not book meeting",
        message: err instanceof ApiError ? err.message : "Please check the date and try again.",
        color: "red",
      });
    } finally {
      setBookingMeeting(false);
    }
  };

  const handleBookSlot = async (slotId: string) => {
    setBookingSlotId(slotId);
    try {
      await apiRequest(`/api/v1/portal/slots/${slotId}/book`, {
        method: "POST",
        body: { topic: isAr ? "جلسة إرشاد أكاديمي" : "Advising check-in" },
      });
      notifications.show({
        title: isAr ? "تم حجز الموعد" : "Appointment booked",
        message: isAr ? "تم تأكيد الموعد وإشعار أستاذك." : "Confirmed and your professor was notified.",
        color: "teal",
      });
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الحجز" : "Booking failed",
        message: err instanceof ApiError ? err.message : "Slot may already be booked.",
        color: "red",
      });
    } finally {
      setBookingSlotId(null);
    }
  };

  const handleSendHelp = async () => {
    if (!helpMessage.trim()) return;
    setSendingHelp(true);
    try {
      await apiRequest("/api/v1/portal/help-requests", {
        method: "POST",
        body: { category: helpCategory, message: helpMessage.trim() },
      });
      notifications.show({
        title: isAr ? "تم إرسال طلب المساعدة" : "Help request sent",
        message: isAr ? "تم تنبيه مرشدك الأكاديمي فوراً." : "Your professor has been alerted.",
        color: "teal",
      });
      setHelpOpen(false);
      setHelpMessage("");
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الإرسال" : "Could not send",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setSendingHelp(false);
    }
  };

  const handleAddGoal = async () => {
    if (!goalTitle.trim()) return;
    setAddingGoal(true);
    try {
      await apiRequest("/api/v1/portal/goals", {
        method: "POST",
        body: { title: goalTitle.trim(), progress: 0 },
      });
      setGoalTitle("");
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إضافة الهدف" : "Could not add goal",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setAddingGoal(false);
    }
  };

  const handleGoalProgress = async (goalId: string, progress: number) => {
    try {
      await apiRequest(`/api/v1/portal/goals/${goalId}`, { method: "PATCH", body: { progress } });
      refresh();
    } catch {
      /* ignore */
    }
  };

  const handleSubmitTask = async () => {
    if (!submitTaskId) return;
    setSubmitting(true);
    try {
      const form = new FormData();
      if (submitNote.trim()) form.append("note", submitNote.trim());
      if (submitFile) form.append("file", submitFile);
      await apiRequest(`/api/v1/portal/tasks/${submitTaskId}/submit`, { method: "POST", body: form });
      notifications.show({
        title: isAr ? "تم تسليم العمل" : "Submission uploaded",
        message: isAr ? "تم إشعار مرشدك بالتسليم." : "Your professor has been notified.",
        color: "teal",
      });
      setSubmitTaskId(null);
      setSubmitFile(null);
      setSubmitNote("");
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل التسليم" : "Upload failed",
        message: err instanceof ApiError ? err.message : "Check file type & 5 MB size limit.",
        color: "red",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleWellbeing = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/portal/wellbeing", {
        method: "POST",
        body: {
          mood_score: mood,
          stress_level: stress,
          note: wellbeingNote.trim() || null,
          shared_with_advisor: shareWellbeing,
        },
      });
      setWellbeingNote("");
      notifications.show({
        title: isAr ? "تم حفظ التسجيل" : "Check-in saved",
        message: shareWellbeing
          ? isAr ? "تمت مشاركته مع مرشدك." : "Shared with your advisor."
          : isAr ? "محفوظ بشكل خاص لك فقط." : "Saved privately for you only.",
        color: "teal",
      });
      refresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل الحفظ" : "Save failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    }
  };

  const handleCourseHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseHelpTopic.trim() || !courseHelpDetails.trim()) return;
    try {
      await apiRequest("/api/v1/portal/course-help", {
        method: "POST",
        body: { topic: courseHelpTopic.trim(), details: courseHelpDetails.trim() },
      });
      setCourseHelpTopic("");
      setCourseHelpDetails("");
      notifications.show({
        title: isAr ? "تم إرسال الطلب بسرية" : "Anonymous request sent",
        message: isAr ? "هويتك محمية ولا تظهر للأستاذ." : "Your identity is kept anonymous.",
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل الإرسال" : "Request failed",
        message: err instanceof ApiError ? err.message : "Failed.",
        color: "red",
      });
    }
  };

  const handleSendChat = async (customText?: string) => {
    const text = (customText ?? chatInput).trim();
    if (!text) return;
    setChatBusy(true);
    try {
      await apiRequest("/api/v1/ai/student/chat", {
        method: "POST",
        body: { message: text, lang: isAr ? "ar" : "en" },
      });
      if (!customText) setChatInput("");
      queryClient.invalidateQueries({ queryKey: ["ai-student-chat"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الإرسال" : "Chat failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setChatBusy(false);
    }
  };

  const weightedGpa = React.useMemo(() => {
    const totalCredits = gpaCourses.reduce((a, c) => a + (c.credits || 0), 0);
    if (!totalCredits) return 0;
    return gpaCourses.reduce((a, c) => a + c.credits * c.grade, 0) / totalCredits;
  }, [gpaCourses]);

  return (
    <AppShell>
      {portalQuery.isLoading && (
        <Stack gap="md">
          <Skeleton height={110} radius="md" />
          <Skeleton height={280} radius="md" />
        </Stack>
      )}

      {portalQuery.isError && (
        <Alert color="orange" variant="light" title={isAr ? "البوابة غير مرتبطة بسجل طالب" : "Student portal not linked"}>
          {portalQuery.error instanceof ApiError
            ? portalQuery.error.message
            : "Ask your advisor or administrator to link your account to your student record."}
        </Alert>
      )}

      {data && (
        <Stack gap="lg">
          {/* Compact Top Student Context Bar */}
          <Card padding="md" radius="lg" withBorder>
            <Group justify="space-between" wrap="wrap" gap="sm">
              <Box>
                <Group gap="xs" wrap="wrap">
                  <Title order={3}>
                    {data.full_name ? `${data.full_name} ` : ""}
                    <Text span ff="monospace" fz={14} c="dimmed">
                      ({data.external_student_id})
                    </Text>
                  </Title>
                  <Badge variant="light" color="teal">
                    {data.major
                      ? isAr
                        ? data.major.name_ar
                        : data.major.name_en
                      : getCourseLabel(data.course, locale)}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed" mt={2}>
                  {isAr ? "المرشد الأكاديمي:" : "Assigned Professor:"} {data.advisor.name} ·{" "}
                  {data.advisor.office_hours}
                </Text>
              </Box>
              <Group gap="xs">
                <Button
                  size="xs"
                  color="orange"
                  leftSection={<IconHelpCircle size={14} />}
                  onClick={() => setHelpOpen(true)}
                >
                  {isAr ? "أحتاج مساعدة" : "I Need Help"}
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  component={Link}
                  href="/messages"
                  leftSection={<IconMessage size={14} />}
                >
                  {isAr ? "الرسائل" : "Messages"}
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconFileTypePdf size={14} />}
                  onClick={() =>
                    void apiDownloadFile(
                      `/api/v1/reports/students/${data.student_id}/pdf?version=student&lang=${isAr ? "ar" : "en"}`,
                      `acadion-support-${data.external_student_id}.pdf`
                    )
                  }
                >
                  {isAr ? "تقريري PDF" : "My Report PDF"}
                </Button>
              </Group>
            </Group>
          </Card>

          {/* SECTION 1: OVERVIEW / MY PROGRESS */}
          {section === "overview" && (
            <Stack gap="md">
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
                <Card padding="md" radius="md" withBorder>
                  <Text size="xs" c="dimmed">{isAr ? "نسبة نجاح الفصل ١" : "Semester 1 Pass Rate"}</Text>
                  <Title order={2} mt={4}>{Math.round(data.academics.sem1_pass_rate * 100)}%</Title>
                  <Text size="xs" c="dimmed">{data.academics.sem1_approved} / {data.academics.sem1_enrolled} · {data.academics.sem1_grade.toFixed(1)}/20</Text>
                </Card>
                <Card padding="md" radius="md" withBorder>
                  <Text size="xs" c="dimmed">{isAr ? "نسبة نجاح الفصل ٢" : "Semester 2 Pass Rate"}</Text>
                  <Title order={2} mt={4}>{Math.round(data.academics.sem2_pass_rate * 100)}%</Title>
                  <Text size="xs" c="dimmed">{data.academics.sem2_approved} / {data.academics.sem2_enrolled} · {data.academics.sem2_grade.toFixed(1)}/20</Text>
                </Card>
                <Card padding="md" radius="md" withBorder>
                  <Text size="xs" c="dimmed">{isAr ? "المهام المكتملة" : "Completed Tasks"}</Text>
                  <Title order={2} mt={4}>
                    {data.tasks.filter((t) => t.completed).length} / {data.tasks.length}
                  </Title>
                  <Text size="xs" c="dimmed">{isAr ? "تقدم خطتك الأسبوعية" : "Weekly plan progress"}</Text>
                </Card>
              </SimpleGrid>

              <Card padding="lg" radius="lg" withBorder>
                <Title order={4} mb="xs">{data.feedback.headline}</Title>
                <Text size="sm" c="dimmed" mb="md">{data.feedback.opening_note}</Text>
                <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                  <Paper p="md" radius="md" withBorder>
                    <Text fw={700} size="sm" c="teal" mb="xs">
                      {isAr ? "ما يسير بشكل جيد" : "What is going well"}
                    </Text>
                    <Stack gap={6}>
                      {data.feedback.going_well.map((item, i) => (
                        <Text key={i} size="sm">• {item}</Text>
                      ))}
                    </Stack>
                  </Paper>
                  <Paper p="md" radius="md" withBorder>
                    <Text fw={700} size="sm" c="orange" mb="xs">
                      {isAr ? "نقاط تحتاج إلى اهتمامك" : "Areas needing attention"}
                    </Text>
                    <Stack gap={6}>
                      {data.feedback.needs_attention.map((item, i) => (
                        <Text key={i} size="sm">• {item}</Text>
                      ))}
                    </Stack>
                  </Paper>
                </SimpleGrid>
              </Card>

              <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
                <Card padding="lg" radius="lg" withBorder>
                  <Title order={4} mb="sm">{isAr ? "إعلانات الأستاذ" : "Professor Announcements"}</Title>
                  <Stack gap="xs">
                    {(data.announcements ?? []).length === 0 ? (
                      <Text size="sm" c="dimmed">{isAr ? "لا توجد إعلانات حالياً." : "No announcements yet."}</Text>
                    ) : (
                      (data.announcements ?? []).map((a) => (
                        <Paper key={a.id} p="sm" radius="md" withBorder>
                          <Text size="sm" fw={600}>{a.title}</Text>
                          <Text size="xs" mt={4}>{a.body}</Text>
                          <Text size="xs" c="dimmed" mt={4}>{new Date(a.created_at).toLocaleDateString()}</Text>
                        </Paper>
                      ))
                    )}
                  </Stack>
                </Card>

                <Card padding="lg" radius="lg" withBorder>
                  <Title order={4} mb="sm">{isAr ? "الخط الزمني لتقدمي" : "Progress Timeline"}</Title>
                  <Stack gap="xs">
                    {(data.progress_timeline ?? []).length === 0 ? (
                      <Text size="sm" c="dimmed">{isAr ? "ابدأ بإنجاز أول مهمة أو حجز موعد." : "Complete a task or book a slot to start your timeline."}</Text>
                    ) : (
                      (data.progress_timeline ?? []).slice(0, 8).map((ev, i) => (
                        <Paper key={i} p="xs" radius="sm" withBorder>
                          <Group justify="space-between">
                            <Text size="xs" fw={600}>{ev.title}</Text>
                            <Text size="xs" c="dimmed">{new Date(ev.timestamp).toLocaleDateString()}</Text>
                          </Group>
                        </Paper>
                      ))
                    )}
                  </Stack>
                </Card>
              </SimpleGrid>
            </Stack>
          )}

          {/* SECTION 2: TASKS, GOALS & GPA */}
          {section === "tasks" && (
            <Stack gap="md">
              <Grid gutter="md">
                <Grid.Col span={{ base: 12, lg: 7 }}>
                  <Card padding="lg" radius="lg" withBorder>
                    <Title order={4} mb="sm">{isAr ? "مهامي وتسليم الملفات" : "My Tasks & File Submissions"}</Title>
                    <Stack gap="xs">
                      {data.tasks.length === 0 ? (
                        <Text size="sm" c="dimmed">{isAr ? "لا توجد مهام مسندة حالياً." : "No tasks assigned yet."}</Text>
                      ) : (
                        data.tasks.map((t) => (
                          <Paper key={t.id} p="sm" radius="md" withBorder>
                            <Group justify="space-between" wrap="wrap" gap="xs">
                              <Checkbox
                                checked={t.completed}
                                onChange={(e) => void toggleTask(t.id, e.currentTarget.checked)}
                                label={
                                  <Box>
                                    <Text size="sm" fw={600} td={t.completed ? "line-through" : undefined}>
                                      {t.title}
                                    </Text>
                                    {t.description && <Text size="xs" c="dimmed">{t.description}</Text>}
                                    {t.due_date && <Text size="xs" c="dimmed">{isAr ? "الاستحقاق:" : "Due:"} {t.due_date}</Text>}
                                  </Box>
                                }
                              />
                              <Group gap="xs">
                                {(t.submissions ?? []).length > 0 && (
                                  <Badge size="xs" color="teal">
                                    {(t.submissions ?? []).length} {isAr ? "مرفوع" : "submitted"}
                                  </Badge>
                                )}
                                <Button size="compact-xs" variant="light" leftSection={<IconUpload size={12} />} onClick={() => setSubmitTaskId(t.id)}>
                                  {isAr ? "رفع ملف" : "Submit"}
                                </Button>
                              </Group>
                            </Group>
                          </Paper>
                        ))
                      )}
                    </Stack>

                    <Divider my="md" />
                    <Title order={5} mb="xs">{isAr ? "خطة العمل المقترحة" : "Recommended Action Plan"}</Title>
                    <Stack gap="xs">
                      {data.feedback.action_plan.map((step, i) => (
                        <Paper key={i} p="sm" radius="md" withBorder>
                          <Group justify="space-between">
                            <Text size="sm" fw={600}>{i + 1}. {step.title}</Text>
                            <Badge size="xs" variant="light">{step.timeline}</Badge>
                          </Group>
                          <Text size="xs" c="dimmed" mt={4}>{step.detail}</Text>
                        </Paper>
                      ))}
                    </Stack>
                  </Card>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 5 }}>
                  <Stack gap="md">
                    <Card padding="lg" radius="lg" withBorder>
                      <Group gap="xs" mb="sm">
                        <IconTarget size={18} />
                        <Title order={4}>{isAr ? "أهدافي الشخصية" : "My Goals & Progress"}</Title>
                      </Group>
                      <Group mb="sm">
                        <TextInput
                          placeholder={isAr ? "أضف هدفاً جديداً..." : "Add a study goal..."}
                          value={goalTitle}
                          onChange={(e) => setGoalTitle(e.currentTarget.value)}
                          style={{ flex: 1 }}
                        />
                        <Button size="sm" loading={addingGoal} onClick={() => void handleAddGoal()} disabled={!goalTitle.trim()}>
                          {isAr ? "إضافة" : "Add"}
                        </Button>
                      </Group>
                      <Stack gap="sm">
                        {(data.goals ?? []).map((g) => (
                          <Paper key={g.id} p="sm" radius="md" withBorder>
                            <Group justify="space-between" mb={4}>
                              <Text size="sm" fw={600}>{g.title}</Text>
                              <Badge size="xs" color={g.status === "completed" ? "green" : "teal"}>{g.progress}%</Badge>
                            </Group>
                            <Progress value={g.progress} color={g.status === "completed" ? "green" : "teal"} mb="xs" />
                            <Slider size="xs" min={0} max={100} step={5} defaultValue={g.progress} onChangeEnd={(v) => void handleGoalProgress(g.id, v)} />
                          </Paper>
                        ))}
                      </Stack>
                    </Card>

                    <Card padding="lg" radius="lg" withBorder>
                      <Group justify="space-between" mb="sm">
                        <Title order={4}>{isAr ? "حاسبة المعدل" : "GPA Calculator"}</Title>
                        <Badge size="lg" color="teal">{weightedGpa.toFixed(2)} / 20</Badge>
                      </Group>
                      <Stack gap="xs">
                        {gpaCourses.map((c, idx) => (
                          <SimpleGrid key={idx} cols={3} spacing="xs">
                            <TextInput
                              size="xs"
                              value={c.name}
                              onChange={(e) => {
                                const next = [...gpaCourses];
                                next[idx] = { ...c, name: e.currentTarget.value };
                                setGpaCourses(next);
                              }}
                            />
                            <NumberInput
                              size="xs"
                              min={1}
                              max={12}
                              value={c.credits}
                              onChange={(v) => {
                                const next = [...gpaCourses];
                                next[idx] = { ...c, credits: Number(v) || 1 };
                                setGpaCourses(next);
                              }}
                            />
                            <NumberInput
                              size="xs"
                              min={0}
                              max={20}
                              step={0.5}
                              value={c.grade}
                              onChange={(v) => {
                                const next = [...gpaCourses];
                                next[idx] = { ...c, grade: Number(v) || 0 };
                                setGpaCourses(next);
                              }}
                            />
                          </SimpleGrid>
                        ))}
                      </Stack>
                    </Card>
                  </Stack>
                </Grid.Col>
              </Grid>
            </Stack>
          )}

          {/* SECTION 3: MEETINGS, SLOTS & HELP REQUESTS */}
          {section === "meetings" && (
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Card padding="lg" radius="lg" withBorder h="100%">
                  <Group gap="xs" mb="sm">
                    <IconCalendarEvent size={18} />
                    <Title order={4}>{isAr ? "المواعيد المتاحة مع أستاذك" : "Available Office-Hour Slots"}</Title>
                  </Group>
                  <Stack gap="xs" mb="md">
                    {(data.available_slots ?? []).length === 0 ? (
                      <Text size="sm" c="dimmed">{isAr ? "لا توجد أوقات منشورة حالياً — يمكنك طلب موعد أدناه." : "No open slots published yet — request a custom time below."}</Text>
                    ) : (
                      (data.available_slots ?? []).map((s) => (
                        <Paper key={s.id} p="sm" radius="md" withBorder>
                          <Group justify="space-between" wrap="wrap">
                            <Box>
                              <Text size="sm" fw={600}>{new Date(s.starts_at).toLocaleString()}</Text>
                              <Text size="xs" c="dimmed">{s.location || (isAr ? "المكتب / أونلاين" : "Office / Online")}</Text>
                            </Box>
                            <Button size="xs" leftSection={<IconCheck size={12} />} loading={bookingSlotId === s.id} onClick={() => void handleBookSlot(s.id)}>
                              {isAr ? "حجز" : "Book"}
                            </Button>
                          </Group>
                        </Paper>
                      ))
                    )}
                  </Stack>

                  <Divider my="md" />
                  <Title order={5} mb="xs">{isAr ? "طلب موعد مخصص" : "Request Custom Meeting"}</Title>
                  <form onSubmit={handleBookMeeting}>
                    <Stack gap="sm">
                      <TextInput
                        label={isAr ? "موضوع الاجتماع" : "Meeting topic"}
                        placeholder={isAr ? "مراجعة خطة الدراسة" : "Course study plan"}
                        value={meetingTopic}
                        onChange={(e) => setMeetingTopic(e.currentTarget.value)}
                        required
                      />
                      <TextInput
                        label={isAr ? "التاريخ والوقت" : "Preferred date & time"}
                        type="datetime-local"
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.currentTarget.value)}
                        required
                      />
                      <Button type="submit" loading={bookingMeeting} leftSection={<IconCalendarPlus size={14} />}>
                        {isAr ? "إرسال طلب الموعد" : "Request Meeting"}
                      </Button>
                    </Stack>
                  </form>
                </Card>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Stack gap="md">
                  <Card padding="lg" radius="lg" withBorder>
                    <Title order={4} mb="sm">{isAr ? "مواعيدي القادمة" : "My Scheduled Meetings"}</Title>
                    <Stack gap="xs">
                      {data.meetings.length === 0 ? (
                        <Text size="sm" c="dimmed">{isAr ? "لا توجد مواعيد محجوزة بعد." : "No meetings booked yet."}</Text>
                      ) : (
                        data.meetings.map((m) => (
                          <Paper key={m.id} p="sm" radius="md" withBorder>
                            <Group justify="space-between">
                              <Text size="sm" fw={600}>{m.topic}</Text>
                              <Badge size="xs" color={m.status === "confirmed" ? "teal" : "blue"}>{m.status}</Badge>
                            </Group>
                            <Text size="xs" c="dimmed">{new Date(m.scheduled_for).toLocaleString()} · {m.duration_minutes} min</Text>
                          </Paper>
                        ))
                      )}
                    </Stack>
                  </Card>

                  <Card padding="lg" radius="lg" withBorder>
                    <Group justify="space-between" mb="sm">
                      <Title order={4}>{isAr ? "طلبات المساعدة" : "My Help Requests"}</Title>
                      <Button size="xs" color="orange" onClick={() => setHelpOpen(true)}>
                        {isAr ? "طلب جديد" : "New Request"}
                      </Button>
                    </Group>
                    <Stack gap="xs">
                      {(data.help_requests ?? []).length === 0 ? (
                        <Text size="sm" c="dimmed">{isAr ? "لم ترسل أي طلبات مساعدة بعد." : "No help requests submitted yet."}</Text>
                      ) : (
                        (data.help_requests ?? []).map((h) => (
                          <Paper key={h.id} p="sm" radius="md" withBorder>
                            <Group justify="space-between" mb={4}>
                              <Badge size="xs" variant="outline">{h.category}</Badge>
                              <Badge size="xs" color={h.status === "resolved" ? "green" : "orange"}>{h.status}</Badge>
                            </Group>
                            <Text size="sm">{h.message}</Text>
                          </Paper>
                        ))
                      )}
                    </Stack>
                  </Card>
                </Stack>
              </Grid.Col>
            </Grid>
          )}

          {/* SECTION 4: AI STUDY COACH & RESOURCES */}
          {section === "coach" && (
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 7 }}>
                <Card padding="lg" radius="lg" withBorder>
                  <Group gap="xs" mb="xs">
                    <IconSparkles size={20} color="var(--mantine-color-teal-6)" />
                    <Title order={4}>{isAr ? "المساعد الدراسي الذكي" : "AI Study Coach"}</Title>
                  </Group>
                  <Alert color="teal" variant="light" mb="sm">
                    <Text size="xs">
                      {chatHistoryQuery.data?.privacy_notice ||
                        (isAr
                          ? "محادثاتك خاصة ولا تحتوي على أي درجات خطورة. في حالات الضيق الشديد تظهر لك موارد مساندة فورية."
                          : "Your chats are private and never include risk scores. Serious distress triggers immediate human support resources.")}
                    </Text>
                  </Alert>
                  <Group gap="xs" mb="sm" wrap="wrap">
                    {[
                      isAr ? "اصنع لي خطة دراسة لهذا الأسبوع" : "Build a weekly study plan for me",
                      isAr ? "ساعدني في تقسيم مهامي اليومية" : "Help me break down my open tasks",
                      isAr ? "ما أفضل طرق المذاكرة الفعّالة؟" : "Share effective study techniques",
                    ].map((chip) => (
                      <Button key={chip} size="compact-xs" variant="default" onClick={() => void handleSendChat(chip)} disabled={chatBusy}>
                        {chip}
                      </Button>
                    ))}
                  </Group>
                  <ScrollArea h={280} mb="sm">
                    <Stack gap="xs">
                      {(chatHistoryQuery.data?.messages ?? []).map((m) => (
                        <Paper
                          key={m.id}
                          p="sm"
                          radius="md"
                          withBorder
                          style={{
                            borderColor: m.crisis_flagged ? "var(--mantine-color-red-6)" : undefined,
                            background:
                              m.role === "assistant"
                                ? "color-mix(in srgb, var(--mantine-color-teal-6) 8%, transparent)"
                                : undefined,
                          }}
                        >
                          {m.crisis_flagged && m.role === "assistant" && (
                            <Group gap={6} mb={4}>
                              <IconAlertTriangle size={14} color="var(--mantine-color-red-6)" />
                              <Text size="xs" fw={700} c="red">
                                {isAr ? "موارد الدعم الفوري" : "Immediate Support Resources"}
                              </Text>
                            </Group>
                          )}
                          <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>{m.content}</Text>
                        </Paper>
                      ))}
                    </Stack>
                  </ScrollArea>
                  <Group align="flex-end">
                    <Textarea
                      placeholder={isAr ? "اسأل المساعد الدراسي..." : "Ask for a study plan or technique..."}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.currentTarget.value)}
                      minRows={1}
                      autosize
                      style={{ flex: 1 }}
                    />
                    <Button rightSection={<IconSend size={14} />} loading={chatBusy} disabled={!chatInput.trim()} onClick={() => void handleSendChat()}>
                      {isAr ? "إرسال" : "Ask"}
                    </Button>
                  </Group>
                </Card>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 5 }}>
                <Card padding="lg" radius="lg" withBorder h="100%">
                  <Group gap="xs" mb="sm">
                    <IconBook size={18} />
                    <Title order={4}>{isAr ? "مصادر التخصص والجامعة" : "Major & University Resources"}</Title>
                  </Group>
                  <Stack gap="xs">
                    {(data.resources ?? []).map((r) => (
                      <Paper key={r.id} p="sm" radius="md" withBorder>
                        <Group justify="space-between">
                          <Text size="sm" fw={600}>{isAr ? r.title_ar : r.title_en}</Text>
                          <Badge size="xs" variant="light">{r.resource_type}</Badge>
                        </Group>
                        {(isAr ? r.description_ar : r.description_en) && (
                          <Text size="xs" c="dimmed" mt={2}>{isAr ? r.description_ar : r.description_en}</Text>
                        )}
                        {r.url && (
                          <Anchor href={r.url} target="_blank" size="xs" mt={4} display="inline-block">
                            {isAr ? "فتح الرابط" : "Open resource"}
                          </Anchor>
                        )}
                      </Paper>
                    ))}
                  </Stack>
                </Card>
              </Grid.Col>
            </Grid>
          )}

          {/* SECTION 5: WELLBEING, ANONYMOUS HELP & MILESTONES */}
          {section === "wellbeing" && (
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Card padding="lg" radius="lg" withBorder>
                  <Group gap="xs" mb="sm">
                    <IconHeartHandshake size={18} />
                    <Title order={4}>{isAr ? "تسجيل الرفاهية الخاص" : "Private Wellbeing Check-in"}</Title>
                  </Group>
                  <form onSubmit={handleWellbeing}>
                    <Stack gap="sm">
                      <Box>
                        <Text size="xs" mb={4}>{isAr ? "كيف تشعر اليوم؟ (1-5)" : "Mood (1-5)"}</Text>
                        <Rating value={mood} onChange={setMood} />
                      </Box>
                      <Box>
                        <Text size="xs" mb={4}>{isAr ? "مستوى الضغط الدراسي (1-5)" : "Stress level (1-5)"}</Text>
                        <Rating value={stress} onChange={setStress} />
                      </Box>
                      <Textarea label={isAr ? "ملاحظة خاصة (اختياري)" : "Private note (optional)"} value={wellbeingNote} onChange={(e) => setWellbeingNote(e.currentTarget.value)} />
                      <Switch label={isAr ? "مشاركة هذا التسجيل مع مرشدي الأكاديمي" : "Share this check-in with my professor"} checked={shareWellbeing} onChange={(e) => setShareWellbeing(e.currentTarget.checked)} />
                      <Button type="submit">{isAr ? "حفظ" : "Save Check-in"}</Button>
                    </Stack>
                  </form>
                </Card>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Stack gap="md">
                  <Card padding="lg" radius="lg" withBorder>
                    <Title order={4} mb="xs">{isAr ? "طلب مساعدة مجهول الهوية في مقرر" : "Anonymous Course Help"}</Title>
                    <Text size="xs" c="dimmed" mb="sm">
                      {isAr ? "لا يرى الأستاذ اسمك أو رقمك الجامعي." : "Your name and student ID are hidden from professors."}
                    </Text>
                    <form onSubmit={handleCourseHelp}>
                      <Stack gap="xs">
                        <TextInput label={isAr ? "الموضوع" : "Topic"} value={courseHelpTopic} onChange={(e) => setCourseHelpTopic(e.currentTarget.value)} required />
                        <Textarea label={isAr ? "التفاصيل" : "Details"} value={courseHelpDetails} onChange={(e) => setCourseHelpDetails(e.currentTarget.value)} required />
                        <Button type="submit" variant="light">{isAr ? "إرسال بسرية" : "Submit Anonymously"}</Button>
                      </Stack>
                    </form>
                  </Card>

                  <Card padding="lg" radius="lg" withBorder>
                    <Title order={4} mb="sm">{isAr ? "إنجازاتي الشخصية" : "Personal Milestones"}</Title>
                    <Stack gap="xs">
                      {data.achievements.map((a) => (
                        <Group key={a.id} gap="xs">
                          <IconAward size={18} color="var(--mantine-color-teal-6)" />
                          <Text size="sm" fw={600}>{a.title}</Text>
                        </Group>
                      ))}
                    </Stack>
                  </Card>
                </Stack>
              </Grid.Col>
            </Grid>
          )}

          {/* Modals */}
          <Modal opened={helpOpen} onClose={() => setHelpOpen(false)} title={isAr ? "طلب مساعدة من مرشدك" : "Request Support from Your Professor"}>
            <Stack gap="sm">
              <Select
                label={isAr ? "نوع الدعم" : "Category"}
                data={[
                  { value: "academic", label: isAr ? "أكاديمي" : "Academic" },
                  { value: "financial", label: isAr ? "مالي" : "Financial" },
                  { value: "personal", label: isAr ? "شخصي" : "Personal" },
                ]}
                value={helpCategory}
                onChange={(v) => v && setHelpCategory(v)}
              />
              <Textarea label={isAr ? "كيف يمكننا مساعدتك؟" : "How can we help?"} minRows={3} value={helpMessage} onChange={(e) => setHelpMessage(e.currentTarget.value)} required />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setHelpOpen(false)}>{isAr ? "إلغاء" : "Cancel"}</Button>
                <Button color="orange" loading={sendingHelp} disabled={!helpMessage.trim()} onClick={() => void handleSendHelp()}>
                  {isAr ? "إرسال الطلب" : "Send Request"}
                </Button>
              </Group>
            </Stack>
          </Modal>

          <Modal opened={Boolean(submitTaskId)} onClose={() => setSubmitTaskId(null)} title={isAr ? "تسليم ملف للمهمة" : "Submit Task Attachment"}>
            <Stack gap="sm">
              <Textarea label={isAr ? "ملاحظة (اختياري)" : "Note (optional)"} value={submitNote} onChange={(e) => setSubmitNote(e.currentTarget.value)} />
              <FileInput label={isAr ? "الملف (حد أقصى 5MB)" : "File (max 5 MB)"} accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.txt,.zip" value={submitFile} onChange={setSubmitFile} />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setSubmitTaskId(null)}>{isAr ? "إلغاء" : "Cancel"}</Button>
                <Button loading={submitting} disabled={!submitFile && !submitNote.trim()} onClick={() => void handleSubmitTask()}>
                  {isAr ? "تسليم" : "Submit"}
                </Button>
              </Group>
            </Stack>
          </Modal>
        </Stack>
      )}
    </AppShell>
  );
}
