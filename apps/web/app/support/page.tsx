"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCheck,
  IconHeartHandshake,
  IconHelpCircle,
  IconShieldLock,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel } from "@/lib/labels";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";

interface SharedWellbeingItem {
  id: string;
  student_id: string;
  student_external_id: string;
  student_full_name: string | null;
  mood_score: number;
  stress_level: number;
  note: string | null;
  created_at: string;
}

interface HelpRequestItem {
  id: string;
  student_id: string;
  student_external_id: string;
  student_full_name: string | null;
  category: string;
  message: string;
  status: string;
  created_at: string;
}

interface AnonymousCourseHelpItem {
  id: string;
  course_code: number;
  topic: string;
  details: string;
  status: string;
  created_at: string;
}

export default function StaffSupportPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const isStaff = user?.role === "admin" || user?.role === "advisor";

  const [busyHelpId, setBusyHelpId] = React.useState<string | null>(null);

  const wellbeingQuery = useQuery<SharedWellbeingItem[]>({
    queryKey: ["staff-shared-wellbeing"],
    queryFn: () => apiRequest<SharedWellbeingItem[]>("/api/v1/portal/wellbeing/shared"),
    enabled: Boolean(isStaff),
  });

  const helpQuery = useQuery<HelpRequestItem[]>({
    queryKey: ["staff-help-requests"],
    queryFn: () => apiRequest<HelpRequestItem[]>("/api/v1/portal/help-requests"),
    enabled: Boolean(isStaff),
  });

  const anonCourseHelpQuery = useQuery<AnonymousCourseHelpItem[]>({
    queryKey: ["staff-anon-course-help"],
    queryFn: () => apiRequest<AnonymousCourseHelpItem[]>("/api/v1/portal/course-help"),
    enabled: Boolean(isStaff),
  });

  const handleUpdateHelp = async (id: string, status: "acknowledged" | "resolved") => {
    setBusyHelpId(id);
    try {
      await apiRequest(`/api/v1/portal/help-requests/${id}`, {
        method: "PATCH",
        body: { status },
      });
      notifications.show({
        title: isAr ? "تم التحديث" : "Help request updated",
        message: status,
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["staff-help-requests"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر التحديث" : "Update failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setBusyHelpId(null);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "الرفاهية وطلبات الدعم الطلابي" : "Student Wellbeing & Support Requests"}
        description={
          isAr
            ? "تسجيلات الرفاهية التي اختار الطلاب مشاركتها، طلبات المساعدة المباشرة، وطلبات دعم المقررات مجهولة الهوية."
            : "Opt-in student wellbeing check-ins, direct help requests, and anonymous course help feedback."
        }
      />

      <Grid gutter="md">
        {/* Shared Wellbeing Check-ins */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="lg" radius="lg" withBorder h="100%">
            <Group gap="xs" mb="sm">
              <IconHeartHandshake size={20} color="var(--mantine-color-teal-6)" />
              <Title order={4}>
                {isAr ? "تسجيلات الرفاهية المُشارَكة" : "Shared Wellbeing Check-ins"} (
                {(wellbeingQuery.data ?? []).length})
              </Title>
            </Group>
            <Text size="xs" c="dimmed" mb="md">
              {isAr
                ? "تظهر هنا فقط التسجيلات التي فعّل فيها الطالب خيار مشاركتها مع المرشد."
                : "Only check-ins where the student explicitly opted to share appear here."}
            </Text>
            <Stack gap="xs">
              {(wellbeingQuery.data ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  {isAr ? "لا توجد تسجيلات رفاهية مشارَكة بعد." : "No shared wellbeing check-ins yet."}
                </Text>
              ) : (
                (wellbeingQuery.data ?? []).map((w) => (
                  <Paper key={w.id} p="sm" radius="md" withBorder>
                    <Group justify="space-between" mb={4} wrap="wrap">
                      <Button
                        component={Link}
                        href={`/students/${w.student_id}`}
                        variant="subtle"
                        size="compact-xs"
                      >
                        {w.student_full_name
                          ? `${w.student_full_name} (${w.student_external_id})`
                          : w.student_external_id}
                      </Button>
                      <Group gap={6}>
                        <Badge size="xs" color={w.mood_score <= 2 ? "red" : "teal"}>
                          {isAr ? "المزاج:" : "Mood:"} {w.mood_score}/5
                        </Badge>
                        <Badge size="xs" color={w.stress_level >= 4 ? "orange" : "blue"}>
                          {isAr ? "الضغط:" : "Stress:"} {w.stress_level}/5
                        </Badge>
                      </Group>
                    </Group>
                    {w.note && <Text size="sm">{w.note}</Text>}
                    <Text size="xs" c="dimmed" mt={4}>
                      {new Date(w.created_at).toLocaleString()}
                    </Text>
                  </Paper>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>

        {/* Direct "I Need Help" Requests */}
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <Card padding="lg" radius="lg" withBorder h="100%">
            <Group gap="xs" mb="sm">
              <IconHelpCircle size={20} color="var(--mantine-color-orange-6)" />
              <Title order={4}>
                {isAr ? "طلبات المساعدة المباشرة" : "Direct Student Help Requests"} (
                {(helpQuery.data ?? []).length})
              </Title>
            </Group>
            <Stack gap="xs">
              {(helpQuery.data ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  {isAr ? "لا توجد طلبات مساعدة حالياً." : "No direct help requests yet."}
                </Text>
              ) : (
                (helpQuery.data ?? []).map((h) => (
                  <Paper key={h.id} p="sm" radius="md" withBorder>
                    <Group justify="space-between" mb={4} wrap="wrap">
                      <Group gap={6}>
                        <Button
                          component={Link}
                          href={`/students/${h.student_id}`}
                          variant="subtle"
                          size="compact-xs"
                        >
                          {h.student_full_name
                            ? `${h.student_full_name} (${h.student_external_id})`
                            : h.student_external_id}
                        </Button>
                        <Badge size="xs" variant="outline" color="orange">
                          {h.category}
                        </Badge>
                      </Group>
                      <Badge
                        size="xs"
                        color={h.status === "resolved" ? "green" : h.status === "acknowledged" ? "blue" : "orange"}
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

        {/* Anonymous Course Help Requests */}
        <Grid.Col span={12}>
          <Card padding="lg" radius="lg" withBorder>
            <Group gap="xs" mb="sm">
              <IconShieldLock size={20} />
              <Title order={4}>
                {isAr ? "طلبات دعم المقررات (مجهولة الهوية)" : "Anonymous Course Help Feedback"} (
                {(anonCourseHelpQuery.data ?? []).length})
              </Title>
            </Group>
            <Stack gap="xs">
              {(anonCourseHelpQuery.data ?? []).length === 0 ? (
                <Text size="sm" c="dimmed">
                  {isAr ? "لا توجد طلبات مجهولة الهوية حالياً." : "No anonymous course help requests yet."}
                </Text>
              ) : (
                (anonCourseHelpQuery.data ?? []).map((c) => (
                  <Paper key={c.id} p="sm" radius="md" withBorder>
                    <Group justify="space-between" mb={4}>
                      <Group gap="xs">
                        <Badge size="xs" variant="light" color="teal">
                          {getCourseLabel(c.course_code, locale)}
                        </Badge>
                        <Text size="sm" fw={600}>{c.topic}</Text>
                      </Group>
                      <Text size="xs" c="dimmed">{new Date(c.created_at).toLocaleString()}</Text>
                    </Group>
                    <Text size="sm" c="dimmed">{c.details}</Text>
                  </Paper>
                ))
              )}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </AppShell>
  );
}
