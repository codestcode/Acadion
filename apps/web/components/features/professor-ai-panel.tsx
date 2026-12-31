"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconSend, IconSparkles } from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useI18n } from "@/components/providers";

interface DraftItem {
  id: string;
  generation_type: "advisor_report" | "student_report" | "outreach_message" | "support_plan";
  provider: string;
  model_used: string;
  language: string;
  draft_content: string;
  edited_content: string | null;
  status: "draft" | "approved" | "sent";
  created_at: string;
}

export function ProfessorAiPanel({ studentId }: { studentId: string }) {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();

  const [genType, setGenType] = React.useState<DraftItem["generation_type"]>("outreach_message");
  const [extra, setExtra] = React.useState("");
  const [generating, setGenerating] = React.useState(false);
  const [edits, setEdits] = React.useState<Record<string, string>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const draftsQuery = useQuery<DraftItem[]>({
    queryKey: ["ai-drafts", studentId],
    queryFn: () => apiRequest<DraftItem[]>(`/api/v1/ai/professor/drafts/${studentId}`),
    enabled: Boolean(studentId),
  });

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const created = await apiRequest<DraftItem>("/api/v1/ai/professor/draft", {
        method: "POST",
        body: {
          student_id: studentId,
          generation_type: genType,
          lang: isAr ? "ar" : "en",
          extra_instructions: extra.trim() || undefined,
        },
      });
      notifications.show({
        title: isAr ? "تم إنشاء المسودة" : "Draft created",
        message: `${created.provider} · ${created.model_used}`,
        color: "teal",
      });
      setExtra("");
      queryClient.invalidateQueries({ queryKey: ["ai-drafts", studentId] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إنشاء المسودة" : "Draft failed",
        message: err instanceof ApiError ? err.message : "Request failed",
        color: "red",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = async (d: DraftItem) => {
    setBusyId(d.id);
    try {
      await apiRequest(`/api/v1/ai/professor/drafts/${d.id}`, {
        method: "PATCH",
        body: {
          edited_content: edits[d.id] ?? d.edited_content ?? d.draft_content,
          approve: true,
        },
      });
      notifications.show({
        title: isAr ? "تم اعتماد المسودة" : "Draft approved",
        message: isAr ? "يمكنك الآن إرسالها." : "Ready to send.",
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["ai-drafts", studentId] });
    } catch (err) {
      notifications.show({
        title: isAr ? "خطأ" : "Error",
        message: err instanceof ApiError ? err.message : "Failed to approve",
        color: "red",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSend = async (d: DraftItem) => {
    setBusyId(d.id);
    try {
      const res = await apiRequest<{ destination: string }>(`/api/v1/ai/professor/drafts/${d.id}/send`, {
        method: "POST",
      });
      notifications.show({
        title: isAr ? "تم الإرسال" : "Sent",
        message:
          res.destination === "case_note"
            ? isAr ? "تم حفظ التقرير كملاحظة داخل الحالة." : "Saved as internal case note."
            : isAr ? "تم إرسال الرسالة إلى محادثة الطالب." : "Sent to student thread.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["ai-drafts", studentId] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الإرسال" : "Send failed",
        message: err instanceof ApiError ? err.message : "Approve the draft first.",
        color: "red",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack gap="md">
      <Alert color="teal" variant="light" icon={<IconSparkles size={16} />}>
        {isAr
          ? "المساعد الذكي يكتب مسودات فقط باستخدام بيانات مجهولة الهوية (بدون اسم أو بريد أو رقم جامعي)، ولا يغيّر درجة الخطورة أبداً. يجب مراجعة المسودة واعتمادها قبل الإرسال."
          : "AI drafts use anonymized academic metrics only (no name, email, or student ID) and never change ML risk scores. Review and approve every draft before sending."}
      </Alert>

      <Card padding="md" radius="md" withBorder>
        <Group align="flex-end" wrap="wrap">
          <Select
            label={isAr ? "نوع المسودة" : "Draft Type"}
            data={[
              { value: "outreach_message", label: isAr ? "رسالة تواصل مع الطالب" : "Outreach Message" },
              { value: "student_report", label: isAr ? "تقرير داعم للطالب" : "Supportive Student Report" },
              { value: "support_plan", label: isAr ? "خطة دعم 3 أسابيع" : "3-Week Support Plan" },
              { value: "advisor_report", label: isAr ? "تقرير داخلي للمرشد" : "Advisor Briefing Note" },
            ]}
            value={genType}
            onChange={(v) => v && setGenType(v as DraftItem["generation_type"])}
            style={{ minWidth: 220 }}
          />
          <Textarea
            label={isAr ? "توجيهات إضافية (اختياري)" : "Extra instructions (optional)"}
            value={extra}
            onChange={(e) => setExtra(e.currentTarget.value)}
            minRows={1}
            autosize
            style={{ flex: 1, minWidth: 220 }}
          />
          <Button leftSection={<IconSparkles size={16} />} loading={generating} onClick={handleGenerate}>
            {isAr ? "توليد مسودة" : "Generate Draft"}
          </Button>
        </Group>
      </Card>

      {(draftsQuery.data ?? []).length === 0 ? (
        <Text size="sm" c="dimmed">
          {isAr ? "لا توجد مسودات بعد." : "No AI drafts generated yet."}
        </Text>
      ) : (
        (draftsQuery.data ?? []).map((d) => {
          const val = edits[d.id] ?? d.edited_content ?? d.draft_content;
          return (
            <Paper key={d.id} p="md" radius="md" withBorder>
              <Group justify="space-between" mb="xs" wrap="wrap">
                <Group gap="xs">
                  <Badge variant="outline">{d.generation_type}</Badge>
                  <Badge size="xs" color="gray">
                    {d.provider}
                  </Badge>
                  <Badge
                    size="xs"
                    color={d.status === "sent" ? "green" : d.status === "approved" ? "teal" : "yellow"}
                  >
                    {d.status}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed">
                  {new Date(d.created_at).toLocaleString()}
                </Text>
              </Group>
              <Textarea
                minRows={3}
                autosize
                value={val}
                onChange={(e) => setEdits((prev) => ({ ...prev, [d.id]: e.currentTarget.value }))}
                mb="sm"
              />
              <Group justify="flex-end">
                <Button
                  size="xs"
                  variant="light"
                  color="teal"
                  leftSection={<IconCheck size={14} />}
                  loading={busyId === d.id}
                  onClick={() => handleApprove(d)}
                >
                  {isAr ? "حفظ واعتماد" : "Save & Approve"}
                </Button>
                <Button
                  size="xs"
                  leftSection={<IconSend size={14} />}
                  disabled={d.status === "draft"}
                  loading={busyId === d.id}
                  onClick={() => handleSend(d)}
                >
                  {isAr ? "إرسال" : "Send"}
                </Button>
              </Group>
            </Paper>
          );
        })
      )}
    </Stack>
  );
}
