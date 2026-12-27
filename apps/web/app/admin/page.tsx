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
import { DataTable } from "mantine-datatable";
import { IconCheck, IconClock, IconShield, IconUserPlus, IconX } from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { AdminOperationsPanel } from "@/components/features/admin-operations-panel";
import type { PaginatedAuditLog, User, UserRole } from "@/types/api";

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: "advisor", label: "Professor (Advisor)" },
  { value: "viewer", label: "Student" },
  { value: "admin", label: "Admin" },
];

export default function AdminPage() {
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

  const [actionFilter, setActionFilter] = React.useState("");
  const [entityFilter, setEntityFilter] = React.useState("");
  const [auditPage, setAuditPage] = React.useState(1);
  const [pendingRoles, setPendingRoles] = React.useState<Record<string, UserRole>>({});
  const [reviewingId, setReviewingId] = React.useState<string | null>(null);

  const usersQuery = useQuery<User[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<User[]>("/api/v1/users"),
    enabled: Boolean(isAdmin),
  });

  const auditQuery = useQuery<PaginatedAuditLog>({
    queryKey: ["admin-audit", actionFilter, entityFilter, auditPage],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("page", String(auditPage));
      params.set("page_size", "20");
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      if (entityFilter) params.set("entity_type", entityFilter);
      return apiRequest<PaginatedAuditLog>(`/api/v1/audit-log?${params.toString()}`);
    },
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
        title: "User created",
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
        title: "Could not create user",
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
      notifications.show({ title: "User updated", message: "Saved changes.", color: "green" });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: "Update failed",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    }
  };

  const handleApproveUser = async (target: User) => {
    const chosenRole = pendingRoles[target.id] ?? "advisor";
    setReviewingId(target.id);
    try {
      await apiRequest<User>(`/api/v1/users/${target.id}/approve`, {
        method: "POST",
        body: { role: chosenRole },
      });
      notifications.show({
        title: "Access approved",
        message: `${target.name} is now active as ${chosenRole}.`,
        color: "green",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: "Approval failed",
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
      await apiRequest<User>(`/api/v1/users/${target.id}/reject`, {
        method: "POST",
      });
      notifications.show({
        title: "Request rejected",
        message: `${target.email} was rejected.`,
        color: "orange",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit"] });
    } catch (err) {
      notifications.show({
        title: "Rejection failed",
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
        title={isAr ? "الإدارة" : "Administration"}
        description={
          isAr
            ? "إدارة حسابات المستخدمين والأدوار، طلبات الصلاحية، عبء المرشدين، وسجل التدقيق."
            : "Manage institutional user roles and inspect the immutable system audit trail."
        }
      />

      {!isAdmin ? (
        <Paper
          p={40}
          ta="center"
          style={{
            borderRadius: 8,
            border: "1px dashed var(--acadion-border)",
            backgroundColor: "var(--acadion-surface)",
          }}
        >
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} color="var(--acadion-text-secondary)" />
            <Title order={2} fz={16}>
              Administrator access required
            </Title>
            <Text fz={13} c="var(--acadion-text-secondary)">
              User management and audit logs are restricted to users with the Admin role.
            </Text>
          </Stack>
        </Paper>
      ) : (
        <Stack gap="md">
          {/* Pending Access Requests */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Group justify="space-between" align="center" gap="sm">
                <Group gap="xs">
                  <IconClock size={18} stroke={1.7} color="var(--acadion-primary)" />
                  <Box>
                    <Group gap="xs">
                      <Title order={2}>
                        {isAr ? "طلبات صلاحية الوصول المعلّقة" : "Pending access requests"}
                      </Title>
                      <Badge
                        size="sm"
                        variant={pendingUsers.length > 0 ? "filled" : "light"}
                        color={pendingUsers.length > 0 ? "orange" : "gray"}
                      >
                        {pendingUsers.length}
                      </Badge>
                    </Group>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "لا تملك الحسابات الجديدة أي صلاحية حتى يوافق عليها مدير النظام ويحدد دورها."
                        : "Self-registered accounts have no access until an administrator assigns a role and approves them."}
                    </Text>
                  </Box>
                </Group>
              </Group>
            </Box>

            {pendingUsers.length === 0 ? (
              <Box p="md">
                <Text fz={13} c="var(--acadion-text-secondary)">
                  {isAr ? "لا توجد طلبات وصول معلّقة حالياً." : "No pending access requests right now."}
                </Text>
              </Box>
            ) : (
              <Table.ScrollContainer minWidth={680}>
                <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Applicant</Table.Th>
                      <Table.Th>Email</Table.Th>
                      <Table.Th>Requested</Table.Th>
                      <Table.Th>Assign role</Table.Th>
                      <Table.Th ta="right">Decision</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {pendingUsers.map((u) => {
                      const assignedRole = pendingRoles[u.id] ?? "advisor";
                      const busy = reviewingId === u.id;
                      return (
                        <Table.Tr key={u.id}>
                          <Table.Td fw={500}>{u.name}</Table.Td>
                          <Table.Td ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                            {u.email}
                          </Table.Td>
                          <Table.Td ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                            {u.created_at ? new Date(u.created_at).toLocaleString() : "—"}
                          </Table.Td>
                          <Table.Td>
                            <Select
                              aria-label={`Assign role for ${u.email}`}
                              size="xs"
                              w={160}
                              allowDeselect={false}
                              data={ROLE_OPTIONS}
                              value={assignedRole}
                              onChange={(v) => {
                                if (v) {
                                  setPendingRoles((prev) => ({
                                    ...prev,
                                    [u.id]: v as UserRole,
                                  }));
                                }
                              }}
                            />
                          </Table.Td>
                          <Table.Td ta="right">
                            <Group gap="xs" justify="flex-end" wrap="nowrap">
                              <Button
                                size="xs"
                                color="teal"
                                loading={busy}
                                leftSection={<IconCheck size={14} />}
                                onClick={() => void handleApproveUser(u)}
                              >
                                Approve
                              </Button>
                              <Button
                                size="xs"
                                variant="light"
                                color="red"
                                loading={busy}
                                leftSection={<IconX size={14} />}
                                onClick={() => void handleRejectUser(u)}
                              >
                                Reject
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

          {/* Invite / Create User */}
          <Card>
            <Title order={2} mb="md">
              Create user account
            </Title>
            <form onSubmit={handleCreateUser}>
              <SimpleGrid cols={{ base: 1, sm: 2, lg: 5 }} spacing="sm" style={{ alignItems: "end" }}>
                <TextInput
                  label="Full name"
                  placeholder="Dr. Layla Karim"
                  required
                  value={name}
                  onChange={(e) => setName(e.currentTarget.value)}
                />
                <TextInput
                  label="Email"
                  type="email"
                  placeholder="l.karim@acadion.edu"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.currentTarget.value)}
                />
                <PasswordInput
                  label="Temporary password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.currentTarget.value)}
                />
                <Select
                  label="Role"
                  allowDeselect={false}
                  data={ROLE_OPTIONS}
                  value={role}
                  onChange={(v) => {
                    if (v) setRole(v as UserRole);
                  }}
                />
                <Button type="submit" loading={creating} leftSection={<IconUserPlus size={15} />}>
                  Create user
                </Button>
              </SimpleGrid>
            </form>
          </Card>

          {/* Users Table */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Title order={2}>Users ({managedUsers.length})</Title>
            </Box>
            <Table.ScrollContainer minWidth={680}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Name</Table.Th>
                    <Table.Th>Email</Table.Th>
                    <Table.Th>Role</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Last login</Table.Th>
                    <Table.Th ta="right">Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {managedUsers.map((u) => {
                    const isRejected = u.status === "rejected";
                    const statusLabel = isRejected
                      ? "Rejected"
                      : u.is_active
                        ? "Active"
                        : "Inactive";
                    const statusColor = isRejected ? "red" : u.is_active ? "green" : "gray";
                    return (
                      <Table.Tr key={u.id}>
                        <Table.Td fw={500}>{u.name}</Table.Td>
                        <Table.Td ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                          {u.email}
                        </Table.Td>
                        <Table.Td>
                          <Select
                            aria-label={`Role for ${u.email}`}
                            size="xs"
                            w={140}
                            allowDeselect={false}
                            disabled={isRejected}
                            data={[
                              { value: "admin", label: "Admin" },
                              { value: "advisor", label: "Advisor" },
                              { value: "viewer", label: "Viewer" },
                            ]}
                            value={u.role}
                            onChange={(v) => {
                              if (v) void handleUpdateUser(u.id, { role: v as UserRole });
                            }}
                          />
                        </Table.Td>
                        <Table.Td>
                          <Badge size="sm" variant="light" color={statusColor}>
                            {statusLabel}
                          </Badge>
                        </Table.Td>
                        <Table.Td ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                          {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                        </Table.Td>
                        <Table.Td ta="right">
                          {isRejected ? (
                            <Button
                              variant="light"
                              color="teal"
                              size="xs"
                              loading={reviewingId === u.id}
                              onClick={() => void handleApproveUser(u)}
                            >
                              Approve
                            </Button>
                          ) : (
                            <Button
                              variant="default"
                              size="xs"
                              disabled={u.id === user?.id}
                              onClick={() => void handleUpdateUser(u.id, { is_active: !u.is_active })}
                            >
                              {u.is_active ? "Deactivate" : "Reactivate"}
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

          {/* Admin Workload, Bulk Assignment, Fairness/Drift, Thresholds, Excel & Backup */}
          <AdminOperationsPanel />

          {/* Audit Log DataTable */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Group justify="space-between" wrap="wrap" gap="sm">
                <Box>
                  <Title order={2}>Audit Log</Title>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    Records logins, uploads, saved predictions, case transitions, and exports (no student PII).
                  </Text>
                </Box>
                <Group gap="xs">
                  <TextInput
                    size="xs"
                    w={180}
                    placeholder="Filter action (e.g. case.)"
                    value={actionFilter}
                    onChange={(e) => {
                      setActionFilter(e.currentTarget.value);
                      setAuditPage(1);
                    }}
                  />
                  <Select
                    size="xs"
                    w={150}
                    allowDeselect={false}
                    data={[
                      { value: "", label: "All entities" },
                      { value: "user", label: "User" },
                      { value: "cohort", label: "Cohort" },
                      { value: "batch_job", label: "Batch Job" },
                      { value: "prediction", label: "Prediction" },
                      { value: "case", label: "Case" },
                    ]}
                    value={entityFilter}
                    onChange={(v) => {
                      setEntityFilter(v ?? "");
                      setAuditPage(1);
                    }}
                  />
                </Group>
              </Group>
            </Box>

            <DataTable
              withTableBorder={false}
              highlightOnHover
              verticalSpacing="xs"
              horizontalSpacing="md"
              fetching={auditQuery.isLoading}
              records={auditQuery.data?.items ?? []}
              totalRecords={auditQuery.data?.total ?? 0}
              recordsPerPage={20}
              page={auditPage}
              onPageChange={setAuditPage}
              noRecordsText="No audit log entries match your filter."
              minHeight={200}
              columns={[
                {
                  accessor: "created_at",
                  title: "Timestamp",
                  render: (e) => (
                    <Text ff="monospace" fz={12} c="var(--acadion-text-secondary)">
                      {new Date(e.created_at).toLocaleString()}
                    </Text>
                  ),
                },
                {
                  accessor: "actor_email",
                  title: "Actor",
                  render: (e) => <Text fz={12}>{e.actor_email ?? "System"}</Text>,
                },
                {
                  accessor: "action",
                  title: "Action",
                  render: (e) => (
                    <Text ff="monospace" fz={12} fw={600}>
                      {e.action}
                    </Text>
                  ),
                },
                {
                  accessor: "entity_type",
                  title: "Entity",
                  render: (e) => (
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {e.entity_type}
                      {e.entity_id ? ` (${e.entity_id.slice(0, 8)})` : ""}
                    </Text>
                  ),
                },
                {
                  accessor: "metadata",
                  title: "Metadata",
                  render: (e) => (
                    <Text ff="monospace" fz={11} c="var(--acadion-text-secondary)">
                      {e.metadata ? JSON.stringify(e.metadata) : "—"}
                    </Text>
                  ),
                },
              ]}
            />
          </Card>
        </Stack>
      )}
    </AppShell>
  );
}
