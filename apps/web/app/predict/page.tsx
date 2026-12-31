"use client";

import * as React from "react";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  Grid,
  Group,
  Menu,
  Modal,
  NumberInput,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconBriefcase,
  IconCheck,
  IconChevronDown,
  IconCircleCheck,
  IconDeviceFloppy,
  IconGitCompare,
  IconInfoCircle,
  IconRotate,
  IconAdjustmentsHorizontal,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import {
  APPLICATION_MODE_LABELS,
  APPLICATION_MODE_LABELS_AR,
  COURSE_LABELS,
  COURSE_LABELS_AR,
  getModelDisplayName,
  getPredictEndpoint,
  isConfirmedModel,
  MARITAL_STATUS_LABELS,
  MARITAL_STATUS_LABELS_AR,
  MODEL_DISPLAY_NAMES,
  NATIONALITY_LABELS,
  NATIONALITY_LABELS_AR,
  PARENT_OCCUPATION_LABELS,
  PARENT_OCCUPATION_LABELS_AR,
  PARENT_QUALIFICATION_LABELS,
  PARENT_QUALIFICATION_LABELS_AR,
  PREVIOUS_QUALIFICATION_LABELS,
  PREVIOUS_QUALIFICATION_LABELS_AR,
  translateReason,
} from "@/lib/labels";
import { computePassRate, formatPct } from "@/lib/risk";
import {
  DEFAULT_STUDENT_FEATURES,
  PREDICT_STEPS,
  studentFeaturesSchema,
} from "@/lib/student-schema";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { RiskGauge } from "@/components/acadion/risk-gauge";
import { InferenceThinkingCard } from "@/components/acadion/inference-thinking-card";
import { InterventionTag } from "@/components/acadion/intervention-tag";
import { WhatIfPanel } from "@/components/features/what-if-panel";
import type {
  CompareModelsResponse,
  EnrichedPrediction,
  PaginatedStudents,
  PredictionMode,
  ServableModelKey,
  StudentFeatures,
} from "@/types/api";

const DRAFT_KEY = "acadion_predict_draft_v2";

function toSelectData(map: Record<number, string>): Array<{ value: string; label: string }> {
  return Object.entries(map).map(([k, label]) => ({ value: k, label }));
}

const COURSE_OPTIONS = toSelectData(COURSE_LABELS);
const COURSE_OPTIONS_AR = toSelectData(COURSE_LABELS_AR);
const MARITAL_OPTIONS = toSelectData(MARITAL_STATUS_LABELS);
const MARITAL_OPTIONS_AR = toSelectData(MARITAL_STATUS_LABELS_AR);
const NATIONALITY_OPTIONS = toSelectData(NATIONALITY_LABELS);
const NATIONALITY_OPTIONS_AR = toSelectData(NATIONALITY_LABELS_AR);
const APP_MODE_OPTIONS = toSelectData(APPLICATION_MODE_LABELS);
const APP_MODE_OPTIONS_AR = toSelectData(APPLICATION_MODE_LABELS_AR);
const PREV_QUAL_OPTIONS = toSelectData(PREVIOUS_QUALIFICATION_LABELS);
const PREV_QUAL_OPTIONS_AR = toSelectData(PREVIOUS_QUALIFICATION_LABELS_AR);
const PARENT_QUAL_OPTIONS = toSelectData(PARENT_QUALIFICATION_LABELS);
const PARENT_QUAL_OPTIONS_AR = toSelectData(PARENT_QUALIFICATION_LABELS_AR);
const PARENT_OCC_OPTIONS = toSelectData(PARENT_OCCUPATION_LABELS);
const PARENT_OCC_OPTIONS_AR = toSelectData(PARENT_OCCUPATION_LABELS_AR);

const EXAMPLE_PRESETS: Record<"low" | "medium" | "high", StudentFeatures> = {
  low: {
    ...DEFAULT_STUDENT_FEATURES,
    age_at_enrollment: 19,
    course: 9500,
    admission_grade: 152.0,
    previous_qualification_grade: 148.0,
    tuition_fees_up_to_date: 1,
    debtor: 0,
    scholarship_holder: 1,
    cu_1st_sem_enrolled: 6,
    cu_1st_sem_evaluations: 6,
    cu_1st_sem_approved: 6,
    cu_1st_sem_grade: 14.5,
    cu_2nd_sem_enrolled: 6,
    cu_2nd_sem_evaluations: 6,
    cu_2nd_sem_approved: 6,
    cu_2nd_sem_grade: 14.8,
  },
  medium: {
    ...DEFAULT_STUDENT_FEATURES,
    age_at_enrollment: 22,
    course: 9119,
    admission_grade: 126.0,
    previous_qualification_grade: 124.0,
    tuition_fees_up_to_date: 1,
    debtor: 0,
    scholarship_holder: 0,
    cu_1st_sem_enrolled: 6,
    cu_1st_sem_evaluations: 6,
    cu_1st_sem_approved: 4,
    cu_1st_sem_grade: 11.8,
    cu_2nd_sem_enrolled: 6,
    cu_2nd_sem_evaluations: 5,
    cu_2nd_sem_approved: 2,
    cu_2nd_sem_grade: 10.6,
  },
  high: {
    ...DEFAULT_STUDENT_FEATURES,
    age_at_enrollment: 27,
    course: 9147,
    admission_grade: 115.0,
    previous_qualification_grade: 112.0,
    tuition_fees_up_to_date: 0,
    debtor: 1,
    scholarship_holder: 0,
    cu_1st_sem_enrolled: 6,
    cu_1st_sem_evaluations: 5,
    cu_1st_sem_approved: 1,
    cu_1st_sem_grade: 10.0,
    cu_2nd_sem_enrolled: 6,
    cu_2nd_sem_evaluations: 3,
    cu_2nd_sem_approved: 0,
    cu_2nd_sem_grade: 0.0,
    cu_2nd_sem_without_evaluations: 2,
  },
};

const SECTION_ANCHORS = [
  { id: "section-demographics", label: "Demographics", stepIndex: 0 },
  { id: "section-admissions", label: "Admissions & Finance", stepIndex: 1 },
  { id: "section-semester", label: "Semester Performance", stepIndex: 2 },
  { id: "section-economic", label: "Economic Context", stepIndex: 3 },
];

