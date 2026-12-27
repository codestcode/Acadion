"use client";

import * as React from "react";
import { Box, Group, Skeleton, Stack, Text } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import { useReducedMotion } from "motion/react";
import { useI18n } from "@/components/providers";
import { AcadionLogoLoader } from "@/components/acadion/logo-loader";

interface InferenceThinkingCardProps {
  modelLabel: string;
  mode?: "single" | "compare" | "whatif";
  compact?: boolean;
}

export function InferenceThinkingCard({
  modelLabel,
  mode = "single",
  compact = false,
}: InferenceThinkingCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const steps = React.useMemo(() => {
    if (mode === "whatif") {
      return isAr
        ? [
            "تطبيق التعديلات الافتراضية على ملف الطالب",
            `إعادة التقييم باستخدام ${modelLabel}`,
            "حساب فرق احتمالية التسرب والتوصيات",
          ]
        : [
            "Applying scenario overrides to student profile",
            `Re-scoring with ${modelLabel}`,
            "Computing risk delta and advisor signals",
          ];
    }
    if (mode === "compare") {
      return isAr
        ? [
            "التحقق من ٣٦ سمة وتوليد ٦٢ مؤشراً",
            "تشغيل النماذج الأربعة بالتوازي",
            "حساب درجة توافق النماذج",
          ]
        : [
            "Validating 36 fields & engineering 62 features",
            "Running all 4 verified models in parallel",
            "Computing cross-model agreement summary",
          ];
    }
    return isAr
      ? [
          "التحقق من ٣٦ سمة وتوليد ٦٢ مؤشراً",
          `تشغيل الاستدلال عبر ${modelLabel}`,
          "استخراج عوامل الخطورة والتدخلات المقترحة",
        ]
      : [
          "Validating 36 fields & engineering 62 features",
          `Scoring dropout probability with ${modelLabel}`,
          "Extracting plain-language drivers & interventions",
        ];
  }, [mode, modelLabel, isAr]);

  const [activeStep, setActiveStep] = React.useState(0);

  React.useEffect(() => {
    if (prefersReducedMotion) return;
    setActiveStep(0);
    const id = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % steps.length);
    }, 650);
    return () => clearInterval(id);
  }, [steps.length, prefersReducedMotion]);

  if (compact) {
    return (
      <Box className="acadion-composer-orbit" data-active="true">
        <Box className="acadion-composer-orbit-inner" px={12} py={10}>
          <Group gap="xs" wrap="nowrap">
            <AcadionLogoLoader size="xs" />
            <Text fz={12} fw={600} c="var(--acadion-text)">
              {steps[activeStep]}
            </Text>
          </Group>
        </Box>
      </Box>
    );
  }

  return (
    <Box className="acadion-composer-orbit" data-active="true">
      <Box className="acadion-composer-orbit-inner" p="lg">
        <Stack gap="md">
          <Group justify="space-between" align="center">
            <Group gap="sm">
              <AcadionLogoLoader size="sm" />
              <Text fz={13.5} fw={700} c="var(--acadion-text)">
                {isAr ? "جارٍ تحليل ملف الطالب..." : "Analyzing student profile..."}
              </Text>
            </Group>
            <Text fz={11.5} ff="monospace" c="var(--acadion-text-secondary)">
              {modelLabel}
            </Text>
          </Group>

          <Stack gap={6}>
            {steps.map((step, idx) => {
              const done = !prefersReducedMotion && idx < activeStep;
              const current = prefersReducedMotion ? idx === 0 : idx === activeStep;
              return (
                <Group key={step} gap="xs" wrap="nowrap">
                  <Box
                    w={18}
                    h={18}
                    style={{
                      borderRadius: "50%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      backgroundColor: done
                        ? "var(--acadion-risk-low-bg)"
                        : current
                          ? "var(--acadion-surface-subtle)"
                          : "transparent",
                      border: done
                        ? "1px solid var(--acadion-risk-low)"
                        : current
                          ? "1px solid var(--acadion-primary)"
                          : "1px solid var(--acadion-border)",
                    }}
                  >
                    {done ? (
                      <IconCheck size={11} color="var(--acadion-risk-low)" />
                    ) : (
                      <Box
                        w={5}
                        h={5}
                        style={{
                          borderRadius: "50%",
                          backgroundColor: current
                            ? "var(--acadion-primary)"
                            : "var(--acadion-border)",
                        }}
                      />
                    )}
                  </Box>
                  <Text
                    fz={12}
                    fw={current ? 600 : 400}
                    c={current ? "var(--acadion-text)" : "var(--acadion-text-secondary)"}
                  >
                    {step}
                  </Text>
                </Group>
              );
            })}
          </Stack>

          <Skeleton height={86} radius="8px" />
          <Skeleton height={34} radius="6px" />
        </Stack>
      </Box>
    </Box>
  );
}
