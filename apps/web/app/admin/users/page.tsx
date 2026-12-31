"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Box,
  Button,
  Card,
  Group,
  Paper,
  PasswordInput,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconClock, IconShield, IconUserPlus, IconX } from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import type { User, UserRole } from "@/types/api";

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: "advisor", label: "Professor (Advisor)" },
  { value: "viewer", label: "Student" },
  { value: "admin", label: "Admin" },
];

export default function AdminUsersPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "admin";

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<UserRole>("advisor");
  const [creating, setCreating] = React.useState(false);
  const [pendingRoles, setPendingRoles] = React.useState<Record<string, UserRole>>({});
  const [reviewingId, setReviewingId] = React.useState<string | null>(null);

  const usersQuery = useQuery<User[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<User[]>("/api/v1/users"),
    enabled: Boolean(isAdmin),
  });

  const handleCreateUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest<User>("/api/v1/users", {
        method: "POST",
        body: { name: name.trim(), email: email.trim(), password, role },
      });
      notifications.show({
        title: isAr ? "تم إنشاء الحساب" : "User created",
        message: email.trim(),
        color: "green",
      });
      setName("");
      setEmail("");
      setPassword("");
      setRole("advisor");
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إنشاء الحساب" : "Could not create user",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    targetId: string,
    patch: { role?: UserRole; is_active?: boolean }
  ) => {
    try {
      await apiRequest<User>(`/api/v1/users/${targetId}`, { method: "PATCH", body: patch });
      notifications.show({
        title: isAr ? "تم التحديث" : "User updated",
        message: isAr ? "تم حفظ التغييرات." : "Saved changes.",
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل التحديث" : "Update failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    }
  };

  const handleApproveUser = async (target: User) => {
    setReviewingId(target.id);
    const assignedRole = pendingRoles[target.id] ?? "advisor";
    try {
      await apiRequest<User>(`/api/v1/users/${target.id}/approve`, {
        method: "POST",
        body: { role: assignedRole },
      });
      notifications.show({
        title: isAr ? "تمت الموافقة" : "Account approved",
        message: `${target.email} (${assignedRole})`,
        color: "teal",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشلت الموافقة" : "Approval failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleRejectUser = async (target: User) => {
    setReviewingId(target.id);
    try {
      await apiRequest<User>(`/api/v1/users/${target.id}/reject`, { method: "POST" });
      notifications.show({
        title: isAr ? "تم الرفض" : "Request rejected",
        message: target.email,
        color: "orange",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: isAr ? "فشل الرفض" : "Rejection failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setReviewingId(null);
    }
  };

  const pendingUsers = React.useMemo(
    () => (usersQuery.data ?? []).filter((u) => u.status === "pending"),
    [usersQuery.data]
  );
  const managedUsers = React.useMemo(
    () => (usersQuery.data ?? []).filter((u) => u.status !== "pending"),
    [usersQuery.data]
  );

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "المستخدمون وطلبات الصلاحية" : "Users & Access Requests"}
        description={
          isAr
            ? "مراجعة طلبات الانضمام المعلّقة، إنشاء حسابات جديدة، وتعديل أدوار المستخدمين وحالتهم."
            : "Approve or reject pending access requests, create accounts, and manage user roles."
        }
      />

      {!isAdmin ? (
        <Paper p={40} ta="center" withBorder radius="md">
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} />
            <Title order={3}>{isAr ? "صلاحية المدير مطلوبة" : "Administrator access required"}</Title>
          </Stack>
        </Paper>
      ) : (
        <Stack gap="md">
          {/* Pending Access Requests */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Group gap="xs">
                <IconClock size={18} stroke={1.7} color="var(--acadion-primary)" />
                <Title order={3}>
                  {isAr ? "طلبات الوصول المعلّقة" : "Pending access requests"}
                </Title>
                <Badge
                  size="sm"
                  variant={pendingUsers.length > 0 ? "filled" : "light"}
                  color={pendingUsers.length > 0 ? "orange" : "gray"}
                >
                  {pendingUsers.length}
                </Badge>
              </Group>
            </Box>
            {pendingUsers.length === 0 ? (
              <Box p="md">
                <Text fz={13} c="dimmed">
                  {isAr ? "لا توجد طلبات معلّقة حالياً." : "No pending access requests right now."}
                </Text>
              </Box>
            ) : (
              <Table.ScrollContainer minWidth={680}>
                <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{isAr ? "الاسم" : "Applicant"}</Table.Th>
                      <Table.Th>{isAr ? "البريد" : "Email"}</Table.Th>
                      <Table.Th>{isAr ? "التاريخ" : "Requested"}</Table.Th>
                      <Table.Th>{isAr ? "الدور" : "Assign role"}</Table.Th>
                      <Table.Th ta="right">{isAr ? "القرار" : "Decision"}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {pendingUsers.map((u) => {
                      const assignedRole = pendingRoles[u.id] ?? "advisor";
                      const busy = reviewingId === u.id;
                      return (
                        <Table.Tr key={u.id}>
                          <Table.Td fw={500}>{u.name}</Table.Td>
                          <Table.Td ff="monospace" fz={12} c="dimmed">{u.email}</Table.Td>
                          <Table.Td ff="monospace" fz={12} c="dimmed">
                            {u.created_at ? new Date(u.created_at).toLocaleString() : "—"}
                          </Table.Td>
                          <Table.Td>
                            <Select
                              size="xs"
                              w={165}
                              allowDeselect={false}
                              data={ROLE_OPTIONS}
                              value={assignedRole}
                              onChange={(v) => v && setPendingRoles((p) => ({ ...p, [u.id]: v as UserRole }))}
                            />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Group gap="xs" justify="flex-end" wrap="nowrap">
                              <Button size="xs" color="teal" loading={busy} leftSection={<IconCheck size={14} />} onClick={() => void handleApproveUser(u)}>
                                {isAr ? "موافقة" : "Approve"}
                              </Button>
                              <Button size="xs" variant="light" color="red" loading={busy} leftSection={<IconX size={14} />} onClick={() => void handleRejectUser(u)}>
                                {isAr ? "رفض" : "Reject"}
                              </Button>
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
          </Card>

          {/* Create User */}
          <Card>
            <Title order={3} mb="md">
              {isAr ? "إنشاء حساب مستخدم" : "Create user account"}
            </Title>
            <form onSubmit={handleCreateUser}>
              <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="sm" style={{ alignItems: "end" }}>
                <TextInput label={isAr ? "الاسم الكامل" : "Full name"} placeholder="Dr. Layla Karim" required value={name} onChange={(e) => setName(e.currentTarget.value)} />
                <TextInput label={isAr ? "البريد الإلكتروني" : "Email"} type="email" placeholder="l.karim@acadion.edu" required value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
                <PasswordInput label={isAr ? "كلمة المرور" : "Temporary password"} minLength={8} required value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
                <Select label={isAr ? "الدور" : "Role"} allowDeselect={false} data={ROLE_OPTIONS} value={role} onChange={(v) => v && setRole(v as UserRole)} />
                <Button type="submit" loading={creating} leftSection={<IconUserPlus size={15} />}>
                  {isAr ? "إنشاء" : "Create user"}
                </Button>
              </SimpleGrid>
            </form>
          </Card>

          {/* Users Table */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Title order={3}>
                {isAr ? `الحسابات (${managedUsers.length})` : `Users (${managedUsers.length})`}
              </Title>
            </Box>
            <Table.ScrollContainer minWidth={680}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{isAr ? "الاسم" : "Name"}</Table.Th>
                    <Table.Th>{isAr ? "البريد" : "Email"}</Table.Th>
                    <Table.Th>{isAr ? "الدور" : "Role"}</Table.Th>
                    <Table.Th>{isAr ? "الحالة" : "Status"}</Table.Th>
                    <Table.Th>{isAr ? "آخر دخول" : "Last login"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "إجراء" : "Action"}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {managedUsers.map((u) => {
                    const isRejected = u.status === "rejected";
                    const statusColor = isRejected ? "red" : u.is_active ? "green" : "gray";
                    const statusLabel = isRejected ? "Rejected" : u.is_active ? "Active" : "Inactive";
                    return (
                      <Table.Tr key={u.id}>
                        <Table.Td fw={500}>{u.name}</Table.Td>
                        <Table.Td ff="monospace" fz={12} c="dimmed">{u.email}</Table.Td>
                        <Table.Td>
                          <Select
                            size="xs"
                            w={165}
                            allowDeselect={false}
                            disabled={isRejected}
                            data={ROLE_OPTIONS}
                            value={u.role}
                            onChange={(v) => v && void handleUpdateUser(u.id, { role: v as UserRole })}
                          />
                        </Table.Td>
                        <Table.Td>
                          <Badge size="sm" variant="light" color={statusColor}>{statusLabel}</Badge>
                        </Table.Td>
                        <Table.Td ff="monospace" fz={12} c="dimmed">
                          {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                        </Table.Td>
                        <Table.Td ta="right">
                          {isRejected ? (
                            <Button variant="light" color="teal" size="xs" loading={reviewingId === u.id} onClick={() => void handleApproveUser(u)}>
                              {isAr ? "موافقة" : "Approve"}
                            </Button>
                          ) : (
                            <Button variant="default" size="xs" disabled={u.id === user?.id} onClick={() => void handleUpdateUser(u.id, { is_active: !u.is_active })}>
                              {u.is_active ? (isAr ? "تعطيل" : "Deactivate") : (isAr ? "تفعيل" : "Reactivate")}
                            </Button>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Card>
        </Stack>
      )}
    </AppShell>
  );
}
