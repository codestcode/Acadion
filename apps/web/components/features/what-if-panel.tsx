"use client";

import * as React from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  Collapse,
  Divider,
  Group,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { IconChevronDown, IconChevronUp, IconRotate } from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { MODEL_DISPLAY_NAMES } from "@/lib/labels";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { InferenceThinkingCard } from "@/components/acadion/inference-thinking-card";
import { useI18n } from "@/components/providers";
import type { ServableModelKey, StudentFeatures, WhatIfResponse } from "@/types/api";

interface WhatIfPanelProps {
  base: StudentFeatures;
  model: ServableModelKey;
  opened?: boolean;
  onToggle?: () => void;
}

export function WhatIfPanel({
  base,
  model,
  opened: controlledOpened,
  onToggle,
}: WhatIfPanelProps) {
  const [internalOpened, setInternalOpened] = React.useState(true);
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const isOpened = controlledOpened ?? internalOpened;
  const toggle = onToggle ?? (() => setInternalOpened((v) => !v));

  const maxSem2Units = Math.max(base.cu_2nd_sem_enrolled, base.cu_2nd_sem_approved, 8);
  const [sem2Approved, setSem2Approved] = React.useState(base.cu_2nd_sem_approved);
  const [sem2Grade, setSem2Grade] = React.useState(base.cu_2nd_sem_grade);
  const [tuitionOk, setTuitionOk] = React.useState(String(base.tuition_fees_up_to_date));
  const [debtor, setDebtor] = React.useState(String(base.debtor));

  const [result, setResult] = React.useState<WhatIfResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSem2Approved(base.cu_2nd_sem_approved);
    setSem2Grade(base.cu_2nd_sem_grade);
    setTuitionOk(String(base.tuition_fees_up_to_date));
    setDebtor(String(base.debtor));
    setResult(null);
  }, [base]);

  const hasChanges =
    sem2Approved !== base.cu_2nd_sem_approved ||
    Math.abs(sem2Grade - base.cu_2nd_sem_grade) > 0.05 ||
    Number(tuitionOk) !== base.tuition_fees_up_to_date ||
    Number(debtor) !== base.debtor;

  React.useEffect(() => {
    if (!hasChanges) {
      setResult(null);
      setError(null);
      return;
    }

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      apiRequest<WhatIfResponse>("/api/v1/predict/whatif", {
        method: "POST",
        body: {
          model,
          base,
          overrides: {
            cu_2nd_sem_approved: sem2Approved,
            cu_2nd_sem_grade: Number(sem2Grade.toFixed(1)),
            tuition_fees_up_to_date: Number(tuitionOk),
            debtor: Number(debtor),
          },
        },
      })
        .then((res) => setResult(res))
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }, 400);

    return () => clearTimeout(timer);
  }, [base, model, sem2Approved, sem2Grade, tuitionOk, debtor, hasChanges]);

  const reset = () => {
    setSem2Approved(base.cu_2nd_sem_approved);
    setSem2Grade(base.cu_2nd_sem_grade);
    setTuitionOk(String(base.tuition_fees_up_to_date));
    setDebtor(String(base.debtor));
    setResult(null);
  };

  return (
    <Box className="acadion-composer-orbit" data-active={loading ? "true" : "false"}>
      <Card p="md" className="acadion-composer-orbit-inner" style={{ border: "none" }}>
        <UnstyledButton w="100%" onClick={toggle}>
          <Group justify="space-between" align="center">
            <Box>
              <Text fz={14} fw={600} c="var(--acadion-text)">
                {isAr ? "جرّب سيناريو" : "What-If Simulator"}
              </Text>
              <Text fz={12} c="var(--acadion-text-secondary)">
                {isAr
                  ? "اختبر أثر التدخلات دون حفظ التغييرات"
                  : "Test interventions without saving changes"}
              </Text>
            </Box>
            {isOpened ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </Group>
        </UnstyledButton>

        <Collapse in={isOpened}>
          <Divider my="sm" color="var(--acadion-border)" />
          {loading && (
            <Box mb="sm">
              <InferenceThinkingCard
                modelLabel={MODEL_DISPLAY_NAMES[model]}
                mode="whatif"
                compact
              />
            </Box>
          )}
        <Stack gap="sm">
          <Box>
            <Group justify="space-between" mb={4}>
              <Text fz={12} fw={500} c="var(--acadion-text)">
                {isAr ? "المقررات المجتازة (الفصل ٢)" : "Sem 2 approved units"}
              </Text>
              <Text fz={12} fw={600} className="tabular-nums">
                {sem2Approved} / {maxSem2Units}
              </Text>
            </Group>
            <Slider
              min={0}
              max={maxSem2Units}
              step={1}
              value={sem2Approved}
              onChange={setSem2Approved}
              label={(v) => (isAr ? `${v} مقررات` : `${v} units`)}
            />
          </Box>

          <Box>
            <Group justify="space-between" mb={4}>
              <Text fz={12} fw={500} c="var(--acadion-text)">
                {isAr ? "متوسط درجات الفصل ٢ (٠–٢٠)" : "Sem 2 average grade (0–20)"}
              </Text>
              <Text fz={12} fw={600} className="tabular-nums">
                {sem2Grade.toFixed(1)}
              </Text>
            </Group>
            <Slider
              min={0}
              max={20}
              step={0.5}
              value={sem2Grade}
              onChange={setSem2Grade}
              label={(v) => v.toFixed(1)}
            />
          </Box>

          <Group grow gap="xs">
            <Box>
              <Text fz={12} fw={500} mb={4}>
                {isAr ? "الرسوم الدراسية" : "Tuition fees"}
              </Text>
              <SegmentedControl
                value={tuitionOk}
                onChange={setTuitionOk}
                data={[
                  { label: isAr ? "متأخرة" : "Overdue", value: "0" },
                  { label: isAr ? "مسدّدة" : "Up to date", value: "1" },
                ]}
              />
            </Box>
            <Box>
              <Text fz={12} fw={500} mb={4}>
                {isAr ? "مديونية مالية" : "Debtor"}
              </Text>
              <SegmentedControl
                value={debtor}
                onChange={setDebtor}
                data={[
                  { label: isAr ? "لا" : "No", value: "0" },
                  { label: isAr ? "نعم" : "Yes", value: "1" },
                ]}
              />
            </Box>
          </Group>

          {hasChanges && (
            <Group justify="flex-end">
              <Button
                variant="subtle"
                size="compact-xs"
                leftSection={<IconRotate size={13} />}
                onClick={reset}
              >
                {isAr ? "إعادة ضبط السيناريو" : "Reset scenario"}
              </Button>
            </Group>
          )}

          {loading && (
            <Text fz={12} c="var(--acadion-text-secondary)">
              {isAr ? "جارٍ إعادة حساب السيناريو..." : "Recalculating scenario..."}
            </Text>
          )}
          {error && (
            <Text fz={12} c="var(--acadion-risk-high-text)">
              {error}
            </Text>
          )}

          {result && (
            <Box
              p="sm"
              style={{
                borderRadius: 6,
                backgroundColor: "var(--acadion-canvas)",
                border: "1px solid var(--acadion-border)",
              }}
            >
              <Group justify="space-between" align="center">
                <Box>
                  <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "قبل التعديل" : "Before"}
                  </Text>
                  <Text fz={16} fw={600} className="tabular-nums">
                    {(result.before.dropout_probability * 100).toFixed(1)}%
                  </Text>
                </Box>

                <Badge
                  size="md"
                  variant="light"
                  styles={{
                    root: {
                      backgroundColor:
                        result.delta_points < 0
                          ? "var(--acadion-risk-low-bg)"
                          : result.delta_points > 0
                            ? "var(--acadion-risk-high-bg)"
                            : "var(--acadion-surface-subtle)",
                      color:
                        result.delta_points < 0
                          ? "var(--acadion-risk-low-text)"
                          : result.delta_points > 0
                            ? "var(--acadion-risk-high-text)"
                            : "var(--acadion-text-secondary)",
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                    },
                  }}
                >
                  {result.delta_points > 0 ? "+" : ""}
                  {result.delta_points.toFixed(1)} {isAr ? "نقطة" : "pts"}
                </Badge>

                <Box ta={isAr ? "left" : "right"}>
                  <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "بعد التعديل" : "After"}
                  </Text>
                  <Text fz={16} fw={600} className="tabular-nums">
                    {(result.after.dropout_probability * 100).toFixed(1)}%
                  </Text>
                </Box>
              </Group>

              <Divider my="xs" color="var(--acadion-border)" />
              <Group justify="space-between">
                <Text fz={12} c="var(--acadion-text-secondary)">
                  {isAr ? "مستوى الخطورة المتوقع" : "Simulated tier"}
                </Text>
                <RiskBadge level={result.after.risk_level} size="sm" />
              </Group>
            </Box>
          )}
        </Stack>
      </Collapse>
    </Card>
    </Box>
  );
}
