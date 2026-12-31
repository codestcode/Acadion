"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Box,
  Button,
  Card,
  Grid,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCalendarEvent,
  IconCalendarPlus,
  IconCheck,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";

interface MeetingItem {
  id: string;
  student_id: string;
  student_external_id: string;
  student_full_name: string | null;
  advisor_id: string | null;
  advisor_name: string | null;
  scheduled_for: string;
  duration_minutes: number;
  topic: string;
  status: "requested" | "confirmed" | "completed" | "cancelled";
  notes: string | null;
}

interface SlotItem {
  id: string;
  advisor_id: string;
  starts_at: string;
  ends_at: string;
  location: string | null;
  is_booked: boolean;
}

export default function StaffMeetingsPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const isStaff = user?.role === "admin" || user?.role === "advisor";

  const [slotStart, setSlotStart] = React.useState("");
  const [slotEnd, setSlotEnd] = React.useState("");
  const [slotLoc, setSlotLoc] = React.useState("Advising Office / Online");
  const [creatingSlot, setCreatingSlot] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const meetingsQuery = useQuery<MeetingItem[]>({
    queryKey: ["staff-meetings"],
    queryFn: () => apiRequest<MeetingItem[]>("/api/v1/portal/meetings"),
    enabled: Boolean(isStaff),
  });

  const slotsQuery = useQuery<SlotItem[]>({
    queryKey: ["staff-slots"],
    queryFn: () => apiRequest<SlotItem[]>("/api/v1/portal/slots"),
    enabled: Boolean(isStaff),
  });

  const handleUpdateMeeting = async (
    id: string,
    status: "confirmed" | "completed" | "cancelled"
  ) => {
    setBusyId(id);
    try {
      await apiRequest(`/api/v1/portal/meetings/${id}`, {
        method: "PATCH",
        body: { status },
      });
      notifications.show({
        title: isAr ? "تم تحديث الموعد" : "Meeting updated",
        message: status,
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["staff-meetings"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر التحديث" : "Update failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSlot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!slotStart || !slotEnd) return;
    setCreatingSlot(true);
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
        title: isAr ? "تم نشر الموعد المتاح" : "Slot published",
        message: isAr ? "أصبح الموعد ظاهراً لطلابك للحجز." : "Students can now book this slot.",
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["staff-slots"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر النشر" : "Could not publish slot",
        message: err instanceof ApiError ? err.message : "End time must be after start time.",
        color: "red",
      });
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      await apiRequest(`/api/v1/portal/slots/${slotId}`, { method: "DELETE" });
      queryClient.invalidateQueries({ queryKey: ["staff-slots"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر الحذف" : "Delete failed",
        message: err instanceof ApiError ? err.message : "Cannot remove booked slot.",
        color: "red",
      });
    }
  };

  const statusColor = (st: string) =>
    st === "confirmed" ? "teal" : st === "completed" ? "green" : st === "cancelled" ? "gray" : "orange";

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "المواعيد وساعات المكتب" : "Meetings & Office-Hour Slots"}
        description={
          isAr
            ? "متابعة وتأكيد مواعيد الطلاب، ونشر ساعات المكتب المتاحة للحجز."
            : "Review and confirm student appointments and publish open office-hour slots."
        }
      />

      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card padding="lg" radius="lg" withBorder>
            <Group gap="xs" mb="md">
              <IconCalendarEvent size={20} />
              <Title order={4}>
                {isAr ? "مواعيد الطلاب" : "Student Appointments"} ({(meetingsQuery.data ?? []).length})
              </Title>
            </Group>

            <Box style={{ overflowX: "auto" }}>
              <Table striped highlightOnHover withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{isAr ? "الطالب" : "Student"}</Table.Th>
                    {user?.role === "admin" && <Table.Th>{isAr ? "الأستاذ" : "Professor"}</Table.Th>}
                    <Table.Th>{isAr ? "الموضوع" : "Topic"}</Table.Th>
                    <Table.Th>{isAr ? "الموعد" : "Scheduled"}</Table.Th>
                    <Table.Th>{isAr ? "الحالة" : "Status"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "إجراء" : "Action"}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {(meetingsQuery.data ?? []).length === 0 ? (
                    <Table.Tr>
                      <Table.Td colSpan={user?.role === "admin" ? 6 : 5}>
                        <Text size="sm" c="dimmed" ta="center" py="md">
                          {isAr ? "لا توجد مواعيد حالياً." : "No student meetings scheduled yet."}
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ) : (
                    (meetingsQuery.data ?? []).map((m) => (
                      <Table.Tr key={m.id}>
                        <Table.Td>
                          <Button
                            component={Link}
                            href={`/students/${m.student_id}`}
                            variant="subtle"
                            size="compact-xs"
                          >
                            {m.student_full_name
                              ? `${m.student_full_name} (${m.student_external_id})`
                              : m.student_external_id}
                          </Button>
                        </Table.Td>
                        {user?.role === "admin" && (
                          <Table.Td>
                            <Text size="xs">{m.advisor_name || "—"}</Text>
                          </Table.Td>
                        )}
                        <Table.Td>
                          <Text size="sm" fw={500}>{m.topic}</Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="xs" ff="monospace">
                            {new Date(m.scheduled_for).toLocaleString()}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Badge size="xs" color={statusColor(m.status)} variant="light">
                            {m.status}
                          </Badge>
                        </Table.Td>
                        <Table.Td ta="right">
                          <Group gap={4} justify="flex-end" wrap="nowrap">
                            {m.status === "requested" && (
                              <Button
                                size="compact-xs"
                                color="teal"
                                loading={busyId === m.id}
                                leftSection={<IconCheck size={12} />}
                                onClick={() => void handleUpdateMeeting(m.id, "confirmed")}
                              >
                                {isAr ? "تأكيد" : "Confirm"}
                              </Button>
                            )}
                            {m.status === "confirmed" && (
                              <Button
                                size="compact-xs"
                                color="green"
                                variant="light"
                                loading={busyId === m.id}
                                onClick={() => void handleUpdateMeeting(m.id, "completed")}
                              >
                                {isAr ? "تمت" : "Complete"}
                              </Button>
                            )}
                            {m.status !== "cancelled" && m.status !== "completed" && (
                              <Button
                                size="compact-xs"
                                color="red"
                                variant="subtle"
                                loading={busyId === m.id}
                                leftSection={<IconX size={12} />}
                                onClick={() => void handleUpdateMeeting(m.id, "cancelled")}
                              >
                                {isAr ? "إلغاء" : "Cancel"}
                              </Button>
                            )}
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    ))
                  )}
                </Table.Tbody>
              </Table>
            </Box>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card padding="lg" radius="lg" withBorder>
            <Group gap="xs" mb="sm">
              <IconCalendarPlus size={18} />
              <Title order={4}>{isAr ? "ساعات المكتب المتاحة" : "Open Office-Hour Slots"}</Title>
            </Group>
            <form onSubmit={handleCreateSlot}>
              <Stack gap="xs" mb="md">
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
                <TextInput
                  label={isAr ? "المكان / الرابط" : "Location / Link"}
                  value={slotLoc}
                  onChange={(e) => setSlotLoc(e.currentTarget.value)}
                />
                <Button type="submit" loading={creatingSlot} leftSection={<IconCalendarPlus size={14} />}>
                  {isAr ? "نشر موعد متاح" : "Publish Open Slot"}
                </Button>
              </Stack>
            </form>

            <Stack gap="xs">
              {(slotsQuery.data ?? []).map((s) => (
                <Paper key={s.id} p="xs" radius="sm" withBorder>
                  <Group justify="space-between" wrap="nowrap">
                    <Box>
                      <Text size="xs" fw={600}>{new Date(s.starts_at).toLocaleString()}</Text>
                      <Text size="xs" c="dimmed">{s.location || "Office / Online"}</Text>
                    </Box>
                    {s.is_booked ? (
                      <Badge size="xs" color="teal">{isAr ? "محجوز" : "Booked"}</Badge>
                    ) : (
                      <Button
                        size="compact-xs"
                        color="red"
                        variant="subtle"
                        leftSection={<IconTrash size={12} />}
                        onClick={() => void handleDeleteSlot(s.id)}
                      >
                        {isAr ? "حذف" : "Remove"}
                      </Button>
                    )}
                  </Group>
                </Paper>
              ))}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </AppShell>
  );
}
