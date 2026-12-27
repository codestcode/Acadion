"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Badge,
  Box,
  Button,
  Divider,
  Drawer,
  Group,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Timeline,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconExternalLink,
  IconFileText,
  IconMessagePlus,
  IconPrinter,
} from "@tabler/icons-react";
import { apiDownloadFile, apiRequest, ApiError } from "@/lib/api";
import { CASE_STATUS_LABELS, getCourseLabel } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { CASE_STATUS_AR } from "@/lib/i18n";
import { CaseStatusPill } from "@/components/acadion/case-status-pill";
import { InterventionTag } from "@/components/acadion/intervention-tag";
import { RiskBadge } from "@/components/acadion/risk-badge";
import type { AssignableUser, CaseDetail, CaseStatus } from "@/types/api";

const STATUS_OPTIONS: Array<{ value: CaseStatus; label: string }> = [
  { value: "new", label: CASE_STATUS_LABELS.new },
  { value: "contacted", label: CASE_STATUS_LABELS.contacted },
  { value: "in_progress", label: CASE_STATUS_LABELS.in_progress },
  { value: "resolved", label: CASE_STATUS_LABELS.resolved },
  { value: "dropped_out", label: CASE_STATUS_LABELS.dropped_out },
];

interface CaseDrawerProps {
  caseId: string | null;
  onClose: () => void;
  assignableUsers: AssignableUser[];
}

