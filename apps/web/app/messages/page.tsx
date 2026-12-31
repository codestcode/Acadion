"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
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
  Paper,
  ScrollArea,
  Select,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconDownload,
  IconMessagePlus,
  IconPaperclip,
  IconSearch,
  IconSend,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";

interface ThreadSummary {
  id: string;
  thread_type: "professor_student" | "admin_professor" | "admin_student";
  student_id: string | null;
  student_external_id: string | null;
  subject: string | null;
  other_user: { id: string; name: string; email: string; role: string };
  last_message: { body: string; sender_id: string | null; created_at: string } | null;
  unread_count: number;
  last_message_at: string;
}

interface ThreadMessage {
  id: string;
  sender_id: string | null;
  is_mine: boolean;
  body: string;
  is_read: boolean;
  attachments: Array<{
    id: string;
    original_filename: string;
    content_type: string;
    size_bytes: number;
  }>;
  created_at: string;
}

interface ContactItem {
  user_id: string;
  name: string;
  email: string;
  role: string;
  thread_type: string;
  student_id: string | null;
  label: string;
}

export default function MessagesPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [selectedThreadId, setSelectedThreadId] = React.useState<string | null>(null);
  const [replyBody, setReplyBody] = React.useState("");
  const [attachment, setAttachment] = React.useState<File | null>(null);
  const [sendEmail, setSendEmail] = React.useState(false);
  const [sending, setSending] = React.useState(false);

  const [newOpen, setNewOpen] = React.useState(false);
  const [newRecipientId, setNewRecipientId] = React.useState<string | null>(null);
  const [newSubject, setNewSubject] = React.useState("");
  const [creatingThread, setCreatingThread] = React.useState(false);

  const threadsQuery = useQuery<ThreadSummary[]>({
    queryKey: ["messaging-threads", search],
    queryFn: () => {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      return apiRequest<ThreadSummary[]>(`/api/v1/messaging/threads${qs}`);
    },
    enabled: Boolean(user),
    refetchInterval: 20_000,
  });

  const contactsQuery = useQuery<ContactItem[]>({
    queryKey: ["messaging-contacts"],
    queryFn: () => apiRequest<ContactItem[]>("/api/v1/messaging/contacts"),
    enabled: Boolean(user && newOpen),
  });

  const messagesQuery = useQuery<ThreadMessage[]>({
    queryKey: ["messaging-thread-messages", selectedThreadId],
    queryFn: () => apiRequest<ThreadMessage[]>(`/api/v1/messaging/threads/${selectedThreadId}/messages`),
    enabled: Boolean(selectedThreadId),
  });

  React.useEffect(() => {
    if (messagesQuery.data) {
      queryClient.invalidateQueries({ queryKey: ["messaging-unread-count"] });
      queryClient.invalidateQueries({ queryKey: ["messaging-threads"] });
    }
  }, [messagesQuery.data, queryClient]);

  const activeThread = (threadsQuery.data ?? []).find((t) => t.id === selectedThreadId) ?? null;

  const handleStartThread = async () => {
    if (!newRecipientId) return;
    setCreatingThread(true);
    try {
      const res = await apiRequest<{ id: string }>("/api/v1/messaging/threads", {
        method: "POST",
        body: { recipient_id: newRecipientId, subject: newSubject.trim() || undefined },
      });
      setSelectedThreadId(res.id);
      setNewOpen(false);
      setNewRecipientId(null);
      setNewSubject("");
      queryClient.invalidateQueries({ queryKey: ["messaging-threads"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر بدء المحادثة" : "Could not start thread",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setCreatingThread(false);
    }
  };

  const handleSendMessage = async () => {
    if (!selectedThreadId || !replyBody.trim()) return;
    setSending(true);
    try {
      const form = new FormData();
      form.append("body", replyBody.trim());
      form.append("send_email", String(sendEmail));
      if (attachment) form.append("file", attachment);

      await apiRequest(`/api/v1/messaging/threads/${selectedThreadId}/messages`, {
        method: "POST",
        body: form,
      });
      setReplyBody("");
      setAttachment(null);
      setSendEmail(false);
      queryClient.invalidateQueries({ queryKey: ["messaging-thread-messages", selectedThreadId] });
      queryClient.invalidateQueries({ queryKey: ["messaging-threads"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل إرسال الرسالة" : "Message failed",
        message: err instanceof ApiError ? err.message : "Could not send message.",
        color: "red",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <AppShell>
      <Stack gap="md">
        <Group justify="space-between" wrap="wrap">
          <Box>
            <Title order={2}>{isAr ? "الرسائل" : "Messages"}</Title>
            <Text size="sm" c="dimmed">
              {isAr
                ? "تواصل آمن ومباشر بين الأستاذ وطلابه المعيّنين، وبين الإدارة والأساتذة."
                : "Secure direct threads between Professors and assigned Students, and Admins and Professors."}
            </Text>
          </Box>
          <Button leftSection={<IconMessagePlus size={16} />} onClick={() => setNewOpen(true)}>
            {isAr ? "محادثة جديدة" : "New Thread"}
          </Button>
        </Group>

        <Grid gutter="md">
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Card padding="md" radius="lg" withBorder>
              <TextInput
                placeholder={isAr ? "ابحث في المحادثات..." : "Search threads..."}
                leftSection={<IconSearch size={16} />}
                value={search}
                onChange={(e) => setSearch(e.currentTarget.value)}
                mb="sm"
              />
              <ScrollArea h={460}>
                <Stack gap="xs">
                  {threadsQuery.isLoading ? (
                    <>
                      <Skeleton h={64} radius="md" />
                      <Skeleton h={64} radius="md" />
                    </>
                  ) : (threadsQuery.data ?? []).length === 0 ? (
                    <Text size="sm" c="dimmed" ta="center" py="xl">
                      {isAr ? "لا توجد محادثات بعد." : "No conversations yet."}
                    </Text>
                  ) : (
                    (threadsQuery.data ?? []).map((th) => (
                      <Paper
                        key={th.id}
                        p="sm"
                        radius="md"
                        withBorder
                        style={{
                          cursor: "pointer",
                          borderColor:
                            selectedThreadId === th.id ? "var(--mantine-color-teal-6)" : undefined,
                        }}
                        onClick={() => setSelectedThreadId(th.id)}
                      >
                        <Group justify="space-between" wrap="nowrap">
                          <Text size="sm" fw={600} truncate>
                            {th.other_user.name}
                          </Text>
                          {th.unread_count > 0 && (
                            <Badge color="teal" size="xs" circle>
                              {th.unread_count}
                            </Badge>
                          )}
                        </Group>
                        {th.student_external_id && (
                          <Text size="xs" c="teal">
                            {th.student_external_id}
                          </Text>
                        )}
                        <Text size="xs" c="dimmed" lineClamp={1} mt={2}>
                          {th.last_message?.body || th.subject || (isAr ? "بدء محادثة" : "No messages yet")}
                        </Text>
                      </Paper>
                    ))
                  )}
                </Stack>
              </ScrollArea>
            </Card>
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 8 }}>
            <Card padding="md" radius="lg" withBorder h="100%">
              {!activeThread ? (
                <Stack align="center" justify="center" h={480}>
                  <Text c="dimmed" size="sm">
                    {isAr ? "اختر محادثة أو ابدأ محادثة جديدة." : "Select a thread or start a new conversation."}
                  </Text>
                </Stack>
              ) : (
                <Stack gap="sm" h={500}>
                  <Group justify="space-between">
                    <Box>
                      <Text fw={700}>{activeThread.other_user.name}</Text>
                      <Text size="xs" c="dimmed">
                        {activeThread.other_user.email}
                        {activeThread.student_external_id ? ` · ${activeThread.student_external_id}` : ""}
                      </Text>
                    </Box>
                    <Badge variant="light" color="teal">
                      {activeThread.thread_type === "admin_professor"
                        ? isAr ? "الإدارة ↔ الأستاذ" : "Admin ↔ Professor"
                        : activeThread.thread_type === "admin_student"
                          ? isAr ? "الإدارة ↔ الطالب" : "Admin ↔ Student"
                          : isAr ? "الأستاذ ↔ الطالب" : "Professor ↔ Student"}
                    </Badge>
                  </Group>
                  <Divider />

                  <ScrollArea style={{ flex: 1 }}>
                    <Stack gap="xs" pr="xs">
                      {(messagesQuery.data ?? []).map((m) => (
                        <Group
                          key={m.id}
                          justify={m.is_mine ? "flex-end" : "flex-start"}
                        >
                          <Paper
                            p="sm"
                            radius="md"
                            withBorder
                            maw="78%"
                            style={{
                              background: m.is_mine
                                ? "color-mix(in srgb, var(--mantine-color-teal-6) 16%, transparent)"
                                : undefined,
                            }}
                          >
                            <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                              {m.body}
                            </Text>
                            {m.attachments.length > 0 && (
                              <Stack gap={4} mt="xs">
                                {m.attachments.map((att) => (
                                  <Button
                                    key={att.id}
                                    size="compact-xs"
                                    variant="light"
                                    leftSection={<IconDownload size={12} />}
                                    onClick={() =>
                                      apiDownloadFile(
                                        `/api/v1/messaging/attachments/${att.id}/download`,
                                        att.original_filename
                                      )
                                    }
                                  >
                                    {att.original_filename}
                                  </Button>
                                ))}
                              </Stack>
                            )}
                            <Text size="xs" c="dimmed" mt={4}>
                              {new Date(m.created_at).toLocaleString()}
                              {m.is_mine ? (m.is_read ? (isAr ? " · مقروءة" : " · Read") : "") : ""}
                            </Text>
                          </Paper>
                        </Group>
                      ))}
                    </Stack>
                  </ScrollArea>

                  <Divider />
                  <Stack gap="xs">
                    <Textarea
                      placeholder={isAr ? "اكتب رسالتك هنا..." : "Write a message..."}
                      minRows={2}
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.currentTarget.value)}
                    />
                    <Group justify="space-between" wrap="wrap">
                      <Group gap="sm">
                        <FileInput
                          size="xs"
                          placeholder={isAr ? "إرفاق ملف" : "Attach file"}
                          leftSection={<IconPaperclip size={14} />}
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx,.csv"
                          value={attachment}
                          onChange={setAttachment}
                          clearable
                          w={190}
                        />
                        <Checkbox
                          size="xs"
                          label={isAr ? "إرسال نسخة بالبريد" : "Also notify by email"}
                          checked={sendEmail}
                          onChange={(e) => setSendEmail(e.currentTarget.checked)}
                        />
                      </Group>
                      <Button
                        rightSection={<IconSend size={14} />}
                        loading={sending}
                        disabled={!replyBody.trim()}
                        onClick={handleSendMessage}
                      >
                        {isAr ? "إرسال" : "Send"}
                      </Button>
                    </Group>
                  </Stack>
                </Stack>
              )}
            </Card>
          </Grid.Col>
        </Grid>

        <Modal
          opened={newOpen}
          onClose={() => setNewOpen(false)}
          title={isAr ? "بدء محادثة جديدة" : "Start New Conversation"}
        >
          <Stack gap="sm">
            <Select
              label={isAr ? "المستلم" : "Recipient"}
              placeholder={isAr ? "اختر جهة اتصال" : "Choose a permitted contact"}
              data={(contactsQuery.data ?? []).map((c) => ({ value: c.user_id, label: c.label }))}
              value={newRecipientId}
              onChange={setNewRecipientId}
              searchable
            />
            <TextInput
              label={isAr ? "الموضوع (اختياري)" : "Subject (optional)"}
              value={newSubject}
              onChange={(e) => setNewSubject(e.currentTarget.value)}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setNewOpen(false)}>
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
              <Button loading={creatingThread} disabled={!newRecipientId} onClick={handleStartThread}>
                {isAr ? "بدء" : "Start"}
              </Button>
            </Group>
          </Stack>
        </Modal>
      </Stack>
    </AppShell>
  );
}
