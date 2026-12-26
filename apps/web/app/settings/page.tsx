"use client";

import * as React from "react";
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
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCalendar,
  IconCheck,
  IconHelpCircle,
  IconShieldLock,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/acadion/page-header";
import { useAuth, useI18n } from "@/components/providers";

interface ProfessorSettings {
  name: string;
  email: string;
  avatar_url: string | null;
  office_hours: string | null;
  email_signature: string | null;
  message_templates: Array<{ title: string; body: string }>;
  notification_prefs: {
    risk_rise?: boolean;
    meeting_booked?: boolean;
    weekly_summary?: boolean;
  };
  totp_enabled: boolean;
}

interface WeeklySummary {
  professor: string;
  open_cases: number;
  overdue_cases: number;
  upcoming_meetings: number;
  summary_text: string;
}

interface CourseHelpItem {
  id: string;
  course_code: number;
  topic: string;
  details: string;
  status: string;
  created_at: string;
}

interface MeetingItem {
  id: string;
  student_id: string;
  scheduled_for: string;
  duration_minutes: number;
  topic: string;
  status: string;
}

export default function ProfessorSettingsPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const isStaff = user?.role === "admin" || user?.role === "advisor";

  const settingsQuery = useQuery<ProfessorSettings>({
    queryKey: ["professor-settings"],
    queryFn: () => apiRequest<ProfessorSettings>("/api/v1/portal/professor/settings"),
    enabled: Boolean(isStaff),
  });

  const summaryQuery = useQuery<WeeklySummary>({
    queryKey: ["professor-weekly-summary"],
    queryFn: () => apiRequest<WeeklySummary>("/api/v1/portal/weekly-summary"),
    enabled: Boolean(isStaff),
  });

  const helpQuery = useQuery<CourseHelpItem[]>({
    queryKey: ["anonymous-course-help"],
    queryFn: () => apiRequest<CourseHelpItem[]>("/api/v1/portal/course-help"),
    enabled: Boolean(isStaff),
  });

  const meetingsQuery = useQuery<MeetingItem[]>({
    queryKey: ["professor-meetings"],
    queryFn: () => apiRequest<MeetingItem[]>("/api/v1/portal/meetings"),
    enabled: Boolean(isStaff),
  });

  const [name, setName] = React.useState("");
  const [avatarUrl, setAvatarUrl] = React.useState("");
  const [officeHours, setOfficeHours] = React.useState("");
  const [signature, setSignature] = React.useState("");
  const [notifRisk, setNotifRisk] = React.useState(true);
  const [notifMeeting, setNotifMeeting] = React.useState(true);
  const [notifWeekly, setNotifWeekly] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  // Staff 2FA setup
  const [totpSecret, setTotpSecret] = React.useState<string | null>(null);
  const [totpCode, setTotpCode] = React.useState("");

  React.useEffect(() => {
    if (!settingsQuery.data) return;
    setName(settingsQuery.data.name);
    setAvatarUrl(settingsQuery.data.avatar_url ?? "");
    setOfficeHours(settingsQuery.data.office_hours ?? "");
    setSignature(settingsQuery.data.email_signature ?? "");
    setNotifRisk(settingsQuery.data.notification_prefs?.risk_rise ?? true);
    setNotifMeeting(settingsQuery.data.notification_prefs?.meeting_booked ?? true);
    setNotifWeekly(settingsQuery.data.notification_prefs?.weekly_summary ?? true);
  }, [settingsQuery.data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/v1/portal/professor/settings", {
        method: "PATCH",
        body: {
          name: name.trim(),
          avatar_url: avatarUrl.trim(),
          office_hours: officeHours.trim(),
          email_signature: signature.trim(),
          notification_prefs: {
            risk_rise: notifRisk,
            meeting_booked: notifMeeting,
            weekly_summary: notifWeekly,
          },
        },
      });
      notifications.show({
        title: isAr ? "تم حفظ الإعدادات" : "Settings saved",
        message: isAr ? "تم تحديث ملف الأستاذ وتفضيلات الإشعارات." : "Profile and preferences updated.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["professor-settings"] });
    } catch (err) {
      notifications.show({
        title: "Save failed",
        message: err instanceof ApiError ? err.message : "Failed to save settings.",
        color: "red",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSetup2fa = async () => {
    try {
      const res = await apiRequest<{ secret: string; provisioning_uri: string }>(
        "/api/v1/auth/2fa/setup",
        { method: "POST" }
      );
      setTotpSecret(res.secret);
    } catch (err) {
      notifications.show({
        title: "2FA setup failed",
        message: err instanceof ApiError ? err.message : "Could not start 2FA setup.",
        color: "red",
      });
    }
  };

  const handleVerify2fa = async () => {
    try {
      await apiRequest("/api/v1/auth/2fa/verify", {
        method: "POST",
        body: { code: totpCode.trim() },
      });
      setTotpSecret(null);
      setTotpCode("");
      notifications.show({
        title: "2FA enabled",
        message: "Two-factor authentication is now active on your staff account.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["professor-settings"] });
    } catch (err) {
      notifications.show({
        title: "Invalid code",
        message: err instanceof ApiError ? err.message : "Verification failed.",
        color: "red",
      });
    }
  };

  const handleConfirmMeeting = async (id: string, status: "confirmed" | "completed" | "cancelled") => {
    await apiRequest(`/api/v1/portal/meetings/${id}`, { method: "PATCH", body: { status } });
    queryClient.invalidateQueries({ queryKey: ["professor-meetings"] });
  };

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "إعدادات الأستاذ (المرشد)" : "Professor (Advisor) Settings"}
        description={
          isAr
            ? "إدارة ساعات المكتب، التوقيع البريدي، الإشعارات، التحقق الثنائي، وجدول الاجتماعات."
            : "Manage office hours, email signature, notifications, staff 2FA, meetings, and weekly summary."
        }
      />

      {!isStaff ? (
        <Alert color="orange" variant="light" title="Professor or Admin access required">
          This workspace is reserved for faculty advisors and administrators.
        </Alert>
      ) : (
        <Stack gap="md">
          {summaryQuery.data && (
            <Card p={20} className="hd-hero-slab">
              <Group justify="space-between" wrap="wrap" gap="md">
                <Box>
                  <Text fz={12} fw={700} c="#C5E0E1">
                    {isAr ? "الملخص الأسبوعي للمرشد" : "Weekly Advising Summary"}
                  </Text>
                  <Text fz={15} fw={600} c="#FFFFFF" mt={4}>
                    {summaryQuery.data.summary_text}
                  </Text>
                </Box>
                <Group gap="sm">
                  <Badge color="teal" size="lg">
                    {summaryQuery.data.open_cases} Open Cases
                  </Badge>
                  <Badge color="red" size="lg">
                    {summaryQuery.data.overdue_cases} Overdue
                  </Badge>
                  <Badge color="blue" size="lg">
                    {summaryQuery.data.upcoming_meetings} Meetings
                  </Badge>
                </Group>
              </Group>
            </Card>
          )}

          <Grid gutter="md">
            <Grid.Col span={{ base: 12, lg: 7 }}>
              <Card p={20}>
                <Title order={2} mb="md">
                  {isAr ? "الملف الشخصي وساعات المكتب" : "Profile, Office Hours & Signature"}
                </Title>
                <form onSubmit={handleSave}>
                  <Stack gap="sm">
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                      <TextInput
                        label={isAr ? "الاسم الكامل" : "Full name"}
                        value={name}
                        onChange={(e) => setName(e.currentTarget.value)}
                        required
                      />
                      <TextInput
                        label={isAr ? "رابط الصورة الشخصية" : "Photo URL"}
                        placeholder="https://..."
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.currentTarget.value)}
                      />
                    </SimpleGrid>
                    <TextInput
                      label={isAr ? "ساعات المكتب" : "Office hours"}
                      placeholder="Mon & Wed 10:00–13:00, Building B Room 204"
                      value={officeHours}
                      onChange={(e) => setOfficeHours(e.currentTarget.value)}
                    />
                    <Textarea
                      label={isAr ? "توقيع البريد الإلكتروني" : "Email signature"}
                      minRows={3}
                      value={signature}
                      onChange={(e) => setSignature(e.currentTarget.value)}
                    />
                    <Group gap="lg" mt="xs">
                      <Switch
                        label={isAr ? "تنبيه ارتفاع خطورة الطالب" : "Alert on student risk rise"}
                        checked={notifRisk}
                        onChange={(e) => setNotifRisk(e.currentTarget.checked)}
                      />
                      <Switch
                        label={isAr ? "تنبيه حجز اجتماع" : "Meeting booked alerts"}
                        checked={notifMeeting}
                        onChange={(e) => setNotifMeeting(e.currentTarget.checked)}
                      />
                      <Switch
                        label={isAr ? "ملخص أسبوعي" : "Weekly summary digest"}
                        checked={notifWeekly}
                        onChange={(e) => setNotifWeekly(e.currentTarget.checked)}
                      />
                    </Group>
                    <Group justify="flex-end" mt="xs">
                      <Button type="submit" loading={saving} leftSection={<IconCheck size={14} />}>
                        {isAr ? "حفظ التغييرات" : "Save settings"}
                      </Button>
                    </Group>
                  </Stack>
                </form>
              </Card>
            </Grid.Col>

            <Grid.Col span={{ base: 12, lg: 5 }}>
              <Stack gap="md">
                {/* Staff 2FA */}
                <Card p={20}>
                  <Group justify="space-between" mb="xs">
                    <Group gap="xs">
                      <IconShieldLock size={18} color="var(--acadion-primary)" />
                      <Title order={2}>Two-Factor Login (Staff)</Title>
                    </Group>
                    <Badge color={settingsQuery.data?.totp_enabled ? "green" : "gray"}>
                      {settingsQuery.data?.totp_enabled ? "Enabled" : "Not enabled"}
                    </Badge>
                  </Group>
                  <Text fz={12.5} c="var(--acadion-text-secondary)" mb="sm">
                    Protect faculty and admin accounts with a 6-digit authenticator app code.
                  </Text>
                  {!totpSecret ? (
                    <Button size="xs" variant="default" onClick={handleSetup2fa}>
                      {settingsQuery.data?.totp_enabled ? "Rotate 2FA secret" : "Set up 2FA"}
                    </Button>
                  ) : (
                    <Stack gap="xs">
                      <Paper p="xs" withBorder>
                        <Text fz={11} c="var(--acadion-text-secondary)">
                          Authenticator Secret Key:
                        </Text>
                        <Text ff="monospace" fz={13} fw={700}>
                          {totpSecret}
                        </Text>
                      </Paper>
                      <Group gap="xs">
                        <TextInput
                          size="xs"
                          placeholder="6-digit code"
                          value={totpCode}
                          onChange={(e) => setTotpCode(e.currentTarget.value)}
                        />
                        <Button size="xs" onClick={handleVerify2fa}>
                          Verify & Enable
                        </Button>
                      </Group>
                    </Stack>
                  )}
                </Card>

                {/* Upcoming Meetings */}
                <Card p={20}>
                  <Group gap="xs" mb="sm">
                    <IconCalendar size={17} color="var(--acadion-primary)" />
                    <Title order={2}>Scheduled Meetings</Title>
                  </Group>
                  {(meetingsQuery.data ?? []).length === 0 ? (
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      No meetings scheduled yet.
                    </Text>
                  ) : (
                    <Stack gap="xs">
                      {(meetingsQuery.data ?? []).slice(0, 5).map((m) => (
                        <Paper key={m.id} p="xs" withBorder>
                          <Group justify="space-between" mb={4}>
                            <Text fz={13} fw={600}>
                              {m.topic}
                            </Text>
                            <Badge size="xs">{m.status}</Badge>
                          </Group>
                          <Text fz={11.5} c="var(--acadion-text-secondary)" mb={6}>
                            {new Date(m.scheduled_for).toLocaleString()} ({m.duration_minutes}m)
                          </Text>
                          {m.status === "requested" && (
                            <Group gap="xs">
                              <Button size="compact-xs" color="teal" onClick={() => void handleConfirmMeeting(m.id, "confirmed")}>
                                Confirm
                              </Button>
                              <Button size="compact-xs" variant="light" color="red" onClick={() => void handleConfirmMeeting(m.id, "cancelled")}>
                                Decline
                              </Button>
                            </Group>
                          )}
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Card>

                {/* Anonymous Course Help Requests */}
                <Card p={20}>
                  <Group gap="xs" mb="sm">
                    <IconHelpCircle size={17} color="var(--acadion-primary)" />
                    <Title order={2}>Anonymous Course Help</Title>
                  </Group>
                  {(helpQuery.data ?? []).length === 0 ? (
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      No anonymous student course questions submitted yet.
                    </Text>
                  ) : (
                    <Stack gap="xs">
                      {(helpQuery.data ?? []).slice(0, 5).map((h) => (
                        <Paper key={h.id} p="xs" withBorder>
                          <Group justify="space-between">
                            <Text fz={12.5} fw={600}>
                              {h.topic}
                            </Text>
                            <Badge size="xs" variant="light">
                              {getCourseLabel(h.course_code)}
                            </Badge>
                          </Group>
                          <Text fz={12} c="var(--acadion-text-secondary)" mt={2}>
                            {h.details}
                          </Text>
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Card>
              </Stack>
            </Grid.Col>
          </Grid>
        </Stack>
      )}
    </AppShell>
  );
}
