"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { BarChart } from "@mantine/charts";
import {
  IconAlertCircle,
  IconInfoCircle,
  IconRefresh,
  IconShieldCheck,
} from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { formatPct } from "@/lib/risk";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import type { ModelRegistryItem } from "@/types/api";

export default function ModelPerformancePage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const [selectedModelName, setSelectedModelName] = React.useState("lightgbm");

  const modelsQuery = useQuery<ModelRegistryItem[]>({
    queryKey: ["model-registry"],
    queryFn: () => apiRequest<ModelRegistryItem[]>("/api/v1/models"),
    enabled: Boolean(user),
  });

  const models = modelsQuery.data ?? [];
  const selectedModel = models.find((m) => m.name === selectedModelName) ?? models[0] ?? null;

  const aucChartData = models.map((m) => ({
    model: m.display_name.replace("Regularized Tabular ", "").replace("Entity-Embedding ", ""),
    "Test ROC-AUC %": Number(((m.metrics.test_roc_auc ?? 0) * 100).toFixed(2)),
  }));

  const cm = selectedModel?.metrics.confusion_matrix;
  const modelOptions = models.map((m) => ({ value: m.name, label: m.display_name }));

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "أداء النماذج" : "Model Performance"}
        description={
          isAr
            ? "نتائج التقييم المعتمدة لجميع النماذج المدرّبة على بيانات طلاب التعليم العالي (n = 4,424)."
            : "Verified holdout test benchmarks across all trained models on the UCI 697 higher-education dataset (n = 4,424)."
        }
      />

      {modelsQuery.isLoading && (
        <Stack gap="md">
          <Skeleton height={260} radius="8px" />
          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <Skeleton height={260} radius="8px" />
            <Skeleton height={260} radius="8px" />
          </SimpleGrid>
        </Stack>
      )}

      {modelsQuery.isError && (
        <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} title="Unable to load models">
          <Group justify="space-between">
            <Text fz={13}>{modelsQuery.error.message}</Text>
            <Button size="xs" variant="default" leftSection={<IconRefresh size={13} />} onClick={() => modelsQuery.refetch()}>
              Retry
            </Button>
          </Group>
        </Alert>
      )}

      {models.length > 0 && (
        <Stack gap="md">
          {/* Benchmark Table */}
          <Card p={0} style={{ overflow: "hidden" }}>
            <Box p="md" style={{ borderBottom: "1px solid var(--acadion-border)" }}>
              <Title order={2}>{isAr ? "جميع النماذج المدرّبة" : "All Trained Models"}</Title>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr
                  ? "نتائج الاختبار على عينة التحقق المنفصلة. انقر على أي صف لعرض مصفوفة الالتباس."
                  : "Evaluated on the stratified holdout test split (885 students: 601 Not Dropout, 284 Dropout). Click any row to inspect its confusion matrix."}
              </Text>
            </Box>
            <Table.ScrollContainer minWidth={720}>
              <Table highlightOnHover verticalSpacing="sm" horizontalSpacing="md">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{isAr ? "النموذج" : "Model"}</Table.Th>
                    <Table.Th>{isAr ? "الحالة" : "Serving"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "الدقة" : "Test Acc"}</Table.Th>
                    <Table.Th ta="right">ROC-AUC</Table.Th>
                    <Table.Th ta="right">{isAr ? "معيار F1" : "Dropout F1"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "الدقة التنبؤية" : "Precision"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "الاسترجاع" : "Recall"}</Table.Th>
                    <Table.Th ta="right">{isAr ? "تحقق 5-Fold" : "5-Fold CV"}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {models.map((m) => (
                    <Table.Tr
                      key={m.id}
                      onClick={() => setSelectedModelName(m.name)}
                      style={{
                        cursor: "pointer",
                        backgroundColor:
                          selectedModel?.name === m.name
                            ? "var(--acadion-primary-tint)"
                            : undefined,
                      }}
                    >
                      <Table.Td>
                        <Group gap="xs">
                          <Text fz={13} fw={600}>
                            {m.display_name}
                          </Text>
                          {m.is_production && (
                            <Badge
                              size="xs"
                              color="cobalt"
                              variant="filled"
                              leftSection={<IconShieldCheck size={11} />}
                            >
                              Production
                            </Badge>
                          )}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text
                          fz={12}
                          fw={m.is_servable ? 600 : 400}
                          c={m.is_servable ? "var(--acadion-risk-low-text)" : "var(--acadion-text-secondary)"}
                        >
                          {m.is_servable ? (m.is_loaded ? "Live API" : "Servable") : "Benchmark only"}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace" fw={600}>
                        {m.metrics.test_accuracy ? formatPct(m.metrics.test_accuracy, 2) : "—"}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace" fw={600}>
                        {m.metrics.test_roc_auc ? m.metrics.test_roc_auc.toFixed(4) : "—"}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {m.metrics.dropout_f1 ? formatPct(m.metrics.dropout_f1, 2) : "—"}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {m.metrics.dropout_precision ? formatPct(m.metrics.dropout_precision, 2) : "—"}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {m.metrics.dropout_recall ? formatPct(m.metrics.dropout_recall, 2) : "—"}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace" c="var(--acadion-text-secondary)">
                        {m.metrics.cv_accuracy ? formatPct(m.metrics.cv_accuracy, 2) : "—"}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Card>

          {/* ROC-AUC Comparison + Confusion Matrix */}
          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <Card>
              <Title order={2}>ROC-AUC Comparison</Title>
              <Text fz={12} c="var(--acadion-text-secondary)" mb="md">
                Holdout test ROC-AUC (%) across all 7 models
              </Text>
              <BarChart
                h={230}
                data={aucChartData}
                dataKey="model"
                orientation="vertical"
                yAxisProps={{ width: 132 }}
                xAxisProps={{ domain: [90, 95] }}
                valueFormatter={(v) => `${v}%`}
                series={[{ name: "Test ROC-AUC %", color: "cobalt.5" }]}
                barProps={{ radius: [0, 4, 4, 0], barSize: 18 }}
              />
              {selectedModel?.metrics.roc_curve_todo && (
                <Alert
                  mt="md"
                  variant="light"
                  color="gray"
                  icon={<IconInfoCircle size={15} />}
                >
                  <Text fz={12}>{selectedModel.metrics.roc_curve_todo}</Text>
                </Alert>
              )}
            </Card>

            <Card>
              <Group justify="space-between" align="flex-start" mb="md" wrap="wrap" gap="xs">
                <Box>
                  <Title order={2}>Confusion Matrix</Title>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    Holdout test predictions for {selectedModel?.display_name}
                  </Text>
                </Box>
                <Select
                  aria-label="Select model for confusion matrix"
                  size="xs"
                  w={200}
                  allowDeselect={false}
                  data={modelOptions}
                  value={selectedModel?.name ?? null}
                  onChange={(v) => {
                    if (v) setSelectedModelName(v);
                  }}
                />
              </Group>

              {cm && (
                <SimpleGrid cols={3} spacing="xs" pt="xs" style={{ alignItems: "center" }}>
                  <Box />
                  <Text fz={12} fw={500} ta="center" c="var(--acadion-text-secondary)">
                    Pred: Not Dropout
                  </Text>
                  <Text fz={12} fw={500} ta="center" c="var(--acadion-text-secondary)">
                    Pred: Dropout
                  </Text>

                  <Text fz={12} fw={500} ta="right" pr="xs" c="var(--acadion-text-secondary)">
                    Actual: Not Dropout
                  </Text>
                  <Box
                    p="md"
                    ta="center"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-risk-low-bg)",
                      border: "1px solid var(--acadion-risk-low-border)",
                    }}
                  >
                    <Text fz={22} fw={600} c="var(--acadion-risk-low-text)" className="tabular-nums">
                      {cm[0][0]}
                    </Text>
                    <Text fz={11} c="var(--acadion-risk-low-text)">
                      True Negative
                    </Text>
                  </Box>
                  <Box
                    p="md"
                    ta="center"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-risk-medium-bg)",
                      border: "1px solid var(--acadion-risk-medium-border)",
                    }}
                  >
                    <Text fz={22} fw={600} c="var(--acadion-risk-medium-text)" className="tabular-nums">
                      {cm[0][1]}
                    </Text>
                    <Text fz={11} c="var(--acadion-risk-medium-text)">
                      False Positive
                    </Text>
                  </Box>

                  <Text fz={12} fw={500} ta="right" pr="xs" c="var(--acadion-text-secondary)">
                    Actual: Dropout
                  </Text>
                  <Box
                    p="md"
                    ta="center"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-risk-high-bg)",
                      border: "1px solid var(--acadion-risk-high-border)",
                    }}
                  >
                    <Text fz={22} fw={600} c="var(--acadion-risk-high-text)" className="tabular-nums">
                      {cm[1][0]}
                    </Text>
                    <Text fz={11} c="var(--acadion-risk-high-text)">
                      False Negative
                    </Text>
                  </Box>
                  <Box
                    p="md"
                    ta="center"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-primary-tint)",
                      border: "1px solid var(--acadion-border)",
                    }}
                  >
                    <Text fz={22} fw={600} c="var(--acadion-primary)" className="tabular-nums">
                      {cm[1][1]}
                    </Text>
                    <Text fz={11} c="var(--acadion-primary)">
                      True Positive
                    </Text>
                  </Box>
                </SimpleGrid>
              )}
            </Card>
          </SimpleGrid>

          {/* Plain-Language Guide */}
          <Card>
            <Title order={2} mb="sm">
              How to read this page
            </Title>
            <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
              <Box>
                <Text fz={13} fw={600} mb={4}>
                  ROC-AUC (Ranking Quality)
                </Text>
                <Text fz={13} c="var(--acadion-text-secondary)">
                  Measures how reliably a model ranks an eventual dropout above a persisting
                  student. LightGBM&apos;s 0.9386 supports strong prioritization for advisor time.
                </Text>
              </Box>
              <Box>
                <Text fz={13} fw={600} mb={4}>
                  Precision vs. Recall
                </Text>
                <Text fz={13} c="var(--acadion-text-secondary)">
                  Precision (87.7%) reflects how many flagged students needed outreach; Recall
                  (78.2%) shows what share of all dropouts were identified early.
                </Text>
              </Box>
              <Box>
                <Text fz={13} fw={600} mb={4}>
                  Why False Negatives Matter
                </Text>
                <Text fz={13} c="var(--acadion-text-secondary)">
                  Missing a struggling student is costlier than an extra friendly check-in. Review
                  medium-risk students (40–69%) whenever advising capacity permits.
                </Text>
              </Box>
            </SimpleGrid>
          </Card>
        </Stack>
      )}
    </AppShell>
  );
}