export default function PredictStudentPage() {
  const { user } = useAuth();
  const { activeModel, setActiveModel, demoMode } = useUiPrefs();
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const predictionMode: PredictionMode = isConfirmedModel(activeModel)
    ? "confirmed_outcomes"
    : "all_students";

  const handleModeChange = (mode: PredictionMode) => {
    setPrediction(null);
    setComparison(null);
    if (mode === "confirmed_outcomes") {
      if (!isConfirmedModel(activeModel)) setActiveModel("confirmed_ensemble");
    } else {
      if (isConfirmedModel(activeModel)) setActiveModel("lightgbm");
    }
  };

  const [formMode, setFormMode] = React.useState<"quick" | "full">("quick");
  const [quickOutcomeScope, setQuickOutcomeScope] = React.useState<PredictionMode>("confirmed_outcomes");
  const [includeShap, setIncludeShap] = React.useState(true);
  const isAdmin = user?.role === "admin";

  const resolveQuickModel = (): ServableModelKey =>
    quickOutcomeScope === "confirmed_outcomes" ? "quick_confirmed_lightgbm" : "quick_lightgbm";
  const [prediction, setPrediction] = React.useState<EnrichedPrediction | null>(null);
  const [comparison, setComparison] = React.useState<CompareModelsResponse | null>(null);
  const [predicting, setPredicting] = React.useState(false);
  const [comparing, setComparing] = React.useState(false);
  const [whatIfOpen, setWhatIfOpen] = React.useState(false);
  const resultScrollRef = React.useRef<HTMLDivElement>(null);

  const [saveModalOpen, setSaveModalOpen] = React.useState(false);
  const [saveMode, setSaveMode] = React.useState<"new" | "existing">("new");
  const [newStudentName, setNewStudentName] = React.useState("");
  const [newStudentCode, setNewStudentCode] = React.useState("");
  const [newStudentEmail, setNewStudentEmail] = React.useState("");
  const [targetStudentId, setTargetStudentId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [openingCase, setOpeningCase] = React.useState(false);

  const form = useForm<StudentFeatures>({
    resolver: zodResolver(studentFeaturesSchema),
    defaultValues: DEFAULT_STUDENT_FEATURES,
    mode: "onBlur",
  });

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = studentFeaturesSchema.safeParse(JSON.parse(raw));
        if (parsed.success) form.reset(parsed.data);
      }
    } catch {
      // Ignore draft parse error
    }
  }, [form]);

  const watched = form.watch();
  React.useEffect(() => {
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(watched));
      } catch {
        // Ignore storage errors
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [watched]);

  const studentsQuery = useQuery<PaginatedStudents>({
    queryKey: ["predict-student-picker", demoMode],
    queryFn: () =>
      apiRequest<PaginatedStudents>(`/api/v1/students?is_demo=${demoMode}&page_size=100`),
    enabled: Boolean(user),
  });

  const canWrite = user?.role === "admin" || user?.role === "advisor";
  const errors = form.formState.errors;

  const sectionCompletion = React.useMemo(() => {
    return PREDICT_STEPS.map((s) => {
      const total = s.fields.length;
      const missingOrInvalid = s.fields.filter((f) => {
        const val = watched[f];
        return val === undefined || val === null || Number.isNaN(Number(val)) || Boolean(errors[f]);
      });
      return {
        total,
        completed: total - missingOrInvalid.length,
        isComplete: missingOrInvalid.length === 0,
        missing: missingOrInvalid,
      };
    });
  }, [watched, errors]);

  const allMissingFields = sectionCompletion.flatMap((s) => s.missing);
  const formBlockedReason = !canWrite
    ? "Read-only viewer role cannot run predictions."
    : allMissingFields.length > 0
      ? `Complete or fix: ${allMissingFields.slice(0, 4).join(", ")}${allMissingFields.length > 4 ? ` (+${allMissingFields.length - 4} more)` : ""}`
      : null;

  const loadPreset = (tier: "low" | "medium" | "high") => {
    form.reset(EXAMPLE_PRESETS[tier]);
    setPrediction(null);
    setComparison(null);
    notifications.show({
      title: "Example student loaded",
      message: `Populated form with a ${tier}-risk student profile.`,
      color: "cobalt",
    });
  };

  const runPrediction = async (values: StudentFeatures) => {
    setPredicting(true);
    setComparison(null);
    try {
      const targetModel: ServableModelKey = formMode === "quick" ? resolveQuickModel() : activeModel;
      const explainParam = includeShap && targetModel === "lightgbm" ? "true" : "false";
      const res = await apiRequest<EnrichedPrediction>(
        `${getPredictEndpoint(targetModel)}?explain=${explainParam}`,
        { method: "POST", body: values }
      );
      setPrediction(res);
      resultScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      notifications.show({
        title: isAr ? "تعذّر إجراء التقييم" : "Prediction failed",
        message: err instanceof ApiError ? err.message : isAr ? "حدث خطأ أثناء التقييم." : "Could not run inference.",
        color: "red",
      });
    } finally {
      setPredicting(false);
    }
  };

  const runCompare = async () => {
    const valid = await form.trigger();
    if (!valid) return;
    setComparing(true);
    try {
      const res = await apiRequest<CompareModelsResponse>("/api/v1/predict/compare", {
        method: "POST",
        body: form.getValues(),
      });
      setComparison(res);
      const activeRes = res.results.find((r) => r.model === activeModel) ?? res.results[0];
      if (activeRes) setPrediction(activeRes);
    } catch (err) {
      notifications.show({
        title: "Comparison failed",
        message: err instanceof ApiError ? err.message : "Could not compare models.",
        color: "red",
      });
    } finally {
      setComparing(false);
    }
  };

  const handleSavePrediction = async () => {
    if (!targetStudentId) return;
    setSaving(true);
    try {
      const targetModel: ServableModelKey = formMode === "quick" ? resolveQuickModel() : activeModel;
      const explainParam = includeShap && targetModel === "lightgbm" ? "true" : "false";
      const res = await apiRequest<EnrichedPrediction>(
        `${getPredictEndpoint(targetModel)}?save=true&student_id=${encodeURIComponent(targetStudentId)}&explain=${explainParam}`,
        { method: "POST", body: form.getValues() }
      );
      setPrediction(res);
      resultScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      window.scrollTo({ top: 0, behavior: "smooth" });
      setSaveModalOpen(false);
      notifications.show({
        title: "Prediction saved",
        message: "Added to the student's immutable risk history.",
        color: "green",
      });
    } catch (err) {
      notifications.show({
        title: "Save failed",
        message: err instanceof ApiError ? err.message : "Could not save prediction.",
        color: "red",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCase = async () => {
    if (!targetStudentId) {
      setSaveModalOpen(true);
      return;
    }
    setOpeningCase(true);
    try {
      await apiRequest("/api/v1/cases", {
        method: "POST",
        body: {
          student_id: targetStudentId,
          recommended_interventions: prediction?.interventions.map((i) => i.category) ?? [],
        },
      });
      notifications.show({
        title: "Case opened",
        message: "An advisor intervention case has been created.",
        color: "green",
      });
    } catch (err) {
      notifications.show({
        title: "Could not open case",
        message: err instanceof ApiError ? err.message : "Request failed.",
        color: "red",
      });
    } finally {
      setOpeningCase(false);
    }
  };

  const resetForm = () => {
    form.reset(DEFAULT_STUDENT_FEATURES);
    window.localStorage.removeItem(DRAFT_KEY);
    setPrediction(null);
    setComparison(null);
    setWhatIfOpen(false);
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sem1Pass = computePassRate(watched.cu_1st_sem_approved, watched.cu_1st_sem_enrolled);
  const sem2Pass = computePassRate(watched.cu_2nd_sem_approved, watched.cu_2nd_sem_enrolled);
  const studentSelectData = (studentsQuery.data?.items ?? []).map((s) => ({
    value: s.id,
    label: `${s.full_name ? `${s.full_name} · ` : ""}${s.external_student_id} — ${COURSE_LABELS[s.course] ?? `Course ${s.course}`}`,
  }));

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "تقييم طالب" : "Predict Student"}
        description={
          isAr
            ? "قيّم احتمال ترك الدراسة لطالب واحد، استعرض أبرز العوامل، وجرّب سيناريوهات الدعم."
            : "Score an individual first-year student, inspect key risk drivers, compare all four models, and simulate interventions."
        }
        action={
          <Menu position="bottom-end" width={220}>
            <Menu.Target>
              <Button variant="default" rightSection={<IconChevronDown size={14} />}>
                {isAr ? "تحميل مثال طالب" : "Load example student"}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{isAr ? "ملفات جاهزة" : "Preset profiles"}</Menu.Label>
              <Menu.Item onClick={() => loadPreset("high")}>
                {isAr ? "طالب — خطر مرتفع" : "High-risk student"}
              </Menu.Item>
              <Menu.Item onClick={() => loadPreset("medium")}>
                {isAr ? "طالب — خطر متوسط" : "Medium-risk student"}
              </Menu.Item>
              <Menu.Item onClick={() => loadPreset("low")}>
                {isAr ? "طالب — خطر منخفض" : "Low-risk student"}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        }
      />

      {!canWrite && (
        <Alert
          color="yellow"
          variant="light"
          icon={<IconAlertTriangle size={16} />}
          mb="md"
        >
          You are signed in with a read-only viewer role. Running predictions requires an advisor or
          administrator account.
        </Alert>
      )}

      <Grid gutter="md" align="flex-start">
        {/* Left Column (8/12 on 1440, 7/12 on 1024): Prediction Mode + Section Navigator + 4 Scrolling Section Cards + Sticky Action Bar */}
        <Grid.Col span={{ base: 12, md: 7, lg: 8 }}>
          <form onSubmit={form.handleSubmit(runPrediction)}>
            <Stack gap="md">
              {/* Unified Non-Technical Model & Mode Picker */}
              <Card p="md">
                <Stack gap="md">
                  <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Box>
                      <Text fz={12} fw={700} tt="uppercase" c="var(--acadion-text-secondary)">
                        {isAr ? "اختر نوع التقييم" : "Choose Prediction Focus"}
                      </Text>
                      <Text fz={12.5} c="var(--acadion-text-secondary)">
                        {isAr
                          ? "اختر بين أعلى دقة للتخرج أو الفحص الشامل لجميع الطلاب المسجلين."
                          : "Pick our highest-accuracy graduation forecast or our broad check for every enrolled student."}
                      </Text>
                    </Box>
                    <Button
                      component={Link}
                      href="/docs/models"
                      variant="subtle"
                      size="compact-xs"
                      leftSection={<IconInfoCircle size={14} />}
                    >
                      {isAr ? "كيف تعمل النماذج؟" : "How models work"}
                    </Button>
                  </Group>

                  {/* Two Primary Models Side by Side First: Graduation Forecast (Confirmed Ensemble) + All-Students Early Check (LightGBM) */}
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                    {(() => {
                      const isGradSelected =
                        formMode === "quick"
                          ? quickOutcomeScope === "confirmed_outcomes"
                          : predictionMode === "confirmed_outcomes";
                      const gradKey: ServableModelKey =
                        formMode === "quick" ? "quick_confirmed_lightgbm" : "confirmed_lightgbm";
                      const allKey: ServableModelKey =
                        formMode === "quick" ? "quick_lightgbm" : "lightgbm";

                      return (
                        <>
                          <Box
                            p="sm"
                            style={{
                              borderRadius: 12,
                              border: isGradSelected
                                ? "1.5px solid var(--acadion-primary)"
                                : "1px solid var(--acadion-border)",
                              backgroundColor: isGradSelected
                                ? "var(--acadion-primary-subtle)"
                                : "var(--acadion-canvas)",
                              transition: "border-color 160ms ease, background-color 160ms ease",
                            }}
                          >
                            <UnstyledButton
                              w="100%"
                              type="button"
                              onClick={() => {
                                setQuickOutcomeScope("confirmed_outcomes");
                                handleModeChange("confirmed_outcomes");
                                setActiveModel("confirmed_lightgbm");
                              }}
                            >
                              <Group justify="space-between" align="center" mb={4}>
                                <Text fz={14} fw={700} c="var(--acadion-text)">
                                  {getModelDisplayName(gradKey, locale)}
                                </Text>
                                <Badge size="xs" variant="light" color="teal">
                                  {formMode === "quick" ? "92.8%" : "93.7%"}
                                </Badge>
                              </Group>
                              <Text fz={12} c="var(--acadion-text-secondary)" lh={1.45}>
                                {isAr
                                  ? "الأعلى دقة — يميّز بين احتمال التخرج واحتمال ترك الدراسة."
                                  : "Highest accuracy — predicts whether a student will graduate or drop out."}
                              </Text>
                            </UnstyledButton>
                            <Group justify="space-between" align="center" mt={8}>
                              <Badge size="xs" variant="dot" color="teal">
                                {isAr ? "مُوصى به" : "Recommended"}
                              </Badge>
                              <Button
                                component={Link}
                                href={`/docs/models#${gradKey}`}
                                variant="subtle"
                                size="compact-xs"
                                px={4}
                              >
                                {isAr ? "شرح النموذج" : "Details"}
                              </Button>
                            </Group>
                          </Box>

                          <Box
                            p="sm"
                            style={{
                              borderRadius: 12,
                              border: !isGradSelected
                                ? "1.5px solid var(--acadion-primary)"
                                : "1px solid var(--acadion-border)",
                              backgroundColor: !isGradSelected
                                ? "var(--acadion-primary-subtle)"
                                : "var(--acadion-canvas)",
                              transition: "border-color 160ms ease, background-color 160ms ease",
                            }}
                          >
                            <UnstyledButton
                              w="100%"
                              type="button"
                              onClick={() => {
                                setQuickOutcomeScope("all_students");
                                handleModeChange("all_students");
                                setActiveModel("lightgbm");
                              }}
                            >
                              <Group justify="space-between" align="center" mb={4}>
                                <Text fz={14} fw={700} c="var(--acadion-text)">
                                  {getModelDisplayName(allKey, locale)}
                                </Text>
                                <Badge size="xs" variant="light" color="cobalt">
                                  {formMode === "quick" ? "88.6%" : "89.5%"}
                                </Badge>
                              </Group>
                              <Text fz={12} c="var(--acadion-text-secondary)" lh={1.45}>
                                {isAr
                                  ? "سريع وشامل — يغطي جميع طلاب السنة الأولى المسجلين حالياً."
                                  : "Fast & broad — covers every enrolled first-year student mid-journey."}
                              </Text>
                            </UnstyledButton>
                            <Group justify="space-between" align="center" mt={8}>
                              <Badge size="xs" variant="dot" color="blue">
                                {isAr ? "تغطية كاملة" : "Full cohort"}
                              </Badge>
                              <Button
                                component={Link}
                                href={`/docs/models#${allKey}`}
                                variant="subtle"
                                size="compact-xs"
                                px={4}
                              >
                                {isAr ? "شرح النموذج" : "Details"}
                              </Button>
                            </Group>
                          </Box>
                        </>
                      );
                    })()}
                  </SimpleGrid>

                  <Divider color="var(--acadion-border)" />

                  {/* Quick (15 fields) vs Full (36 fields) */}
                  <Box>
                    <Text fz={11.5} fw={600} c="var(--acadion-text-secondary)" mb={4}>
                      {isAr ? "عدد الحقول (تُحفظ بياناتك عند التبديل)" : "Form length (keeps typed values)"}
                    </Text>
                    <SegmentedControl
                      fullWidth
                      size="sm"
                      value={formMode}
                      onChange={(v) => {
                        setFormMode(v as "quick" | "full");
                        setPrediction(null);
                        setComparison(null);
                      }}
                      styles={{
                        label: {
                          whiteSpace: "normal",
                          lineHeight: 1.35,
                          paddingBlock: 6,
                        },
                      }}
                      data={[
                        {
                          value: "quick",
                          label: isAr ? "سريع — ١٥ حقلاً (مُوصى به)" : "Quick — 15 fields (Recommended)",
                        },
                        {
                          value: "full",
                          label: isAr ? "كامل — ٣٦ حقلاً" : "Full — 36 fields",
                        },
                      ]}
                    />
                  </Box>
                </Stack>
              </Card>

              {/* Quick Mode — 15 Highest-Impact Fields */}
              {formMode === "quick" && (
                <Card p="lg">
                  <Stack gap="md">
                    <Box>
                      <Title order={2}>
                        {isAr ? "بيانات التقييم السريع (أهم ١٥ مؤشراً)" : "Quick Assessment (Top 15 Fields)"}
                      </Title>
                      <Text fz={13} c="var(--acadion-text-secondary)">
                        {isAr
                          ? "أهم المؤشرات الأكاديمية والمالية المختارة عبر SHAP وأهمية التبديل — دقيقة وسريعة للإدخال."
                          : "The 15 highest-impact academic, program, and financial fields selected via Permutation + SHAP."}
                      </Text>
                    </Box>

                    <Text fz={12} fw={700} tt="uppercase" c="var(--acadion-text-secondary)">
                      {isAr ? "١. التقدم الدراسي (الفصل الأول والثاني)" : "1. Academic Progress (Semesters 1 & 2)"}
                    </Text>
                    <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="md">
                      <Controller
                        control={form.control}
                        name="cu_2nd_sem_enrolled"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "المقررات المسجلة (ف٢)" : "2nd sem enrolled"}
                            description={isAr ? "عدد المقررات المسجلة" : "Units enrolled"}
                            min={0}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_2nd_sem_approved"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "المقررات المجتازة (ف٢)" : "2nd sem approved"}
                            description={isAr ? "أهم مؤشر في النموذج" : "Passed units (top driver)"}
                            min={0}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_2nd_sem_grade"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "متوسط درجات (ف٢)" : "2nd sem average grade"}
                            description={isAr ? "من ٠ إلى ٢٠" : "Scale 0–20"}
                            min={0}
                            max={20}
                            step={0.1}
                            decimalScale={1}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_2nd_sem_evaluations"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "الاختبارات المقدّمة (ف٢)" : "2nd sem evaluations"}
                            description={isAr ? "عدد التقييمات" : "Exams taken"}
                            min={0}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_1st_sem_enrolled"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "المقررات المسجلة (ف١)" : "1st sem enrolled"}
                            description={isAr ? "عدد المقررات" : "Units enrolled"}
                            min={0}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_1st_sem_approved"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "المقررات المجتازة (ف١)" : "1st sem approved"}
                            description={isAr ? "المواد الناجح فيها" : "Passed units"}
                            min={0}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="cu_1st_sem_grade"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "متوسط درجات (ف١)" : "1st sem average grade"}
                            description={isAr ? "من ٠ إلى ٢٠" : "Scale 0–20"}
                            min={0}
                            max={20}
                            step={0.1}
                            decimalScale={1}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                    </SimpleGrid>

                    <Divider color="var(--acadion-border)" />
                    <Text fz={12} fw={700} tt="uppercase" c="var(--acadion-text-secondary)">
                      {isAr ? "٢. التخصص والقبول والوضع المالي" : "2. Program, Admission & Financial Standing"}
                    </Text>
                    <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="md">
                      <Controller
                        control={form.control}
                        name="course"
                        render={({ field }) => (
                          <Select
                            label={isAr ? "التخصص الدراسي" : "Degree program"}
                            searchable
                            allowDeselect={false}
                            data={isAr ? COURSE_OPTIONS_AR : COURSE_OPTIONS}
                            value={String(field.value)}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="age_at_enrollment"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "العمر عند الالتحاق" : "Age at enrollment"}
                            description={isAr ? "بالسنوات (١٥–١٠٠)" : "Years (15–100)"}
                            min={15}
                            max={100}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="admission_grade"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "درجة القبول" : "Admission grade"}
                            description={isAr ? "من ٠ إلى ٢٠٠" : "Scale 0–200"}
                            min={0}
                            max={200}
                            step={0.5}
                            decimalScale={1}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="tuition_fees_up_to_date"
                        render={({ field }) => (
                          <Box>
                            <Text fz={12} fw={600} mb={4}>
                              {isAr ? "حالة سداد الرسوم" : "Tuition up to date"}
                            </Text>
                            <SegmentedControl
                              fullWidth
                              value={String(field.value)}
                              onChange={(v) => field.onChange(Number(v))}
                              data={[
                                { label: isAr ? "متأخرة" : "Overdue", value: "0" },
                                { label: isAr ? "مسدّدة" : "Up to date", value: "1" },
                              ]}
                            />
                          </Box>
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="debtor"
                        render={({ field }) => (
                          <Box>
                            <Text fz={12} fw={600} mb={4}>
                              {isAr ? "عليه مديونية مالية" : "Debtor status"}
                            </Text>
                            <SegmentedControl
                              fullWidth
                              value={String(field.value)}
                              onChange={(v) => field.onChange(Number(v))}
                              data={[
                                { label: isAr ? "لا" : "No", value: "0" },
                                { label: isAr ? "نعم" : "Yes", value: "1" },
                              ]}
                            />
                          </Box>
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="fathers_occupation"
                        render={({ field }) => (
                          <Select
                            label={isAr ? "مهنة الأب" : "Father's occupation"}
                            searchable
                            allowDeselect={false}
                            data={isAr ? PARENT_OCC_OPTIONS_AR : PARENT_OCC_OPTIONS}
                            value={String(field.value)}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="mothers_occupation"
                        render={({ field }) => (
                          <Select
                            label={isAr ? "مهنة الأم" : "Mother's occupation"}
                            searchable
                            allowDeselect={false}
                            data={isAr ? PARENT_OCC_OPTIONS_AR : PARENT_OCC_OPTIONS}
                            value={String(field.value)}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                      <Controller
                        control={form.control}
                        name="unemployment_rate"
                        render={({ field }) => (
                          <NumberInput
                            label={isAr ? "معدل البطالة (%)" : "Unemployment rate (%)"}
                            description={isAr ? "السياق الاقتصادي" : "Macroeconomic context"}
                            step={0.1}
                            decimalScale={1}
                            value={field.value}
                            onChange={(v) => field.onChange(Number(v))}
                          />
                        )}
                      />
                    </SimpleGrid>
                  </Stack>
                </Card>
              )}

              {formMode === "full" && (
              <>
              {/* Section Navigator (Full labels, single row at 1440, zero truncation) */}
              <Paper
                withBorder
                p={8}
                style={{
                  backgroundColor: "var(--acadion-surface)",
                  borderColor: "var(--acadion-border)",
                }}
              >
                <Group gap={6} wrap="wrap">
                  {SECTION_ANCHORS.map((sec) => {
                    const status = sectionCompletion[sec.stepIndex];
                    const arLabel =
                      sec.stepIndex === 0
                        ? "البيانات الشخصية والخلفية"
                        : sec.stepIndex === 1
                          ? "القبول والوضع المالي"
                          : sec.stepIndex === 2
                            ? "أداء الفصل الأول والثاني"
                            : "السياق الاقتصادي";
                    return (
                      <UnstyledButton
                        key={sec.id}
                        type="button"
                        onClick={() => scrollToSection(sec.id)}
                        px={10}
                        py={5}
                        style={{
                          borderRadius: 6,
                          border: "1px solid var(--acadion-border)",
                          backgroundColor: "var(--acadion-canvas)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <IconCircleCheck
                          size={14}
                          stroke={1.8}
                          color={
                            status?.isComplete
                              ? "var(--acadion-risk-low)"
                              : "var(--acadion-text-secondary)"
                          }
                        />
                        <Text fz={12} fw={500} c="var(--acadion-text)">
                          {isAr ? arLabel : sec.label}
                        </Text>
                        <Text fz={11} c="var(--acadion-text-secondary)" className="tabular-nums">
                          {status?.completed}/{status?.total}
                        </Text>
                      </UnstyledButton>
                    );
                  })}
                </Group>
              </Paper>

              {/* Section 1: Demographics & Background */}
              <Card id="section-demographics" style={{ scrollMarginTop: 72 }}>
                <Group justify="space-between" align="flex-start" mb="md">
                  <Box>
                    <Title order={2}>
                      {isAr ? "البيانات الشخصية والخلفية" : "Demographics & Background"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "ملف تسجيل الطالب، الإقامة، والخلفية التعليمية للأسرة."
                        : "Student enrollment profile, residency status, and family educational context."}
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[0]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[0]?.completed}/{sectionCompletion[0]?.total}{" "}
                    {isAr ? "مكتمل" : "complete"}
                  </Badge>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="age_at_enrollment"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "العمر عند الالتحاق" : "Age at enrollment"}
                        description={isAr ? "بالسنوات (١٥–١٠٠)" : "Years (15–100)"}
                        min={15}
                        max={100}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.age_at_enrollment?.message}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="marital_status"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "الحالة الاجتماعية" : "Marital status"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? MARITAL_OPTIONS_AR : MARITAL_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="nationality"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "الجنسية" : "Nationality"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? NATIONALITY_OPTIONS_AR : NATIONALITY_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="gender"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "النوع" : "Gender"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "أنثى" : "Female", value: "0" },
                            { label: isAr ? "ذكر" : "Male", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="displaced"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "مغترب عن مدينته" : "Displaced from home city"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "لا" : "No", value: "0" },
                            { label: isAr ? "نعم" : "Yes", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="educational_special_needs"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "احتياجات تعليمية خاصة" : "Special needs"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "لا" : "No", value: "0" },
                            { label: isAr ? "نعم" : "Yes", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="international"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "طالب دولي" : "International student"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "لا" : "No", value: "0" },
                            { label: isAr ? "نعم" : "Yes", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="mothers_qualification"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "المستوى التعليمي للأم" : "Mother's education"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? PARENT_QUAL_OPTIONS_AR : PARENT_QUAL_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="fathers_qualification"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "المستوى التعليمي للأب" : "Father's education"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? PARENT_QUAL_OPTIONS_AR : PARENT_QUAL_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="mothers_occupation"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "مهنة الأم" : "Mother's occupation"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? PARENT_OCC_OPTIONS_AR : PARENT_OCC_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="fathers_occupation"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "مهنة الأب" : "Father's occupation"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? PARENT_OCC_OPTIONS_AR : PARENT_OCC_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                </SimpleGrid>
              </Card>

              {/* Section 2: Admissions & Finance */}
              <Card id="section-admissions" style={{ scrollMarginTop: 72 }}>
                <Group justify="space-between" align="flex-start" mb="md">
                  <Box>
                    <Title order={2}>
                      {isAr ? "القبول والوضع المالي" : "Admissions & Finance"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "التخصص الدراسي، مؤهلات القبول، حالة الرسوم الدراسية، والمنحة."
                        : "Degree program, entry qualifications, tuition standing, and scholarship support."}
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[1]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[1]?.completed}/{sectionCompletion[1]?.total}{" "}
                    {isAr ? "مكتمل" : "complete"}
                  </Badge>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="course"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "التخصص الدراسي" : "Course / Major"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? COURSE_OPTIONS_AR : COURSE_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="application_mode"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "طريقة التقديم" : "Application mode"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? APP_MODE_OPTIONS_AR : APP_MODE_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="previous_qualification"
                    render={({ field }) => (
                      <Select
                        label={isAr ? "المؤهل السابق" : "Previous qualification"}
                        searchable
                        allowDeselect={false}
                        data={isAr ? PREV_QUAL_OPTIONS_AR : PREV_QUAL_OPTIONS}
                        value={String(field.value)}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="application_order"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "ترتيب الرغبة عند التقديم" : "Application order"}
                        description={isAr ? "ترتيب الرغبة (٠–٩)" : "Preference rank (0–9)"}
                        min={0}
                        max={9}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.application_order?.message}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="previous_qualification_grade"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "درجة المؤهل السابق" : "Previous qualification grade"}
                        description={isAr ? "المقياس من ٠ إلى ٢٠٠" : "Scale 0–200"}
                        min={0}
                        max={200}
                        step={0.5}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.previous_qualification_grade?.message}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="admission_grade"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "درجة القبول الجامعي" : "Admission grade"}
                        description={isAr ? "المقياس من ٠ إلى ٢٠٠" : "Scale 0–200"}
                        min={0}
                        max={200}
                        step={0.5}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.admission_grade?.message}
                      />
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="daytime_evening_attendance"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "نظام الدوام" : "Attendance schedule"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "مسائي" : "Evening", value: "0" },
                            { label: isAr ? "صباحي" : "Daytime", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="tuition_fees_up_to_date"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "حالة سداد الرسوم" : "Tuition up to date"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "متأخرة" : "Overdue", value: "0" },
                            { label: isAr ? "مسدّدة" : "Up to date", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="debtor"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "عليه مديونية مالية" : "Debtor status"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "لا" : "No", value: "0" },
                            { label: isAr ? "نعم" : "Yes", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="scholarship_holder"
                    render={({ field }) => (
                      <Box>
                        <Text fz={12} fw={500} mb={4}>
                          {isAr ? "حاصل على منحة دراسية" : "Scholarship holder"}
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: isAr ? "لا" : "No", value: "0" },
                            { label: isAr ? "نعم" : "Yes", value: "1" },
                          ]}
                        />
                      </Box>
                    )}
                  />
                </SimpleGrid>
              </Card>

              {/* Section 3: Semester Performance */}
              <Card id="section-semester" style={{ scrollMarginTop: 72 }}>
                <Group justify="space-between" align="flex-start" mb="md">
                  <Box>
                    <Title order={2}>
                      {isAr ? "أداء الفصل الأول والثاني" : "Semester Performance"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "المقررات المسجلة والمجتازة والاختبارات ومتوسط الدرجات خلال السنة الأولى."
                        : "First- and second-semester curricular units, evaluations, and average grades."}
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[2]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[2]?.completed}/{sectionCompletion[2]?.total}{" "}
                    {isAr ? "مكتمل" : "complete"}
                  </Badge>
                </Group>

                <Group justify="space-between" mb="xs">
                  <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "الفصل الدراسي الأول" : "1st Semester"}
                  </Text>
                  <Text fz={12} fw={500} c="var(--acadion-text-secondary)" className="tabular-nums">
                    {isAr ? "نسبة النجاح:" : "Pass rate:"} {formatPct(sem1Pass, 1)}
                  </Text>
                </Group>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md" mb="md">
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_enrolled"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "المقررات المسجلة (ف١)" : "1st sem enrolled"}
                        description={isAr ? "عدد المقررات" : "Units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_1st_sem_enrolled?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_approved"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "المقررات المجتازة (ف١)" : "1st sem approved"}
                        description={isAr ? "المواد الناجح فيها" : "Passed units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_1st_sem_approved?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_grade"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "متوسط الدرجات (ف١)" : "1st sem average grade"}
                        description={isAr ? "من ٠ إلى ٢٠" : "Scale 0–20"}
                        min={0}
                        max={20}
                        step={0.1}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_1st_sem_grade?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_evaluations"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "التقييمات والاختبارات (ف١)" : "1st sem evaluations"}
                        description={isAr ? "عدد الاختبارات المقدَّمة" : "Exams taken (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_credited"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "مقررات معادلة (ف١)" : "1st sem credited"}
                        description={isAr ? "ساعات محوّلة" : "Transfer credits (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_without_evaluations"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "مقررات بدون تقييم (ف١)" : "1st sem without evaluations"}
                        description={isAr ? "مواد لم يُمتحن فيها" : "Unexamined units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                </SimpleGrid>

                <Divider my="md" color="var(--acadion-border)" />

                <Group justify="space-between" mb="xs">
                  <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                    {isAr ? "الفصل الدراسي الثاني" : "2nd Semester"}
                  </Text>
                  <Text fz={12} fw={500} c="var(--acadion-text-secondary)" className="tabular-nums">
                    {isAr ? "نسبة النجاح:" : "Pass rate:"} {formatPct(sem2Pass, 1)}
                  </Text>
                </Group>
                <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_enrolled"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "المقررات المسجلة (ف٢)" : "2nd sem enrolled"}
                        description={isAr ? "عدد المقررات" : "Units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_2nd_sem_enrolled?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_approved"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "المقررات المجتازة (ف٢)" : "2nd sem approved"}
                        description={isAr ? "المواد الناجح فيها" : "Passed units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_2nd_sem_approved?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_grade"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "متوسط الدرجات (ف٢)" : "2nd sem average grade"}
                        description={isAr ? "من ٠ إلى ٢٠" : "Scale 0–20"}
                        min={0}
                        max={20}
                        step={0.1}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                        onBlur={field.onBlur}
                        error={errors.cu_2nd_sem_grade?.message}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_evaluations"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "التقييمات والاختبارات (ف٢)" : "2nd sem evaluations"}
                        description={isAr ? "عدد الاختبارات المقدَّمة" : "Exams taken (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_credited"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "مقررات معادلة (ف٢)" : "2nd sem credited"}
                        description={isAr ? "ساعات محوّلة" : "Transfer credits (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_without_evaluations"
                    render={({ field }) => (
                      <NumberInput
                        label={isAr ? "مقررات بدون تقييم (ف٢)" : "2nd sem without evaluations"}
                        description={isAr ? "مواد لم يُمتحن فيها" : "Unexamined units (0+)"}
                        min={0}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                </SimpleGrid>
              </Card>

              {/* Section 4: Economic Context */}
              <Card id="section-economic" style={{ scrollMarginTop: 72 }}>
                <Group justify="space-between" align="flex-start" mb="md">
                  <Box>
                    <Title order={2}>
                      {isAr ? "السياق الاقتصادي" : "Economic Context"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {isAr
                        ? "المؤشرات الاقتصادية عند الالتحاق، مُعبأة مسبقاً بقيم مرجعية."
                        : "Macroeconomic indicators at enrollment, prefilled with UCI cohort baselines."}
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[3]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[3]?.completed}/{sectionCompletion[3]?.total}{" "}
                    {isAr ? "مكتمل" : "complete"}
                  </Badge>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="unemployment_rate"
                    render={({ field }) => (
                      <NumberInput
                        label={
                          <Group gap={6} display="inline-flex">
                            <span>{isAr ? "معدل البطالة" : "Unemployment rate"}</span>
                            <Badge size="xs" variant="light" color="gray">
                              {isAr ? "افتراضي" : "default"}
                            </Badge>
                          </Group>
                        }
                        description={isAr ? "النسبة المئوية (%)" : "Percentage (%)"}
                        step={0.1}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="inflation_rate"
                    render={({ field }) => (
                      <NumberInput
                        label={
                          <Group gap={6} display="inline-flex">
                            <span>{isAr ? "معدل التضخم" : "Inflation rate"}</span>
                            <Badge size="xs" variant="light" color="gray">
                              {isAr ? "افتراضي" : "default"}
                            </Badge>
                          </Group>
                        }
                        description={isAr ? "النسبة المئوية (%)" : "Percentage (%)"}
                        step={0.1}
                        decimalScale={1}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="gdp"
                    render={({ field }) => (
                      <NumberInput
                        label={
                          <Group gap={6} display="inline-flex">
                            <span>{isAr ? "نمو الناتج المحلي" : "GDP growth"}</span>
                            <Badge size="xs" variant="light" color="gray">
                              {isAr ? "افتراضي" : "default"}
                            </Badge>
                          </Group>
                        }
                        description={isAr ? "المؤشر السنوي" : "Annual index"}
                        step={0.01}
                        decimalScale={2}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                </SimpleGrid>
              </Card>
              </>
              )}

              {/* Sticky Bottom Action Bar inside Form Column */}
              <Paper
                withBorder
                p="sm"
                shadow="sm"
                style={{
                  position: "sticky",
                  bottom: 12,
                  zIndex: 20,
                  backgroundColor: "var(--acadion-surface)",
                  borderColor: "var(--acadion-border)",
                }}
              >
                <Group justify="space-between" wrap="wrap" gap="sm">
                  <Group gap="sm">
                    <Button
                      type="button"
                      variant="subtle"
                      leftSection={<IconRotate size={15} />}
                      onClick={resetForm}
                      styles={{ root: { color: "var(--acadion-text-secondary)" } }}
                    >
                      {isAr ? "إعادة تعيين" : "Reset"}
                    </Button>
                    {activeModel === "lightgbm" && (
                      <Checkbox
                        size="xs"
                        label={isAr ? "تضمين مساهمات SHAP" : "Include SHAP contributions"}
                        checked={includeShap}
                        onChange={(e) => setIncludeShap(e.currentTarget.checked)}
                      />
                    )}
                  </Group>

                  <Group gap="xs">
                    {isAdmin && formMode === "full" && (
                    <Tooltip label={formBlockedReason ?? ""} disabled={!formBlockedReason}>
                      <span>
                        <Button
                          type="button"
                          variant="default"
                          leftSection={<IconGitCompare size={15} />}
                          loading={comparing}
                          disabled={Boolean(formBlockedReason)}
                          onClick={runCompare}
                        >
                          {isAr ? "مقارنة ٤ نماذج" : "Compare 4 models"}
                        </Button>
                      </span>
                    </Tooltip>
                    )}

                    <Tooltip label={formBlockedReason ?? ""} disabled={!formBlockedReason}>
                      <span>
                        <Button
                          type="submit"
                          loading={predicting}
                          disabled={Boolean(formBlockedReason)}
                        >
                          {formMode === "quick"
                            ? isAr
                              ? "حساب التقدير السريع"
                              : "Run Quick estimate"
                            : isAr
                              ? "تقدير احتمال ترك الدراسة"
                              : "Predict risk"}
                        </Button>
                      </span>
                    </Tooltip>
                  </Group>
                </Group>
              </Paper>
            </Stack>
          </form>
        </Grid.Col>

        {/* Right Column (4/12 on 1440, 5/12 on 1024): Full-Height Sticky Result Panel (never clips data) */}
        <Grid.Col span={{ base: 12, md: 5, lg: 4 }}>
          <Stack
            ref={resultScrollRef}
            gap="md"
            style={{
              position: "sticky",
              top: 72,
            }}
          >
            {/* State 1: Loading (BoardUI composer-loader orbiting light + agent-thinking status) */}
            {predicting || comparing ? (
              <InferenceThinkingCard
                modelLabel={MODEL_DISPLAY_NAMES[activeModel]}
                mode={comparing ? "compare" : "single"}
              />
            ) : !prediction ? (
              /* State 2: Empty (NO gauge, NO percentage) */
              <Paper
                p="lg"
                style={{
                  borderRadius: 8,
                  border: "1px dashed var(--acadion-border)",
                  backgroundColor: "var(--acadion-surface)",
                }}
              >
                <Stack gap="md">
                  <Box>
                    <Title order={2} fz={16}>
                      {isAr ? "لا يوجد تقييم بعد" : "No prediction yet"}
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)" mt={4}>
                      {isAr
                        ? "أكمل بيانات الطالب واضغط على تقدير احتمال ترك الدراسة لعرض النتيجة والتوصيات."
                        : "Complete the student profile on the left and select Predict risk to compute dropout probability and advisor actions."}
                    </Text>
                  </Box>

                  <Divider color="var(--acadion-border)" />

                  <Stack gap="xs">
                    <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                      {isAr ? "قائمة تحقق الأقسام" : "Section checklist"}
                    </Text>
                    {SECTION_ANCHORS.map((sec) => {
                      const status = sectionCompletion[sec.stepIndex];
                      const arLabel =
                        sec.stepIndex === 0
                          ? "البيانات الشخصية والخلفية"
                          : sec.stepIndex === 1
                            ? "القبول والوضع المالي"
                            : sec.stepIndex === 2
                              ? "أداء الفصل الأول والثاني"
                              : "السياق الاقتصادي";
                      return (
                        <Group key={sec.id} justify="space-between">
                          <Group gap={8}>
                            <IconCheck
                              size={15}
                              color={
                                status?.isComplete
                                  ? "var(--acadion-risk-low)"
                                  : "var(--acadion-text-secondary)"
                              }
                            />
                            <Text fz={13} c="var(--acadion-text)">
                              {isAr ? arLabel : sec.label}
                            </Text>
                          </Group>
                          <Text fz={12} c="var(--acadion-text-secondary)" className="tabular-nums">
                            {status?.completed}/{status?.total}
                          </Text>
                        </Group>
                      );
                    })}
                  </Stack>
                </Stack>
              </Paper>
            ) : (
              /* State 3: Result */
              <Card>
                <Stack gap="md">
                  <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Group gap="xs">
                      <RiskBadge level={prediction.risk_level} size="md" />
                      <Badge
                        size="md"
                        variant="light"
                        color={prediction.predicted_class === 1 ? "red" : "green"}
                      >
                        {isAr
                          ? prediction.predicted_label === "Dropout"
                            ? "معرّض لترك الدراسة"
                            : prediction.predicted_label === "Graduate"
                              ? "مرشّح للتخرج"
                              : "مستمر في الدراسة"
                          : prediction.predicted_label}
                      </Badge>
                    </Group>
                    <Group gap="xs">
                      <Badge
                        size="sm"
                        variant="light"
                        color={
                          prediction.model === "quick_lightgbm" ||
                          prediction.model === "quick_confirmed_lightgbm"
                            ? "teal"
                            : "cobalt"
                        }
                      >
                        {prediction.model === "quick_lightgbm" ||
                        prediction.model === "quick_confirmed_lightgbm"
                          ? isAr
                            ? "تقدير سريع (١٥ حقلاً)"
                            : "Quick estimate"
                          : isAr
                            ? "تنبؤ كامل (٣٦ حقلاً)"
                            : "Full prediction"}
                      </Badge>
                      {isAdmin && (
                        <Button
                          component={Link}
                          href={`/docs/models#${prediction.model}`}
                          variant="subtle"
                          size="compact-xs"
                          px={4}
                        >
                          {getModelDisplayName(prediction.model, locale)}
                        </Button>
                      )}
                    </Group>
                  </Group>

                  <Box style={{ display: "flex", justifyContent: "center" }} py={4}>
                    <RiskGauge
                      probability={prediction.dropout_probability}
                      riskLevel={prediction.risk_level}
                      size="lg"
                    />
                  </Box>

                  <SimpleGrid
                    cols={2}
                    spacing="xs"
                    p="xs"
                    style={{
                      borderRadius: 6,
                      backgroundColor: "var(--acadion-canvas)",
                      border: "1px solid var(--acadion-border)",
                    }}
                  >
                    <Box ta="center">
                      <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                        {isAr ? "احتمال ترك الدراسة" : "Dropout"}
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {formatPct(prediction.dropout_probability, 1)}
                      </Text>
                    </Box>
                    <Box ta="center" style={{ borderInlineStart: "1px solid var(--acadion-border)" }}>
                      <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                        {isConfirmedModel(prediction.model)
                          ? isAr
                            ? "التخرج"
                            : "Graduate"
                          : isAr
                            ? "الاستمرار"
                            : "Not Dropout"}
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {formatPct(prediction.not_dropout_probability, 1)}
                      </Text>
                    </Box>
                  </SimpleGrid>

                  {/* Top 3 Reasons */}
                  <Stack gap={6}>
                    <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                      {isAr ? "أبرز عوامل احتمال ترك الدراسة" : "Key risk drivers"}
                    </Text>
                    {prediction.reasons.slice(0, 3).map((r) => (
                      <Group
                        key={r.code}
                        gap="xs"
                        align="flex-start"
                        wrap="nowrap"
                        p={8}
                        style={{
                          borderRadius: 6,
                          backgroundColor: "var(--acadion-canvas)",
                          border: "1px solid var(--acadion-border)",
                        }}
                      >
                        <Box
                          w={7}
                          h={7}
                          mt={6}
                          style={{
                            borderRadius: "50%",
                            flexShrink: 0,
                            backgroundColor:
                              r.direction === "risk"
                                ? "var(--acadion-risk-high)"
                                : "var(--acadion-risk-low)",
                          }}
                        />
                        <Text fz={12} lh="18px" c="var(--acadion-text)">
                          {translateReason(r, locale)}
                        </Text>
                      </Group>
                    ))}
                  </Stack>

                  {/* Optional SHAP Bars (when explain=true on LightGBM) */}
                  {prediction.feature_contributions &&
                    prediction.feature_contributions.length > 0 && (
                      <Stack gap={6}>
                        <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                          SHAP contributions (LightGBM)
                        </Text>
                        {prediction.feature_contributions.slice(0, 5).map((c) => {
                          const maxAbs = Math.max(
                            ...prediction.feature_contributions!.map((x) =>
                              Math.abs(x.contribution)
                            ),
                            0.01
                          );
                          const pct = Math.min(100, (Math.abs(c.contribution) / maxAbs) * 100);
                          return (
                            <Box key={c.feature}>
                              <Group justify="space-between" mb={2}>
                                <Text fz={11} ff="monospace" truncate maw={190}>
                                  {c.feature}
                                </Text>
                                <Text
                                  fz={11}
                                  fw={600}
                                  ff="monospace"
                                  c={
                                    c.contribution > 0
                                      ? "var(--acadion-risk-high-text)"
                                      : "var(--acadion-risk-low-text)"
                                  }
                                >
                                  {c.contribution > 0 ? "+" : ""}
                                  {c.contribution.toFixed(3)}
                                </Text>
                              </Group>
                              <Progress
                                value={pct}
                                size={5}
                                radius="xs"
                                color={c.contribution > 0 ? "red" : "green"}
                              />
                            </Box>
                          );
                        })}
                      </Stack>
                    )}

                  {/* Interventions */}
                  {prediction.interventions.length > 0 && (
                    <Stack gap={6}>
                      <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                        {isAr ? "التدخلات الموصى بها" : "Recommended interventions"}
                      </Text>
                      {prediction.interventions.map((i) => (
                        <InterventionTag
                          key={i.category}
                          category={i.category}
                          action={i.action}
                          priority={i.priority}
                        />
                      ))}
                    </Stack>
                  )}

                  {/* Actions */}
                  {canWrite && (
                    <>
                      <Divider color="var(--acadion-border)" />
                      <Group grow gap="xs">
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<IconDeviceFloppy size={14} />}
                          onClick={() => setSaveModalOpen(true)}
                        >
                          {isAr ? "حفظ التقييم" : "Save prediction"}
                        </Button>
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<IconBriefcase size={14} />}
                          loading={openingCase}
                          onClick={handleOpenCase}
                        >
                          {isAr ? "فتح حالة متابعة" : "Open case"}
                        </Button>
                      </Group>
                      <Button
                        variant="light"
                        size="xs"
                        fullWidth
                        leftSection={<IconAdjustmentsHorizontal size={14} />}
                        onClick={() => setWhatIfOpen((v) => !v)}
                      >
                        {whatIfOpen
                          ? isAr
                            ? "إخفاء جرّب سيناريو"
                            : "Hide simulator"
                          : isAr
                            ? "جرّب سيناريو"
                            : "Simulate interventions"}
                      </Button>
                    </>
                  )}
                </Stack>
              </Card>
            )}

            {/* Model Agreement Card (after Compare 4 models) */}
            {comparison && (
              <Card p="md">
                <Stack gap="sm">
                  <Group justify="space-between">
                    <Text fz={14} fw={600}>
                      {isAr ? "توافق النماذج" : "Model agreement"}
                    </Text>
                    <Badge
                      size="sm"
                      variant="light"
                      color={comparison.agreement.all_agree ? "green" : "yellow"}
                    >
                      {comparison.agreement.all_agree
                        ? isAr
                          ? "جميع النماذج متفقة"
                          : "All agree"
                        : isAr
                          ? "يحتاج مراجعة يدوية"
                          : "Review manually"}
                    </Badge>
                  </Group>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {comparison.agreement.summary}
                  </Text>
                  <Stack gap="xs">
                    {comparison.results.map((r) => (
                      <Box key={r.model}>
                        <Group justify="space-between" mb={3}>
                          <Text fz={12} fw={500}>
                            {MODEL_DISPLAY_NAMES[r.model]}
                          </Text>
                          <Group gap={6}>
                            <Text fz={12} fw={600} className="tabular-nums">
                              {formatPct(r.dropout_probability, 1)}
                            </Text>
                            <RiskBadge level={r.risk_level} size="sm" />
                          </Group>
                        </Group>
                        <Progress
                          value={r.dropout_probability * 100}
                          size={5}
                          color={
                            r.risk_level === "high"
                              ? "red"
                              : r.risk_level === "medium"
                                ? "yellow"
                                : "green"
                          }
                        />
                      </Box>
                    ))}
                  </Stack>
                </Stack>
              </Card>
            )}

            {/* Collapsible What-If Simulator */}
            {prediction && canWrite && (
              <WhatIfPanel
                base={watched}
                model={activeModel}
                opened={whatIfOpen}
                onToggle={() => setWhatIfOpen((v) => !v)}
              />
            )}
          </Stack>
        </Grid.Col>
      </Grid>

      {/* Modal to create a new named student OR attach to an existing student */}
      <Modal
        opened={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title={isAr ? "حفظ التقييم للطالب" : "Save prediction to student"}
      >
        <Stack gap="md">
          <SegmentedControl
            fullWidth
            value={saveMode}
            onChange={(v) => setSaveMode(v as "new" | "existing")}
            data={[
              { value: "new", label: isAr ? "إضافة طالب جديد باسمه" : "Add as New Student" },
              { value: "existing", label: isAr ? "ربط بطالب موجود" : "Existing Student" },
            ]}
          />

          {saveMode === "new" ? (
            <Stack gap="sm">
              <Text fz={13} c="var(--acadion-text-secondary)">
                {isAr
                  ? "أدخل اسم الطالب (ورقمه اختيارياً) لإضافته للنظام وحفظ نتيجة التقييم في ملفه مباشرة."
                  : "Enter the student's name (and optional code/email) to add them to ACADION and save this prediction."}
              </Text>
              <TextInput
                label={isAr ? "اسم الطالب الكامل" : "Student Full Name"}
                placeholder={isAr ? "مثال: يوسف منصور" : "e.g. Youssef Mansour"}
                required
                value={newStudentName}
                onChange={(e) => setNewStudentName(e.currentTarget.value)}
              />
              <TextInput
                label={isAr ? "كود الطالب (اختياري — يُولّد تلقائياً)" : "Student Code (optional — auto-generated)"}
                placeholder="STU-26-0301"
                value={newStudentCode}
                onChange={(e) => setNewStudentCode(e.currentTarget.value)}
              />
              <TextInput
                label={isAr ? "البريد الإلكتروني (اختياري)" : "Email (optional)"}
                placeholder="student@university.edu"
                value={newStudentEmail}
                onChange={(e) => setNewStudentEmail(e.currentTarget.value)}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setSaveModalOpen(false)}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
                <Button
                  disabled={!newStudentName.trim()}
                  loading={saving}
                  onClick={async () => {
                    if (!newStudentName.trim()) return;
                    setSaving(true);
                    try {
                      const created = await apiRequest<{
                        student_id: string;
                        external_student_id: string;
                        full_name: string;
                      }>("/api/v1/students/with-prediction", {
                        method: "POST",
                        body: {
                          full_name: newStudentName.trim(),
                          external_student_id: newStudentCode.trim() || undefined,
                          email: newStudentEmail.trim() || undefined,
                          model: activeModel,
                          features: watched,
                        },
                      });
                      notifications.show({
                        title: isAr ? "تمت إضافة الطالب وحفظ التقييم" : "Student added & prediction saved",
                        message: `${created.full_name} (${created.external_student_id})`,
                        color: "teal",
                      });
                      setNewStudentName("");
                      setNewStudentCode("");
                      setNewStudentEmail("");
                      setSaveModalOpen(false);
                    } catch (err) {
                      notifications.show({
                        title: isAr ? "تعذّر الحفظ" : "Could not save student",
                        message: err instanceof ApiError ? err.message : "Request failed",
                        color: "red",
                      });
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  {isAr ? "إضافة وحفظ التقييم" : "Add Student & Save"}
                </Button>
              </Group>
            </Stack>
          ) : (
            <Stack gap="sm">
              <Text fz={13} c="var(--acadion-text-secondary)">
                {isAr
                  ? "اختر طالباً من الدفعة الحالية لإضافة هذا التقييم إلى سجل الخطر الخاص به."
                  : "Select an existing cohort student to append this immutable prediction to their risk history."}
              </Text>
              <Select
                label={isAr ? "سجل الطالب" : "Student record"}
                placeholder={isAr ? "ابحث بالاسم أو كود الطالب..." : "Search by Name or Student Code..."}
                searchable
                data={studentSelectData}
                value={targetStudentId}
                onChange={setTargetStudentId}
                nothingFoundMessage={isAr ? "لا يوجد طلاب في الدفعات الحالية" : "No students available in current cohorts"}
              />
              <Group justify="flex-end" gap="xs">
                <Button variant="default" onClick={() => setSaveModalOpen(false)}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
                <Button
                  disabled={!targetStudentId}
                  loading={saving}
                  onClick={handleSavePrediction}
                >
                  {isAr ? "حفظ التقييم" : "Save prediction"}
                </Button>
              </Group>
            </Stack>
          )}
        </Stack>
      </Modal>
    </AppShell>
  );
}
