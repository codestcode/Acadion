"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  List,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  IconCircleCheck,
  IconCircleX,
  IconDatabase,
  IconRefresh,
  IconShieldExclamation,
  IconTrash,
} from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { MODEL_DISPLAY_NAMES } from "@/lib/labels";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/acadion/page-header";
import { useI18n } from "@/components/providers";
import type { HealthResponse, ServableModelKey } from "@/types/api";

export default function AboutSystemPage() {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const [lastChecked, setLastChecked] = React.useState("");

  const healthQuery = useQuery<HealthResponse>({
    queryKey: ["about-health"],
    queryFn: async () => {
      const res = await apiRequest<HealthResponse>("/api/v1/health", { auth: false });
      setLastChecked(new Date().toLocaleTimeString());
      return res;
    },
    retry: 0,
  });

  const health = healthQuery.data;

  return (
    <AppShell allowUnauthenticated>
      <PageHeader
        title={isAr ? "حول النظام" : "About & System"}
        description={
          isAr
            ? "حالة الخادم والنماذج، مصدر البيانات، سياسة الاستخدام المسؤول، وإدارة بيانات الدفعات."
            : "Live service health, dataset provenance, responsible use policy, and cohort data retention controls."
        }
        action={
          <Button
            variant="default"
            leftSection={<IconRefresh size={15} />}
            loading={healthQuery.isFetching}
            onClick={() => healthQuery.refetch()}
          >
            {isAr ? "فحص الحالة" : "Check health"}
          </Button>
        }
      />

      <Stack gap="md">
        {/* Live Health */}
        <Card>
          <Group justify="space-between" align="center" mb="md" wrap="wrap" gap="xs">
            <Box>
              <Title order={2}>
                {isAr ? "حالة الخادم والنماذج المباشرة" : "Live Backend & Model Health"}
              </Title>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {lastChecked
                  ? isAr
                    ? `آخر فحص الساعة ${lastChecked}`
                    : `Last checked at ${lastChecked}`
                  : isAr
                    ? "جاري فحص /api/v1/health..."
                    : "Checking /api/v1/health..."}
              </Text>
            </Box>

            {health ? (
              <Badge
                size="md"
                variant="light"
                color={health.status === "ok" ? "green" : "red"}
                leftSection={
                  health.status === "ok" ? (
                    <IconCircleCheck size={14} />
                  ) : (
                    <IconCircleX size={14} />
                  )
                }
              >
                Status: {health.status.toUpperCase()}
              </Badge>
            ) : healthQuery.isError ? (
              <Badge size="md" variant="light" color="red" leftSection={<IconCircleX size={14} />}>
                Backend Offline
              </Badge>
            ) : null}
          </Group>

          {health && (
            <Stack gap="md">
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                <Box
                  p="sm"
                  style={{
                    borderRadius: 6,
                    backgroundColor: "var(--acadion-canvas)",
                    border: "1px solid var(--acadion-border)",
                  }}
                >
                  <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "إصدار الواجهة البرمجية" : "API Version"}
                  </Text>
                  <Text ff="monospace" fz={15} fw={600} mt={4}>
                    v{health.version}
                  </Text>
                </Box>
                <Box
                  p="sm"
                  style={{
                    borderRadius: 6,
                    backgroundColor: "var(--acadion-canvas)",
                    border: "1px solid var(--acadion-border)",
                  }}
                >
                  <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "قاعدة البيانات" : "Database"}
                  </Text>
                  <Group gap={6} mt={4}>
                    <IconDatabase size={15} color="var(--acadion-primary)" />
                    <Text ff="monospace" fz={15} fw={600}>
                      {health.database}
                    </Text>
                  </Group>
                </Box>
                <Box
                  p="sm"
                  style={{
                    borderRadius: 6,
                    backgroundColor: "var(--acadion-canvas)",
                    border: "1px solid var(--acadion-border)",
                  }}
                >
                  <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "مدة التشغيل" : "Uptime"}
                  </Text>
                  <Text ff="monospace" fz={15} fw={600} mt={4} className="tabular-nums">
                    {Math.round(health.uptime_seconds)}s
                  </Text>
                </Box>
              </SimpleGrid>

              <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="sm">
                {Object.entries(health.models_loaded).map(([key, loaded]) => (
                  <Group
                    key={key}
                    justify="space-between"
                    px="sm"
                    py={8}
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-canvas)",
                      border: "1px solid var(--acadion-border)",
                    }}
                  >
                    <Text fz={13} fw={500}>
                      {MODEL_DISPLAY_NAMES[key as ServableModelKey] ?? key}
                    </Text>
                    <Text
                      fz={12}
                      fw={600}
                      c={loaded ? "var(--acadion-risk-low-text)" : "var(--acadion-risk-high-text)"}
                    >
                      {loaded ? (isAr ? "جاهز" : "Loaded") : isAr ? "غير متاح" : "Unavailable"}
                    </Text>
                  </Group>
                ))}
              </SimpleGrid>
            </Stack>
          )}
        </Card>

        {/* Dataset & Feature Engineering */}
        <Card>
          <Title order={2} mb="xs">
            Dataset & Feature Engineering
          </Title>
          <Text fz={14} lh="22px" c="var(--acadion-text-secondary)">
            ACADION serves 4 verified binary classification models trained on the{" "}
            <Text span fw={600} c="var(--acadion-text)">
              UCI Machine Learning Repository (id=697)
            </Text>{" "}
            higher-education dataset (4,424 students). Every student record provides 36 raw
            institutional features expanded via leakage-free fold-wise engineering into 62 academic,
            financial, and course-relative indicators. All 4 models pass a 10-sample notebook parity
            suite within{" "}
            <Text span ff="monospace" fz={13} c="var(--acadion-text)">
              &lt; 1e-5
            </Text>{" "}
            probability tolerance.
          </Text>
        </Card>

        {/* Responsible Use */}
        <Alert
          color="yellow"
          variant="light"
          icon={<IconShieldExclamation size={18} />}
          title="Limitations & Responsible Use"
          styles={{
            root: {
              backgroundColor: "var(--acadion-surface)",
              border: "1px solid var(--acadion-risk-medium-border)",
            },
          }}
        >
          <List spacing="xs" size="sm" mt={4}>
            <List.Item>
              <strong>Decision support only:</strong> Risk scores support academic advisor judgment
              and human-led outreach. Predictions must <strong>never</strong> trigger automatic
              academic probation, enrollment holds, scholarship revocation, or financial penalties.
            </List.Item>
            <List.Item>
              <strong>Human review required:</strong> Statistical patterns reflect historical
              cohorts and cannot capture personal emergencies, health events, or qualitative context.
            </List.Item>
            <List.Item>
              <strong>Data retention & privacy:</strong> Student data is never written to
              application logs or placed in URLs. Cohorts can be soft-deleted by owners or
              permanently purged by administrators (cascading removal of students, predictions
              including input snapshots, cases, notes, and events).
            </List.Item>
          </List>
        </Alert>

        {/* Privacy Shortcut */}
        <Card>
          <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Box>
              <Title order={2}>Cohort Data Deletion</Title>
              <Text fz={13} c="var(--acadion-text-secondary)">
                Remove a cohort and its associated student records at the end of a retention period.
              </Text>
            </Box>
            <Button
              variant="default"
              component={Link}
              href="/cohorts"
              leftSection={<IconTrash size={15} />}
            >
              Delete all data for a cohort
            </Button>
          </Group>
        </Card>
      </Stack>
    </AppShell>
  );
}