export function CaseDrawer({ caseId, onClose, assignableUsers }: CaseDrawerProps) {
  const { user } = useAuth();
  const { maskIds } = useUiPrefs();
  const { locale, t } = useI18n();
  const queryClient = useQueryClient();
  const canWrite = user?.role === "admin" || user?.role === "advisor";

  const statusOptions = React.useMemo(
    () =>
      STATUS_OPTIONS.map((opt) => ({
        value: opt.value,
        label: locale === "ar" ? CASE_STATUS_AR[opt.value] ?? opt.label : opt.label,
      })),
    [locale]
  );

  const [noteBody, setNoteBody] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);
  const [updating, setUpdating] = React.useState(false);

  const detailQuery = useQuery<CaseDetail>({
    queryKey: ["case-detail", caseId],
    queryFn: () => apiRequest<CaseDetail>(`/api/v1/cases/${caseId}`),
    enabled: Boolean(caseId),
  });

  const detail = detailQuery.data;

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["case-detail", caseId] });
    queryClient.invalidateQueries({ queryKey: ["cases"] });
    queryClient.invalidateQueries({ queryKey: ["overview-students"] });
  };

  const handleStatusChange = async (newStatus: CaseStatus) => {
    if (!caseId) return;
    setUpdating(true);
    try {
      await apiRequest(`/api/v1/cases/${caseId}/status`, {
        method: "PATCH",
        body: { status: newStatus },
      });
      notifications.show({
        title: "Status updated",
        message: `Moved to ${CASE_STATUS_LABELS[newStatus]}.`,
        color: "green",
      });
      refreshAll();
    } catch (err) {
      notifications.show({
        title: "Update failed",
        message: err instanceof ApiError ? err.message : "Could not update status.",
        color: "red",
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleFieldPatch = async (patch: { assignee_id?: string | null; due_date?: string | null }) => {
    if (!caseId) return;
    setUpdating(true);
    try {
      await apiRequest(`/api/v1/cases/${caseId}`, { method: "PATCH", body: patch });
      notifications.show({ title: "Case updated", message: "Saved changes.", color: "green" });
      refreshAll();
    } catch (err) {
      notifications.show({
        title: "Update failed",
        message: err instanceof ApiError ? err.message : "Could not update case.",
        color: "red",
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!caseId || !noteBody.trim()) return;
    setSavingNote(true);
    try {
      await apiRequest(`/api/v1/cases/${caseId}/notes`, {
        method: "POST",
        body: { body: noteBody.trim() },
      });
      setNoteBody("");
      notifications.show({ title: "Note added", message: "Advisor note recorded.", color: "green" });
      refreshAll();
    } catch (err) {
      notifications.show({
        title: "Failed to add note",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setSavingNote(false);
    }
  };

  const assigneeData = [
    { value: "", label: "Unassigned" },
    ...assignableUsers.map((u) => ({ value: u.id, label: u.name })),
  ];

  return (
    <Drawer
      opened={Boolean(caseId)}
      onClose={onClose}
      position="right"
      size="lg"
      title={
        detail ? (
          <Group gap="xs">
            <Text ff="monospace" fz={15} fw={600}>
              {maskStudentId(detail.student_external_id, maskIds)}
            </Text>
            <CaseStatusPill status={detail.status} />
            {detail.is_overdue && (
              <Badge
                size="sm"
                color="red"
                variant="light"
                leftSection={<IconAlertCircle size={12} />}
              >
                {t("overdueBadge")}
              </Badge>
            )}
          </Group>
        ) : (
          t("casesTitle")
        )
      }
    >
      {detailQuery.isLoading || !detail ? (
        <Stack gap="md" pt="md">
          <Skeleton height={100} radius="8px" />
          <Skeleton height={60} radius="8px" />
          <Skeleton height={160} radius="8px" />
        </Stack>
      ) : (
        <Stack gap="lg" pt="sm">
          {/* Full Case & Improvement Report (PDF) Action Strip */}
          <Group gap="xs" wrap="wrap">
            <Button
              size="sm"
              leftSection={<IconPrinter size={15} />}
              style={{ flex: 1 }}
              onClick={() =>
                void apiDownloadFile(
                  `/api/v1/reports/students/${detail.student_id}/pdf?version=advisor&lang=${locale === "ar" ? "ar" : "en"}`,
                  `acadion-advisor-briefing-${detail.student_external_id}.pdf`
                )
              }
            >
              {t("downloadCasePdf")}
            </Button>
            <Button
              component={Link}
              href={`/students/${detail.student_id}/report`}
              size="sm"
              variant="default"
              leftSection={<IconFileText size={15} />}
              style={{ flex: 1 }}
            >
              {t("caseReportPdf")}
            </Button>
          </Group>

          {/* Student & Risk Summary */}
          <Box
            p="md"
            style={{
              borderRadius: 10,
              backgroundColor: "rgba(255, 255, 255, 0.03)",
              border: "1px solid var(--card-border-gloss)",
            }}
          >
            <Group justify="space-between" align="flex-start">
              <Box>
                <Text fz={14} fw={600}>
                  {getCourseLabel(detail.student_course, locale)}
                </Text>
                <Button
                  component={Link}
                  href={`/students/${detail.student_id}`}
                  variant="subtle"
                  size="compact-xs"
                  px={0}
                  mt={4}
                  rightSection={<IconExternalLink size={12} />}
                >
                  {t("openStudentRecord")}
                </Button>
              </Box>
              {detail.current_risk_level && <RiskBadge level={detail.current_risk_level} size="sm" />}
            </Group>

            <Divider my="sm" color="var(--acadion-border)" />

            <SimpleGrid cols={2}>
              <Box>
                <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                  {t("riskAtCreation")}
                </Text>
                <Text fz={18} fw={600} className="tabular-nums">
                  {detail.risk_at_creation !== null ? formatPct(detail.risk_at_creation, 1) : "—"}
                </Text>
              </Box>
              <Box>
                <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                  {t("currentRisk")}
                </Text>
                <Text fz={18} fw={600} className="tabular-nums">
                  {detail.current_risk !== null ? formatPct(detail.current_risk, 1) : "—"}
                </Text>
              </Box>
            </SimpleGrid>
          </Box>

          {/* Controls */}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <Select
              label={t("statusLabel")}
              allowDeselect={false}
              disabled={!canWrite || updating}
              data={statusOptions}
              value={detail.status}
              onChange={(v) => {
                if (v) void handleStatusChange(v as CaseStatus);
              }}
            />
            <Select
              label={t("assigneeLabel")}
              allowDeselect={false}
              disabled={!canWrite || updating}
              data={assigneeData}
              value={detail.assignee_id ?? ""}
              onChange={(v) => void handleFieldPatch({ assignee_id: v || null })}
            />
            <TextInput
              label={t("dueDateLabel")}
              type="date"
              disabled={!canWrite || updating}
              value={detail.due_date ?? ""}
              onChange={(e) => void handleFieldPatch({ due_date: e.currentTarget.value || null })}
            />
          </SimpleGrid>

          {/* Interventions */}
          {detail.recommended_interventions.length > 0 && (
            <Box>
              <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)" mb={6}>
                {t("recommendedInterventions")}
              </Text>
              <Group gap="xs">
                {detail.recommended_interventions.map((cat) => (
                  <InterventionTag key={cat} category={cat} compact />
                ))}
              </Group>
            </Box>
          )}

          {/* Notes */}
          <Stack gap="sm">
            <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
              {t("advisorNotes")} ({detail.notes.length})
            </Text>

            {detail.notes.length === 0 ? (
              <Text fz={13} c="var(--acadion-text-secondary)">
                {t("noNotesYet")}
              </Text>
            ) : (
              detail.notes.map((n) => (
                <Box
                  key={n.id}
                  p="sm"
                  style={{
                    borderRadius: 6,
                    backgroundColor: "var(--acadion-canvas)",
                    border: "1px solid var(--acadion-border)",
                  }}
                >
                  <Group justify="space-between" mb={4}>
                    <Text fz={12} fw={600}>
                      {n.author_name ?? "Advisor"}
                    </Text>
                    <Text fz={11} c="var(--acadion-text-secondary)">
                      {new Date(n.created_at).toLocaleString()}
                    </Text>
                  </Group>
                  <Text fz={13} style={{ whiteSpace: "pre-wrap" }}>
                    {n.body}
                  </Text>
                </Box>
              ))
            )}

            {canWrite && (
              <form onSubmit={handleAddNote}>
                <Stack gap="xs">
                  <Textarea
                    rows={3}
                    placeholder="Record outreach attempt, tutoring referral, or financial aid follow-up..."
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.currentTarget.value)}
                  />
                  <Group justify="flex-end">
                    <Button
                      type="submit"
                      size="xs"
                      leftSection={<IconMessagePlus size={14} />}
                      disabled={!noteBody.trim()}
                      loading={savingNote}
                    >
                      Add note
                    </Button>
                  </Group>
                </Stack>
              </form>
            )}
          </Stack>

          {/* Status History Timeline */}
          <Box>
            <Divider mb="md" color="var(--acadion-border)" />
            <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)" mb="sm">
              Status history
            </Text>
            <Timeline active={detail.events.length - 1} bulletSize={16} lineWidth={2}>
              {detail.events.map((ev) => (
                <Timeline.Item
                  key={ev.id}
                  title={
                    <Text fz={13} fw={500}>
                      {ev.from_status
                        ? `${CASE_STATUS_LABELS[ev.from_status as CaseStatus] ?? ev.from_status} → ${CASE_STATUS_LABELS[ev.to_status as CaseStatus] ?? ev.to_status}`
                        : `Opened as ${CASE_STATUS_LABELS[ev.to_status as CaseStatus] ?? ev.to_status}`}
                    </Text>
                  }
                >
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {ev.actor_name ?? "System"} · {new Date(ev.created_at).toLocaleString()}
                  </Text>
                </Timeline.Item>
              ))}
            </Timeline>
          </Box>
        </Stack>
      )}
    </Drawer>
  );
}
