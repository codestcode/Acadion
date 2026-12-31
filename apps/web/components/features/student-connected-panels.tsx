"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  FileInput,
  Group,
  Modal,
  Paper,
  Progress,
  ScrollArea,
  Select,
  SimpleGrid,
  Slider,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconBook,
  IconCalendarEvent,
  IconCheck,
  IconHelpCircle,
  IconMessage,
  IconSend,
  IconSparkles,
  IconTarget,
  IconUpload,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useI18n } from "@/components/providers";

interface PortalExtraProps {
  studentId: string;
  major?: { id: string; code: string; name_en: string; name_ar: string } | null;
  advisor: { id: string | null; name: string; email: string; office_hours: string };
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
  availableSlots?: Array<{ id: string; starts_at: string; ends_at: string; location: string | null }>;
  helpRequests?: Array<{ id: string; category: string; message: string; status: string; created_at: string }>;
  tasks?: Array<{
    id: string;
    title: string;
    submissions?: Array<{ id: string; original_filename: string | null; submitted_at: string }>;
  }>;
  onRefresh: () => void;
}

interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string | null;
  crisis_flagged?: boolean;
  created_at: string;
}

export function StudentConnectedPanels({
  goals = [],
  resources = [],
  announcements = [],
  availableSlots = [],
  helpRequests = [],
  tasks = [],
  onRefresh,
}: PortalExtraProps) {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  // Goals state
  const [goalTitle, setGoalTitle] = React.useState("");
  const [addingGoal, setAddingGoal] = React.useState(false);

  // Task submission state
  const [submitTaskId, setSubmitTaskId] = React.useState<string | null>(null);
  const [submitFile, setSubmitFile] = React.useState<File | null>(null);
  const [submitNote, setSubmitNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Help request modal state
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [helpCategory, setHelpCategory] = React.useState<string>("academic");
  const [helpMessage, setHelpMessage] = React.useState("");
  const [sendingHelp, setSendingHelp] = React.useState(false);

  // Slot booking
  const [bookingId, setBookingId] = React.useState<string | null>(null);

  // AI Study Coach chat
  const [chatInput, setChatInput] = React.useState("");
  const [chatBusy, setChatBusy] = React.useState(false);

  const chatHistoryQuery = useQuery<{ privacy_notice: string; messages: AiChatMessage[] }>({
    queryKey: ["ai-student-chat", locale],
    queryFn: () =>
      apiRequest<{ privacy_notice: string; messages: AiChatMessage[] }>(
        `/api/v1/ai/student/chat/history?lang=${isAr ? "ar" : "en"}`
      ),
  });

  const handleAddGoal = async () => {
    if (!goalTitle.trim()) return;
    setAddingGoal(true);
    try {
      await apiRequest("/api/v1/portal/goals", {
        method: "POST",
        body: { title: goalTitle.trim(), progress: 0 },
      });
      setGoalTitle("");
      onRefresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إضافة الهدف" : "Could not add goal",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setAddingGoal(false);
    }
  };

  const handleGoalProgress = async (goalId: string, progress: number) => {
    try {
      await apiRequest(`/api/v1/portal/goals/${goalId}`, {
        method: "PATCH",
        body: { progress },
      });
      onRefresh();
    } catch {
      /* ignore transient drag errors */
    }
  };

  const handleBookSlot = async (slotId: string) => {
    setBookingId(slotId);
    try {
      await apiRequest(`/api/v1/portal/slots/${slotId}/book`, {
        method: "POST",
        body: { topic: isAr ? "جلسة إرشاد أكاديمي" : "Advising check-in" },
      });
      notifications.show({
        title: isAr ? "تم حجز الموعد" : "Appointment booked",
        message: isAr ? "تم إشعار أستاذك المرشد." : "Your professor has been notified.",
        color: "teal",
      });
      onRefresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الحجز" : "Booking failed",
        message: err instanceof ApiError ? err.message : "Slot may already be booked.",
        color: "red",
      });
    } finally {
      setBookingId(null);
    }
  };

  const handleSubmitTask = async () => {
    if (!submitTaskId) return;
    setSubmitting(true);
    try {
      const form = new FormData();
      if (submitNote.trim()) form.append("note", submitNote.trim());
      if (submitFile) form.append("file", submitFile);
      await apiRequest(`/api/v1/portal/tasks/${submitTaskId}/submit`, {
        method: "POST",
        body: form,
      });
      notifications.show({
        title: isAr ? "تم تسليم المهمة" : "Submission uploaded",
        message: isAr ? "تم إرسال عملك إلى أستاذك." : "Your professor has been notified.",
        color: "teal",
      });
      setSubmitTaskId(null);
      setSubmitFile(null);
      setSubmitNote("");
      onRefresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل التسليم" : "Submission failed",
        message: err instanceof ApiError ? err.message : "Check file type and size (max 5 MB).",
        color: "red",
      });
    } finally {
      setSubmitting(false);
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
        message: isAr ? "تم تنبيه مرشدك الأكاديمي." : "Your assigned professor has been alerted.",
        color: "teal",
      });
      setHelpOpen(false);
      setHelpMessage("");
      onRefresh();
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الإرسال" : "Could not send",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setSendingHelp(false);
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
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <Stack gap="md" mt="md">
      {/* Urgent Help Action Row */}
      <Card padding="md" radius="lg" withBorder>
        <Group justify="space-between" wrap="wrap">
          <Group gap="xs">
            <IconHelpCircle size={20} color="var(--mantine-color-orange-6)" />
            <Box>
              <Text fw={700} size="sm">
                {isAr ? "هل تحتاج إلى مساعدة الآن؟" : "Need support right now?"}
              </Text>
              <Text size="xs" c="dimmed">
                {isAr
                  ? "أرسل طلباً أكاديمياً أو مالياً أو شخصياً وسيصِل تنبيه فوري إلى أستاذك المرشد."
                  : "Send an academic, financial, or personal help request directly to your assigned professor."}
              </Text>
            </Box>
          </Group>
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
              component="a"
              href="/messages"
              leftSection={<IconMessage size={14} />}
            >
              {isAr ? "راسل الأستاذ" : "Message Professor"}
            </Button>
          </Group>
        </Group>
        {helpRequests.length > 0 && (
          <Stack gap={4} mt="sm">
            {helpRequests.slice(0, 3).map((h) => (
              <Group key={h.id} justify="space-between">
                <Text size="xs" c="dimmed">
                  <Badge size="xs" variant="outline" mr={6}>
                    {h.category}
                  </Badge>
                  {h.message}
                </Text>
                <Badge size="xs" color={h.status === "resolved" ? "green" : "orange"}>
                  {h.status}
                </Badge>
              </Group>
            ))}
          </Stack>
        )}
      </Card>

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
        {/* Personal Goals & Progress */}
        <Card padding="lg" radius="lg" withBorder>
          <Group gap="xs" mb="sm">
            <IconTarget size={18} />
            <Title order={4}>{isAr ? "أهدافي وتقدّمي" : "My Goals & Progress"}</Title>
          </Group>
          <Group mb="sm">
            <TextInput
              placeholder={isAr ? "أضف هدفاً دراسياً جديداً..." : "Add a personal study goal..."}
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button size="sm" loading={addingGoal} onClick={handleAddGoal} disabled={!goalTitle.trim()}>
              {isAr ? "إضافة" : "Add"}
            </Button>
          </Group>
          <Stack gap="sm">
            {goals.length === 0 ? (
              <Text size="xs" c="dimmed">
                {isAr ? "لا توجد أهداف مضافة بعد." : "No goals added yet."}
              </Text>
            ) : (
              goals.map((g) => (
                <Paper key={g.id} p="sm" radius="md" withBorder>
                  <Group justify="space-between" mb={6}>
                    <Text size="sm" fw={600}>
                      {g.title}
                    </Text>
                    <Badge size="xs" color={g.status === "completed" ? "green" : "teal"}>
                      {g.progress}%
                    </Badge>
                  </Group>
                  <Progress value={g.progress} color={g.status === "completed" ? "green" : "teal"} mb="xs" />
                  <Slider
                    size="xs"
                    min={0}
                    max={100}
                    step={5}
                    defaultValue={g.progress}
                    onChangeEnd={(v) => handleGoalProgress(g.id, v)}
                  />
                </Paper>
              ))
            )}
          </Stack>
        </Card>

        {/* Available Appointment Slots */}
        <Card padding="lg" radius="lg" withBorder>
          <Group gap="xs" mb="sm">
            <IconCalendarEvent size={18} />
            <Title order={4}>{isAr ? "المواعيد المتاحة مع أستاذك" : "Available Office-Hour Slots"}</Title>
          </Group>
          <Stack gap="xs">
            {availableSlots.length === 0 ? (
              <Text size="xs" c="dimmed">
                {isAr ? "لا توجد أوقات متاحة حالياً." : "No open slots published by your professor yet."}
              </Text>
            ) : (
              availableSlots.map((s) => (
                <Paper key={s.id} p="sm" radius="md" withBorder>
                  <Group justify="space-between" wrap="wrap">
                    <Box>
                      <Text size="sm" fw={600}>
                        {new Date(s.starts_at).toLocaleString()}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {s.location || (isAr ? "المكتب / عبر الإنترنت" : "Office / Online")}
                      </Text>
                    </Box>
                    <Button
                      size="xs"
                      leftSection={<IconCheck size={12} />}
                      loading={bookingId === s.id}
                      onClick={() => handleBookSlot(s.id)}
                    >
                      {isAr ? "حجز" : "Book"}
                    </Button>
                  </Group>
                </Paper>
              ))
            )}
          </Stack>
        </Card>
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
        {/* Announcements */}
        <Card padding="lg" radius="lg" withBorder>
          <Title order={4} mb="sm">
            {isAr ? "إعلانات الأستاذ" : "Professor Announcements"}
          </Title>
          <Stack gap="xs">
            {announcements.length === 0 ? (
              <Text size="xs" c="dimmed">
                {isAr ? "لا توجد إعلانات حالياً." : "No announcements yet."}
              </Text>
            ) : (
              announcements.map((a) => (
                <Paper key={a.id} p="sm" radius="md" withBorder>
                  <Text size="sm" fw={600}>
                    {a.title}
                  </Text>
                  <Text size="xs" mt={4}>
                    {a.body}
                  </Text>
                  <Text size="xs" c="dimmed" mt={4}>
                    {new Date(a.created_at).toLocaleDateString()}
                  </Text>
                </Paper>
              ))
            )}
          </Stack>
        </Card>

        {/* Major & University Resources */}
        <Card padding="lg" radius="lg" withBorder>
          <Group gap="xs" mb="sm">
            <IconBook size={18} />
            <Title order={4}>{isAr ? "المصادر والدعم الجامعي" : "Major & University Resources"}</Title>
          </Group>
          <Stack gap="xs">
            {resources.length === 0 ? (
              <Text size="xs" c="dimmed">
                {isAr ? "لا توجد مصادر مضافة بعد." : "No resources published yet."}
              </Text>
            ) : (
              resources.map((r) => (
                <Paper key={r.id} p="sm" radius="md" withBorder>
                  <Group justify="space-between">
                    <Text size="sm" fw={600}>
                      {isAr ? r.title_ar : r.title_en}
                    </Text>
                    <Badge size="xs" variant="light">
                      {r.resource_type}
                    </Badge>
                  </Group>
                  {(isAr ? r.description_ar : r.description_en) && (
                    <Text size="xs" c="dimmed" mt={2}>
                      {isAr ? r.description_ar : r.description_en}
                    </Text>
                  )}
                  {r.url && (
                    <Anchor href={r.url} target="_blank" size="xs" mt={4} display="inline-block">
                      {isAr ? "فتح الرابط" : "Open resource"}
                    </Anchor>
                  )}
                </Paper>
              ))
            )}
          </Stack>
        </Card>
      </SimpleGrid>

      {/* Task File Submissions Quick Trigger */}
      {tasks.length > 0 && (
        <Card padding="lg" radius="lg" withBorder>
          <Group gap="xs" mb="sm">
            <IconUpload size={18} />
            <Title order={4}>{isAr ? "تسليم ملفات المهام" : "Submit Task Work"}</Title>
          </Group>
          <Stack gap="xs">
            {tasks.map((t) => (
              <Group key={t.id} justify="space-between" wrap="wrap">
                <Text size="sm">
                  {t.title}{" "}
                  {(t.submissions ?? []).length > 0 && (
                    <Badge size="xs" color="teal" ml={6}>
                      {(t.submissions ?? []).length} {isAr ? "مرفوع" : "submitted"}
                    </Badge>
                  )}
                </Text>
                <Button size="xs" variant="light" leftSection={<IconUpload size={12} />} onClick={() => setSubmitTaskId(t.id)}>
                  {isAr ? "رفع ملف" : "Submit File"}
                </Button>
              </Group>
            ))}
          </Stack>
        </Card>
      )}

      {/* AI Study Coach */}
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
            <Button key={chip} size="compact-xs" variant="default" onClick={() => handleSendChat(chip)} disabled={chatBusy}>
              {chip}
            </Button>
          ))}
        </Group>
        <ScrollArea h={220} mb="sm">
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
                <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                  {m.content}
                </Text>
              </Paper>
            ))}
          </Stack>
        </ScrollArea>
        <Divider mb="sm" />
        <Group align="flex-end">
          <Textarea
            placeholder={isAr ? "اسأل المساعد الدراسي عن خطة مذاكرة أو أسلوب دراسة..." : "Ask for a study plan, task breakdown, or study technique..."}
            value={chatInput}
            onChange={(e) => setChatInput(e.currentTarget.value)}
            minRows={1}
            autosize
            style={{ flex: 1 }}
          />
          <Button
            rightSection={<IconSend size={14} />}
            loading={chatBusy}
            disabled={!chatInput.trim()}
            onClick={() => handleSendChat()}
          >
            {isAr ? "إرسال" : "Ask"}
          </Button>
        </Group>
      </Card>

      {/* Help Request Modal */}
      <Modal
        opened={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={isAr ? "طلب مساعدة من مرشدك" : "Request Support from Your Professor"}
      >
        <Stack gap="sm">
          <Select
            label={isAr ? "نوع الدعم المطلوب" : "Support Category"}
            data={[
              { value: "academic", label: isAr ? "أكاديمي" : "Academic" },
              { value: "financial", label: isAr ? "مالي" : "Financial" },
              { value: "personal", label: isAr ? "شخصي" : "Personal" },
            ]}
            value={helpCategory}
            onChange={(v) => v && setHelpCategory(v)}
          />
          <Textarea
            label={isAr ? "كيف يمكننا مساعدتك؟" : "How can we help?"}
            minRows={3}
            value={helpMessage}
            onChange={(e) => setHelpMessage(e.currentTarget.value)}
            required
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setHelpOpen(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button color="orange" loading={sendingHelp} disabled={!helpMessage.trim()} onClick={handleSendHelp}>
              {isAr ? "إرسال الطلب" : "Send Request"}
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* Task Submission Modal */}
      <Modal
        opened={Boolean(submitTaskId)}
        onClose={() => setSubmitTaskId(null)}
        title={isAr ? "تسليم ملف للمهمة" : "Submit Task Attachment"}
      >
        <Stack gap="sm">
          <Textarea
            label={isAr ? "ملاحظة (اختياري)" : "Note (optional)"}
            value={submitNote}
            onChange={(e) => setSubmitNote(e.currentTarget.value)}
          />
          <FileInput
            label={isAr ? "الملف (PDF/DOCX/صورة/ZIP — حد أقصى 5MB)" : "File (max 5 MB)"}
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.txt,.zip"
            value={submitFile}
            onChange={setSubmitFile}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setSubmitTaskId(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button loading={submitting} disabled={!submitFile && !submitNote.trim()} onClick={handleSubmitTask}>
              {isAr ? "تسليم" : "Submit"}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
