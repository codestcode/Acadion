"use client";

import * as React from "react";
import Link from "next/link";
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconFileTypePdf, IconMail, IconSend } from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useI18n } from "@/components/providers";

interface EmailPreviewResponse {
  student_id: string;
  recipient_role: "student" | "advisor";
  recipient_email: string;
  recipient_name: string;
  subject: string;
  body: string;
  pdf_filename: string;
  pdf_type: "student" | "advisor";
  delivery_mode: "smtp" | "dry_run";
}

interface EmailSendResponse {
  email_log_id: string;
  status: string;
  recipient_email: string;
  pdf_filename: string;
  error_message: string | null;
}

interface EmailFeedbackModalProps {
  opened: boolean;
  onClose: () => void;
  studentId: string;
  recipientRole: "student" | "advisor";
}

export function EmailFeedbackModal({
  opened,
  onClose,
  studentId,
  recipientRole,
}: EmailFeedbackModalProps) {
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const [loading, setLoading] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [needsAssignee, setNeedsAssignee] = React.useState(false);

  const [recipientEmail, setRecipientEmail] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [body, setBody] = React.useState("");
  const [pdfFilename, setPdfFilename] = React.useState("");
  const [deliveryMode, setDeliveryMode] = React.useState<"smtp" | "dry_run">("dry_run");

  React.useEffect(() => {
    if (!opened) return;
    let active = true;
    setLoading(true);
    setError(null);
    setNeedsAssignee(false);

    apiRequest<EmailPreviewResponse>(`/api/v1/reports/students/${studentId}/email/preview`, {
      method: "POST",
      body: { recipient_role: recipientRole, lang: isAr ? "ar" : "en" },
    })
      .then((res) => {
        if (!active) return;
        setRecipientEmail(res.recipient_email);
        setSubject(res.subject);
        setBody(res.body);
        setPdfFilename(res.pdf_filename);
        setDeliveryMode(res.delivery_mode);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.code === "ASSIGNEE_REQUIRED") {
          setNeedsAssignee(true);
        }
        setError(err instanceof Error ? err.message : "Could not prepare email preview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [opened, studentId, recipientRole, isAr]);

  const handleConfirmSend = async () => {
    setSending(true);
    try {
      const res = await apiRequest<EmailSendResponse>(
        `/api/v1/reports/students/${studentId}/email/send`,
        {
          method: "POST",
          body: {
            recipient_role: recipientRole,
            recipient_email: recipientEmail.trim(),
            subject: subject.trim(),
            body: body.trim(),
            lang: isAr ? "ar" : "en",
          },
        }
      );
      notifications.show({
        title:
          res.status === "sent"
            ? isAr
              ? "تم إرسال البريد بنجاح"
              : "Email sent"
            : isAr
              ? "تم تسجيل الإرسال التجريبي (Dry-Run)"
              : "Test email logged (Dry-Run)",
        message: `${res.recipient_email} · ${res.pdf_filename}`,
        color: res.status === "failed" ? "red" : "green",
      });
      onClose();
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل الإرسال" : "Send failed",
        message: err instanceof ApiError ? err.message : "Could not send email.",
        color: "red",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="lg"
      title={
        <Group gap="xs">
          <IconMail size={18} />
          <Text fw={700}>
            {recipientRole === "student"
              ? isAr
                ? "معاينة البريد قبل الإرسال للطالب"
                : "Preview & Confirm Email to Student"
              : isAr
                ? "معاينة البريد قبل الإرسال للمرشد"
                : "Preview & Confirm Email to Professor (Advisor)"}
          </Text>
        </Group>
      }
    >
      {loading ? (
        <Stack gap="sm">
          <Skeleton height={38} />
          <Skeleton height={38} />
          <Skeleton height={160} />
        </Stack>
      ) : error ? (
        <Stack gap="md">
          <Alert color="orange" variant="light" icon={<IconAlertCircle size={16} />}>
            {error}
          </Alert>
          {needsAssignee && (
            <Group justify="flex-end">
              <Button component={Link} href="/cases" variant="default" size="xs">
                {isAr ? "تعيين مرشد من صفحة الحالات" : "Assign professor in Cases"}
              </Button>
            </Group>
          )}
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group justify="space-between" wrap="wrap" gap="xs">
            <Badge
              size="sm"
              variant="light"
              color={deliveryMode === "smtp" ? "green" : "yellow"}
            >
              {deliveryMode === "smtp"
                ? "SMTP live delivery"
                : "Safe test mode (dry-run — logged, not dispatched)"}
            </Badge>
            <Badge size="sm" variant="light" color="teal" leftSection={<IconFileTypePdf size={13} />}>
              {pdfFilename}
            </Badge>
          </Group>

          <TextInput
            label={isAr ? "البريد المستلم (استخدم بريداً تجريبياً)" : "Recipient email (test address recommended)"}
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.currentTarget.value)}
            required
          />
          <TextInput
            label={isAr ? "الموضوع" : "Subject"}
            value={subject}
            onChange={(e) => setSubject(e.currentTarget.value)}
            required
          />
          <Textarea
            label={isAr ? "نص الرسالة" : "Message"}
            minRows={6}
            autosize
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
            required
          />

          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={onClose}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              leftSection={<IconSend size={14} />}
              loading={sending}
              disabled={!recipientEmail.trim() || !subject.trim() || !body.trim()}
              onClick={handleConfirmSend}
            >
              {isAr ? "تأكيد وإرسال" : "Confirm & Send"}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
