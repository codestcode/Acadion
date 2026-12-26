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
  Grid,
  Group,
  NumberInput,
  Paper,
  Progress,
  Rating,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAward,
  IconBook,
  IconCalendarPlus,
  IconCheck,
  IconFileTypePdf,
  IconHeartHandshake,
  IconHelpCircle,
  IconMessage,
  IconSend,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";

interface PortalData {
  student_id: string;
  external_student_id: string;
  course: number;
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
  }>;
  meetings: Array<{
    id: string;
    scheduled_for: string;
    duration_minutes: number;
    topic: string;
    status: string;
  }>;
  messages: Array<{
    id: string;
    sender_id: string | null;
    is_mine: boolean;
    body: string;
    created_at: string;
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
}

export default function StudentPortalPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const [meetingTopic, setMeetingTopic] = React.useState("");
  const [meetingDate, setMeetingDate] = React.useState("");
  const [msgBody, setMsgBody] = React.useState("");
  const [mood, setMood] = React.useState(4);
  const [stress, setStress] = React.useState(2);
  const [wellbeingNote, setWellbeingNote] = React.useState("");
  const [shareWellbeing, setShareWellbeing] = React.useState(false);
  const [helpTopic, setHelpTopic] = React.useState("");
  const [helpDetails, setHelpDetails] = React.useState("");

  // GPA Calculator local state (pure client math, no rankings)
  const [gpaCourses, setGpaCourses] = React.useState([
    { name: "Course 1", credits: 6, grade: 14 },
    { name: "Course 2", credits: 6, grade: 13 },
    { name: "Course 3", credits: 6, grade: 15 },
  ]);

  const portalQuery = useQuery<PortalData>({
    queryKey: ["student-portal-me", locale],
    queryFn: () => apiRequest<PortalData>(`/api/v1/portal/me?lang=${isAr ? "ar" : "en"}`),
    enabled: Boolean(user && user.role === "viewer"),
  });

  const data = portalQuery.data;

  const toggleTask = async (taskId: string, completed: boolean) => {
    try {
      await apiRequest(`/api/v1/portal/tasks/${taskId}`, {
        method: "PATCH",
        body: { completed },
      });
      queryClient.invalidateQueries({ queryKey: ["student-portal-me"] });
    } catch (err) {
      notifications.show({
        title: "Could not update task",
        message: err instanceof ApiError ? err.message : "Failed.",
        color: "red",
      });
    }
  };

  const handleBookMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTopic.trim() || !meetingDate) return;
    try {
      await apiRequest("/api/v1/portal/meetings", {
        method: "POST",
        body: {
          scheduled_for: new Date(meetingDate).toISOString(),
          duration_minutes: 30,
          topic: meetingTopic.trim(),
        },
      });
      setMeetingTopic("");
      setMeetingDate("");
      notifications.show({
        title: isAr ? "تم إرسال طلب الاجتماع" : "Meeting requested",
        message: isAr ? "سيتم تأكيد الموعد من مرشدك الأكاديمي." : "Your professor has been notified.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["student-portal-me"] });
    } catch (err) {
      notifications.show({
        title: "Request failed",
        message: err instanceof ApiError ? err.message : "Could not book meeting.",
        color: "red",
      });
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    try {
      await apiRequest("/api/v1/portal/messages", {
        method: "POST",
        body: { body: msgBody.trim() },
      });
      setMsgBody("");
      queryClient.invalidateQueries({ queryKey: ["student-portal-me"] });
    } catch (err) {
      notifications.show({
        title: "Message failed",
        message: err instanceof ApiError ? err.message : "Could not send message.",
        color: "red",
      });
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
          ? isAr
            ? "تمت مشاركته مع مرشدك بناءً على اختيارك."
            : "Shared with your advisor as requested."
          : isAr
            ? "محفوظ بشكل خاص لك فقط."
            : "Saved privately for you only.",
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["student-portal-me"] });
    } catch (err) {
      notifications.show({
        title: "Save failed",
        message: err instanceof ApiError ? err.message : "Could not save check-in.",
        color: "red",
      });
    }
  };

  const handleAnonymousHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!helpTopic.trim() || !helpDetails.trim()) return;
    try {
      await apiRequest("/api/v1/portal/course-help", {
        method: "POST",
        body: { topic: helpTopic.trim(), details: helpDetails.trim() },
      });
      setHelpTopic("");
      setHelpDetails("");
      notifications.show({
        title: isAr ? "تم إرسال طلب المساعدة بشكل مجهول" : "Anonymous help request sent",
        message: isAr ? "لن يظهر اسمك أو رقمك الجامعي للأستاذ." : "Your identity is hidden from professors.",
        color: "green",
      });
    } catch (err) {
      notifications.show({
        title: "Request failed",
        message: err instanceof ApiError ? err.message : "Could not submit help request.",
        color: "red",
      });
    }
  };

  const calcGpa = React.useMemo(() => {
    const totalCredits = gpaCourses.reduce((acc, c) => acc + (c.credits || 0), 0);
    if (totalCredits <= 0) return 0;
    const weighted = gpaCourses.reduce((acc, c) => acc + c.credits * c.grade, 0);
    return weighted / totalCredits;
  }, [gpaCourses]);

  const completedTasks = (data?.tasks ?? []).filter((t) => t.completed).length;
  const totalTasks = data?.tasks.length ?? 0;
  const taskProgress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return (
    <AppShell>
      {user?.role !== "viewer" ? (
        <Alert color="teal" variant="light" title="Student Portal View">
          This portal is designed for Student accounts (`viewer` role linked to a student record).
          Professors and Admins can create linked student accounts from any student&apos;s detail page.
        </Alert>
      ) : portalQuery.isLoading ? (
        <Stack gap="md">
          <Skeleton height={110} radius={12} />
          <Skeleton height={220} radius={12} />
        </Stack>
      ) : !data ? (
        <Alert color="orange" variant="light" title="No linked student record">
          Your student account is not linked to an academic record yet. Please contact your professor or administrator.
        </Alert>
      ) : (
        <Stack gap="md">
          {/* Header Banner */}
          <Card p={24} className="hd-hero-slab">
            <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
              <Box>
                <Badge size="sm" variant="filled" color="teal" mb={6}>
                  {getCourseLabel(data.course)}
                </Badge>
                <Title order={1} fz={24} c="#FFFFFF">
                  {data.feedback.headline}
                </Title>
                <Text fz={13.5} c="#C5E0E1" mt={6} maw={640}>
                  {data.feedback.opening_note}
                </Text>
              </Box>
              <Button
                variant="white"
                color="dark"
                leftSection={<IconFileTypePdf size={15} />}
                onClick={() =>
                  void apiDownloadFile(
                    `/api/v1/reports/students/${data.student_id}/pdf?version=student&lang=${isAr ? "ar" : "en"}`,
                    `acadion-student-support-${data.external_student_id}.pdf`
                  )
                }
              >
                {isAr ? "تحميل ملخصي (PDF)" : "Download My Summary (PDF)"}
              </Button>
            </Group>
          </Card>

          {/* Academic Progress Cards (NO raw risk %, NO model names) */}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
            <Card p={20}>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "الفصل الأول" : "Semester 1 Progress"}
              </Text>
              <Text fz={28} fw={800} className="tabular-nums" mt={4}>
                {data.academics.sem1_approved} / {data.academics.sem1_enrolled}
              </Text>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "متوسط الدرجات" : "Average grade"}: {data.academics.sem1_grade.toFixed(1)}/20
              </Text>
            </Card>
            <Card p={20}>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "الفصل الثاني" : "Semester 2 Progress"}
              </Text>
              <Text fz={28} fw={800} className="tabular-nums" mt={4}>
                {data.academics.sem2_approved} / {data.academics.sem2_enrolled}
              </Text>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "متوسط الدرجات" : "Average grade"}: {data.academics.sem2_grade.toFixed(1)}/20
              </Text>
            </Card>
            <Card p={20}>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr ? "تقدم خطة الأسبوع" : "Weekly Action Progress"}
              </Text>
              <Text fz={28} fw={800} className="tabular-nums" mt={4}>
                {completedTasks} / {totalTasks}
              </Text>
              <Progress value={taskProgress} mt={8} size={6} color="teal" />
            </Card>
          </SimpleGrid>

          <Tabs defaultValue="plan">
            <Tabs.List mb="md">
              <Tabs.Tab value="plan" leftSection={<IconCheck size={14} />}>
                {isAr ? "ماذا أفعل هذا الأسبوع؟" : "What should I do this week?"}
              </Tabs.Tab>
              <Tabs.Tab value="advisor" leftSection={<IconCalendarPlus size={14} />}>
                {isAr ? "المرشد والاجتماعات" : "Advisor & Meetings"}
              </Tabs.Tab>
              <Tabs.Tab value="wellbeing" leftSection={<IconHeartHandshake size={14} />}>
                {isAr ? "الصحة النفسية ومساعدة المقررات" : "Wellbeing & Course Help"}
              </Tabs.Tab>
              <Tabs.Tab value="tools" leftSection={<IconBook size={14} />}>
                {isAr ? "حاسبة المعدل والإنجازات" : "GPA Calculator & Achievements"}
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="plan">
              <Grid gutter="md">
                <Grid.Col span={{ base: 12, lg: 7 }}>
                  <Card p={20}>
                    <Title order={2} mb="xs">
                      {isAr ? "قائمة المهام والتوصيات" : "Action Checklist"}
                    </Title>
                    <Stack gap="sm">
                      {data.tasks.map((task) => (
                        <Paper key={task.id} p="sm" withBorder>
                          <Checkbox
                            checked={task.completed}
                            onChange={(e) => void toggleTask(task.id, e.currentTarget.checked)}
                            label={
                              <Text fw={600} td={task.completed ? "line-through" : undefined}>
                                {task.title}
                              </Text>
                            }
                            description={task.description ?? undefined}
                          />
                        </Paper>
                      ))}
                      {data.feedback.action_plan.map((step, idx) => (
                        <Paper key={idx} p="sm" withBorder>
                          <Group justify="space-between" mb={2}>
                            <Text fz={13.5} fw={600}>
                              {step.title}
                            </Text>
                            <Badge size="xs" variant="light" color="teal">
                              {step.timeline}
                            </Badge>
                          </Group>
                          <Text fz={12.5} c="var(--acadion-text-secondary)">
                            {step.detail}
                          </Text>
                        </Paper>
                      ))}
                    </Stack>
                  </Card>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 5 }}>
                  <Stack gap="md">
                    <Card p={20}>
                      <Title order={2} mb="xs">
                        {isAr ? "ما يسير بشكل جيد" : "What is going well"}
                      </Title>
                      <Stack gap={6}>
                        {data.feedback.going_well.map((g, i) => (
                          <Text key={i} fz={13}>
                            • {g}
                          </Text>
                        ))}
                      </Stack>
                    </Card>
                    <Card p={20}>
                      <Title order={2} mb="xs">
                        {isAr ? "نقاط للتركيز المبكر" : "Areas to focus on"}
                      </Title>
                      <Stack gap={6}>
                        {data.feedback.needs_attention.map((n, i) => (
                          <Text key={i} fz={13}>
                            • {n}
                          </Text>
                        ))}
                      </Stack>
                    </Card>
                  </Stack>
                </Grid.Col>
              </Grid>
            </Tabs.Panel>

            <Tabs.Panel value="advisor">
              <Grid gutter="md">
                <Grid.Col span={{ base: 12, lg: 6 }}>
                  <Card p={20}>
                    <Title order={2} mb="xs">
                      {isAr ? "حجز اجتماع مع مرشدك" : "Book a Meeting"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)" mb="md">
                      {data.advisor.name} · {data.advisor.email} · {data.advisor.office_hours}
                    </Text>
                    <form onSubmit={handleBookMeeting}>
                      <Stack gap="sm">
                        <TextInput
                          label={isAr ? "موضوع الاجتماع" : "Meeting topic"}
                          placeholder="Course study plan"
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
                        <Button type="submit" leftSection={<IconCalendarPlus size={14} />}>
                          {isAr ? "طلب حجز موعد" : "Request meeting"}
                        </Button>
                      </Stack>
                    </form>
                  </Card>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 6 }}>
                  <Card p={20}>
                    <Title order={2} mb="xs">
                      {isAr ? "مراسلة المرشد" : "Message Your Professor"}
                    </Title>
                    <Stack gap="xs" mb="md" mah={200} style={{ overflowY: "auto" }}>
                      {data.messages.map((m) => (
                        <Paper key={m.id} p="xs" withBorder>
                          <Text fz={12.5} fw={m.is_mine ? 600 : 400}>
                            {m.body}
                          </Text>
                          <Text fz={10.5} c="var(--acadion-text-secondary)">
                            {new Date(m.created_at).toLocaleString()}
                          </Text>
                        </Paper>
                      ))}
                    </Stack>
                    <form onSubmit={handleSendMessage}>
                      <Group align="flex-end" gap="xs">
                        <TextInput
                          style={{ flex: 1 }}
                          placeholder={isAr ? "اكتب رسالتك..." : "Write a message..."}
                          value={msgBody}
                          onChange={(e) => setMsgBody(e.currentTarget.value)}
                        />
                        <Button type="submit" leftSection={<IconMessage size={14} />}>
                          {isAr ? "إرسال" : "Send"}
                        </Button>
                      </Group>
                    </form>
                  </Card>
                </Grid.Col>
              </Grid>
            </Tabs.Panel>

            <Tabs.Panel value="wellbeing">
              <Grid gutter="md">
                <Grid.Col span={{ base: 12, lg: 6 }}>
                  <Card p={20}>
                    <Title order={2} mb={4}>
                      {isAr ? "تسجيل الصحة النفسية الخاص" : "Private Wellbeing Check-in"}
                    </Title>
                    <Text fz={12.5} c="var(--acadion-text-secondary)" mb="md">
                      {isAr
                        ? "يبقى هذا التسجيل خاصاً بك تماماً ما لم تختر مشاركته مع مرشدك."
                        : "Completely private unless you explicitly choose to share it with your advisor."}
                    </Text>
                    <form onSubmit={handleWellbeing}>
                      <Stack gap="sm">
                        <Group justify="space-between">
                          <Text fz={13}>{isAr ? "المزاج العام (1-5)" : "Mood (1–5)"}</Text>
                          <Rating value={mood} onChange={setMood} />
                        </Group>
                        <Group justify="space-between">
                          <Text fz={13}>{isAr ? "مستوى التوتر (1-5)" : "Stress level (1–5)"}</Text>
                          <Rating value={stress} onChange={setStress} />
                        </Group>
                        <Textarea
                          label={isAr ? "ملاحظة شخصية (اختياري)" : "Personal note (optional)"}
                          value={wellbeingNote}
                          onChange={(e) => setWellbeingNote(e.currentTarget.value)}
                        />
                        <Switch
                          label={
                            isAr
                              ? "مشاركة هذا التسجيل مع مرشدي الأكاديمي"
                              : "Share this check-in with my advisor"
                          }
                          checked={shareWellbeing}
                          onChange={(e) => setShareWellbeing(e.currentTarget.checked)}
                        />
                        <Button type="submit">{isAr ? "حفظ التسجيل" : "Save check-in"}</Button>
                      </Stack>
                    </form>
                  </Card>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 6 }}>
                  <Card p={20}>
                    <Title order={2} mb={4}>
                      {isAr ? "طلب مساعدة في مقرر (مجهول الهوية)" : "Anonymous Course Help"}
                    </Title>
                    <Text fz={12.5} c="var(--acadion-text-secondary)" mb="md">
                      {isAr
                        ? "أخبر أساتذتك عن أي موضوع صعب في المقرر دون الكشف عن هويتك."
                        : "Flag a confusing lecture or topic for professors without revealing your identity."}
                    </Text>
                    <form onSubmit={handleAnonymousHelp}>
                      <Stack gap="sm">
                        <TextInput
                          label={isAr ? "الموضوع" : "Topic"}
                          placeholder="Midterm review — recursion / calculus"
                          value={helpTopic}
                          onChange={(e) => setHelpTopic(e.currentTarget.value)}
                          required
                        />
                        <Textarea
                          label={isAr ? "التفاصيل" : "What would help?"}
                          value={helpDetails}
                          onChange={(e) => setHelpDetails(e.currentTarget.value)}
                          required
                        />
                        <Button type="submit" variant="light" color="teal" leftSection={<IconHelpCircle size={15} />}>
                          <Group gap={6}>
                            <IconSend size={13} />
                            <span>{isAr ? "إرسال بشكل مجهول" : "Submit anonymously"}</span>
                          </Group>
                        </Button>
                      </Stack>
                    </form>
                  </Card>
                </Grid.Col>
              </Grid>
            </Tabs.Panel>

            <Tabs.Panel value="tools">
              <Grid gutter="md">
                <Grid.Col span={{ base: 12, lg: 7 }}>
                  <Card p={20}>
                    <Group justify="space-between" mb="md">
                      <Title order={2}>{isAr ? "حاسبة المعدل" : "GPA / Grade Calculator (/20)"}</Title>
                      <Badge size="lg" color="teal" className="tabular-nums">
                        {calcGpa.toFixed(2)} / 20
                      </Badge>
                    </Group>
                    <Stack gap="xs">
                      {gpaCourses.map((c, idx) => (
                        <SimpleGrid key={idx} cols={3} spacing="xs">
                          <TextInput
                            value={c.name}
                            onChange={(e) => {
                              const next = [...gpaCourses];
                              next[idx] = { ...c, name: e.currentTarget.value };
                              setGpaCourses(next);
                            }}
                          />
                          <NumberInput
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
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 5 }}>
                  <Card p={20}>
                    <Title order={2} mb="sm">
                      {isAr ? "إنجازاتي الشخصية" : "Personal Milestones"}
                    </Title>
                    <Stack gap="xs">
                      {data.achievements.length === 0 ? (
                        <Text fz={13} c="var(--acadion-text-secondary)">
                          Complete your first weekly task or book a check-in to unlock personal milestones.
                        </Text>
                      ) : (
                        data.achievements.map((a) => (
                          <Group key={a.id} gap="xs">
                            <IconAward size={18} color="var(--acadion-primary)" />
                            <Text fz={13.5} fw={600}>
                              {a.title}
                            </Text>
                          </Group>
                        ))
                      )}
                    </Stack>
                  </Card>
                </Grid.Col>
              </Grid>
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </AppShell>
  );
}
