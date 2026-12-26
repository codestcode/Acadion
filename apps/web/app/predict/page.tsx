"use client";

import * as React from "react";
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
  Skeleton,
  Stack,
  Text,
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
  IconRotate,
  IconAdjustmentsHorizontal,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import {
  APPLICATION_MODE_LABELS,
  COURSE_LABELS,
  getPredictEndpoint,
  isConfirmedModel,
  MARITAL_STATUS_LABELS,
  MODEL_DISPLAY_NAMES,
  MODEL_SHORT_DESC,
  NATIONALITY_LABELS,
  PARENT_OCCUPATION_LABELS,
  PARENT_QUALIFICATION_LABELS,
  PREVIOUS_QUALIFICATION_LABELS,
} from "@/lib/labels";
import { computePassRate, formatPct } from "@/lib/risk";
import {
  DEFAULT_STUDENT_FEATURES,
  PREDICT_STEPS,
  studentFeaturesSchema,
} from "@/lib/student-schema";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useUiPrefs } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { RiskBadge } from "@/components/acadion/risk-badge";
import { RiskGauge } from "@/components/acadion/risk-gauge";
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
const MARITAL_OPTIONS = toSelectData(MARITAL_STATUS_LABELS);
const NATIONALITY_OPTIONS = toSelectData(NATIONALITY_LABELS);
const APP_MODE_OPTIONS = toSelectData(APPLICATION_MODE_LABELS);
const PREV_QUAL_OPTIONS = toSelectData(PREVIOUS_QUALIFICATION_LABELS);
const PARENT_QUAL_OPTIONS = toSelectData(PARENT_QUALIFICATION_LABELS);
const PARENT_OCC_OPTIONS = toSelectData(PARENT_OCCUPATION_LABELS);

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

  const [includeShap, setIncludeShap] = React.useState(true);
  const [prediction, setPrediction] = React.useState<EnrichedPrediction | null>(null);
  const [comparison, setComparison] = React.useState<CompareModelsResponse | null>(null);
  const [predicting, setPredicting] = React.useState(false);
  const [comparing, setComparing] = React.useState(false);
  const [whatIfOpen, setWhatIfOpen] = React.useState(false);
  const resultScrollRef = React.useRef<HTMLDivElement>(null);

  const [saveModalOpen, setSaveModalOpen] = React.useState(false);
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
      const explainParam = includeShap && activeModel === "lightgbm" ? "true" : "false";
      const res = await apiRequest<EnrichedPrediction>(
        `${getPredictEndpoint(activeModel)}?explain=${explainParam}`,
        { method: "POST", body: values }
      );
      setPrediction(res);
      resultScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      notifications.show({
        title: "Prediction failed",
        message: err instanceof ApiError ? err.message : "Could not run inference.",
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
      const explainParam = includeShap && activeModel === "lightgbm" ? "true" : "false";
      const res = await apiRequest<EnrichedPrediction>(
        `${getPredictEndpoint(activeModel)}?save=true&student_id=${encodeURIComponent(targetStudentId)}&explain=${explainParam}`,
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
    label: `${s.external_student_id} — ${COURSE_LABELS[s.course] ?? `Course ${s.course}`}`,
  }));

  return (
    <AppShell>
      <PageHeader
        title="Predict Student"
        description="Score an individual first-year student, inspect key risk drivers, compare all four models, and simulate interventions."
        action={
          <Menu position="bottom-end" width={220}>
            <Menu.Target>
              <Button variant="default" rightSection={<IconChevronDown size={14} />}>
                Load example student
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>Preset profiles</Menu.Label>
              <Menu.Item onClick={() => loadPreset("high")}>High-risk student</Menu.Item>
              <Menu.Item onClick={() => loadPreset("medium")}>Medium-risk student</Menu.Item>
              <Menu.Item onClick={() => loadPreset("low")}>Low-risk student</Menu.Item>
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
              {/* Prediction Mode Switcher (All Students vs Confirmed Outcomes) */}
              <Card p="md">
                <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
                  <Box style={{ flex: 1, minWidth: 260 }}>
                    <Group gap="xs" mb={6}>
                      <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                        Prediction Mode
                      </Text>
                      <Badge
                        size="xs"
                        variant="light"
                        color={predictionMode === "confirmed_outcomes" ? "green" : "cobalt"}
                      >
                        {predictionMode === "confirmed_outcomes"
                          ? "93.80% Acc · 0.976 AUC"
                          : "89.49% Acc · 0.939 AUC"}
                      </Badge>
                    </Group>
                    <SegmentedControl
                      fullWidth
                      size="sm"
                      value={predictionMode}
                      onChange={(v) => handleModeChange(v as PredictionMode)}
                      data={[
                        {
                          value: "all_students",
                          label: "All Students (Dropout vs. Not Dropout)",
                        },
                        {
                          value: "confirmed_outcomes",
                          label: "Confirmed Outcomes (Dropout vs. Graduate)",
                        },
                      ]}
                    />
                  </Box>

                  <Select
                    label="Model"
                    w={240}
                    allowDeselect={false}
                    value={activeModel}
                    onChange={(v) => {
                      if (v) setActiveModel(v as ServableModelKey);
                    }}
                    data={
                      predictionMode === "confirmed_outcomes"
                        ? [
                            { value: "confirmed_ensemble", label: "Confirmed Ensemble (93.8%)" },
                            { value: "confirmed_lightgbm", label: "Confirmed LightGBM (93.7%)" },
                          ]
                        : [
                            { value: "lightgbm", label: "LightGBM (89.5%)" },
                            { value: "ensemble", label: "Weighted Ensemble (89.3%)" },
                            { value: "tabular_resnet", label: "Tabular ResNet (88.8%)" },
                            { value: "mlp", label: "Regularized MLP (88.6%)" },
                          ]
                    }
                  />
                </Group>
                <Text fz={12} c="var(--acadion-text-secondary)" mt={8}>
                  {MODEL_SHORT_DESC[activeModel]}
                </Text>
              </Card>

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
                          {sec.label}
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
                    <Title order={2}>Demographics & Background</Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      Student enrollment profile, residency status, and family educational context.
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[0]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[0]?.completed}/{sectionCompletion[0]?.total} complete
                  </Badge>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="age_at_enrollment"
                    render={({ field }) => (
                      <NumberInput
                        label="Age at enrollment"
                        description="Years (15–100)"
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
                        label="Marital status"
                        searchable
                        allowDeselect={false}
                        data={MARITAL_OPTIONS}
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
                        label="Nationality"
                        searchable
                        allowDeselect={false}
                        data={NATIONALITY_OPTIONS}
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
                          Gender
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "Female", value: "0" },
                            { label: "Male", value: "1" },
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
                          Displaced from home city
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "No", value: "0" },
                            { label: "Yes", value: "1" },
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
                          Special needs
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "No", value: "0" },
                            { label: "Yes", value: "1" },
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
                          International student
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "No", value: "0" },
                            { label: "Yes", value: "1" },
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
                        label="Mother's education"
                        searchable
                        allowDeselect={false}
                        data={PARENT_QUAL_OPTIONS}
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
                        label="Father's education"
                        searchable
                        allowDeselect={false}
                        data={PARENT_QUAL_OPTIONS}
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
                        label="Mother's occupation"
                        searchable
                        allowDeselect={false}
                        data={PARENT_OCC_OPTIONS}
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
                        label="Father's occupation"
                        searchable
                        allowDeselect={false}
                        data={PARENT_OCC_OPTIONS}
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
                    <Title order={2}>Admissions & Finance</Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      Degree program, entry qualifications, tuition standing, and scholarship support.
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[1]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[1]?.completed}/{sectionCompletion[1]?.total} complete
                  </Badge>
                </Group>

                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="course"
                    render={({ field }) => (
                      <Select
                        label="Course / Major"
                        searchable
                        allowDeselect={false}
                        data={COURSE_OPTIONS}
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
                        label="Application mode"
                        searchable
                        allowDeselect={false}
                        data={APP_MODE_OPTIONS}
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
                        label="Previous qualification"
                        searchable
                        allowDeselect={false}
                        data={PREV_QUAL_OPTIONS}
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
                        label="Application order"
                        description="Preference rank (0–9)"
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
                        label="Previous qualification grade"
                        description="Scale 0–200"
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
                        label="Admission grade"
                        description="Scale 0–200"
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
                          Attendance schedule
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "Evening", value: "0" },
                            { label: "Daytime", value: "1" },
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
                          Tuition up to date
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "Overdue", value: "0" },
                            { label: "Up to date", value: "1" },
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
                          Debtor status
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "No", value: "0" },
                            { label: "Yes", value: "1" },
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
                          Scholarship holder
                        </Text>
                        <SegmentedControl
                          value={String(field.value)}
                          onChange={(v) => field.onChange(Number(v))}
                          data={[
                            { label: "No", value: "0" },
                            { label: "Yes", value: "1" },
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
                    <Title order={2}>Semester Performance</Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      First- and second-semester curricular units, evaluations, and average grades.
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[2]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[2]?.completed}/{sectionCompletion[2]?.total} complete
                  </Badge>
                </Group>

                <Group justify="space-between" mb="xs">
                  <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                    1st Semester
                  </Text>
                  <Text fz={12} fw={500} c="var(--acadion-text-secondary)" className="tabular-nums">
                    Pass rate: {formatPct(sem1Pass, 1)}
                  </Text>
                </Group>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md" mb="md">
                  <Controller
                    control={form.control}
                    name="cu_1st_sem_enrolled"
                    render={({ field }) => (
                      <NumberInput
                        label="1st sem enrolled"
                        description="Units (0+)"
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
                        label="1st sem approved"
                        description="Passed units (0+)"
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
                        label="1st sem average grade"
                        description="Scale 0–20"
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
                        label="1st sem evaluations"
                        description="Exams taken (0+)"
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
                        label="1st sem credited"
                        description="Transfer credits (0+)"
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
                        label="1st sem without evaluations"
                        description="Unexamined units (0+)"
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
                    2nd Semester
                  </Text>
                  <Text fz={12} fw={500} c="var(--acadion-text-secondary)" className="tabular-nums">
                    Pass rate: {formatPct(sem2Pass, 1)}
                  </Text>
                </Group>
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                  <Controller
                    control={form.control}
                    name="cu_2nd_sem_enrolled"
                    render={({ field }) => (
                      <NumberInput
                        label="2nd sem enrolled"
                        description="Units (0+)"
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
                        label="2nd sem approved"
                        description="Passed units (0+)"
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
                        label="2nd sem average grade"
                        description="Scale 0–20"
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
                        label="2nd sem evaluations"
                        description="Exams taken (0+)"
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
                        label="2nd sem credited"
                        description="Transfer credits (0+)"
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
                        label="2nd sem without evaluations"
                        description="Unexamined units (0+)"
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
                    <Title order={2}>Economic Context</Title>
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      Macroeconomic indicators at enrollment, prefilled with UCI cohort baselines.
                    </Text>
                  </Box>
                  <Badge variant="light" color={sectionCompletion[3]?.isComplete ? "green" : "gray"}>
                    {sectionCompletion[3]?.completed}/{sectionCompletion[3]?.total} complete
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
                            <span>Unemployment rate</span>
                            <Badge size="xs" variant="light" color="gray">
                              default
                            </Badge>
                          </Group>
                        }
                        description="Percentage (%)"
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
                            <span>Inflation rate</span>
                            <Badge size="xs" variant="light" color="gray">
                              default
                            </Badge>
                          </Group>
                        }
                        description="Percentage (%)"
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
                            <span>GDP growth</span>
                            <Badge size="xs" variant="light" color="gray">
                              default
                            </Badge>
                          </Group>
                        }
                        description="Annual index"
                        step={0.01}
                        decimalScale={2}
                        value={field.value}
                        onChange={(v) => field.onChange(Number(v))}
                      />
                    )}
                  />
                </SimpleGrid>
              </Card>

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
                      Reset
                    </Button>
                    {activeModel === "lightgbm" && (
                      <Checkbox
                        size="xs"
                        label="Include SHAP contributions"
                        checked={includeShap}
                        onChange={(e) => setIncludeShap(e.currentTarget.checked)}
                      />
                    )}
                  </Group>

                  <Group gap="xs">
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
                          Compare 4 models
                        </Button>
                      </span>
                    </Tooltip>

                    <Tooltip label={formBlockedReason ?? ""} disabled={!formBlockedReason}>
                      <span>
                        <Button
                          type="submit"
                          loading={predicting}
                          disabled={Boolean(formBlockedReason)}
                        >
                          Predict risk
                        </Button>
                      </span>
                    </Tooltip>
                  </Group>
                </Group>
              </Paper>
            </Stack>
          </form>
        </Grid.Col>

        {/* Right Column (4/12 on 1440, 5/12 on 1024): Sticky Result Panel (Empty / Loading / Result) */}
        <Grid.Col span={{ base: 12, md: 5, lg: 4 }}>
          <Stack
            ref={resultScrollRef}
            gap="md"
            style={{
              position: "sticky",
              top: 72,
              maxHeight: "calc(100vh - 88px)",
              overflowY: "auto",
              paddingRight: 2,
            }}
          >
            {/* State 1: Loading */}
            {predicting ? (
              <Card>
                <Stack gap="md">
                  <Group justify="space-between">
                    <Skeleton height={22} width={110} />
                    <Skeleton height={22} width={80} />
                  </Group>
                  <Skeleton height={130} radius="8px" />
                  <Skeleton height={16} width="70%" />
                  <Skeleton height={44} />
                  <Skeleton height={44} />
                </Stack>
              </Card>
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
                      No prediction yet
                    </Title>
                    <Text fz={13} c="var(--acadion-text-secondary)" mt={4}>
                      Complete the student profile on the left and select Predict risk to compute
                      dropout probability and advisor actions.
                    </Text>
                  </Box>

                  <Divider color="var(--acadion-border)" />

                  <Stack gap="xs">
                    <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                      Section checklist
                    </Text>
                    {SECTION_ANCHORS.map((sec) => {
                      const status = sectionCompletion[sec.stepIndex];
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
                              {sec.label}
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
                        {prediction.predicted_label}
                      </Badge>
                    </Group>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {MODEL_DISPLAY_NAMES[prediction.model]}
                    </Text>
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
                        Dropout
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {formatPct(prediction.dropout_probability, 1)}
                      </Text>
                    </Box>
                    <Box ta="center" style={{ borderLeft: "1px solid var(--acadion-border)" }}>
                      <Text fz={11} tt="uppercase" c="var(--acadion-text-secondary)">
                        {isConfirmedModel(prediction.model) ? "Graduate" : "Not Dropout"}
                      </Text>
                      <Text fz={16} fw={600} className="tabular-nums">
                        {formatPct(prediction.not_dropout_probability, 1)}
                      </Text>
                    </Box>
                  </SimpleGrid>

                  {/* Top 3 Reasons */}
                  <Stack gap={6}>
                    <Text fz={12} fw={600} tt="uppercase" c="var(--acadion-text-secondary)">
                      Key risk drivers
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
                          {r.label}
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
                        Recommended interventions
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
                          Save prediction
                        </Button>
                        <Button
                          variant="default"
                          size="xs"
                          leftSection={<IconBriefcase size={14} />}
                          loading={openingCase}
                          onClick={handleOpenCase}
                        >
                          Open case
                        </Button>
                      </Group>
                      <Button
                        variant="light"
                        size="xs"
                        fullWidth
                        leftSection={<IconAdjustmentsHorizontal size={14} />}
                        onClick={() => setWhatIfOpen((v) => !v)}
                      >
                        {whatIfOpen ? "Hide simulator" : "Simulate interventions"}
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
                      Model agreement
                    </Text>
                    <Badge
                      size="sm"
                      variant="light"
                      color={comparison.agreement.all_agree ? "green" : "yellow"}
                    >
                      {comparison.agreement.all_agree ? "All agree" : "Review manually"}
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

      {/* Modal to attach saved prediction to a cohort student */}
      <Modal
        opened={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title="Save prediction to student record"
      >
        <Stack gap="md">
          <Text fz={13} c="var(--acadion-text-secondary)">
            Select an existing cohort student to append this immutable prediction to their risk
            history.
          </Text>
          <Select
            label="Student record"
            placeholder="Search by Student ID..."
            searchable
            data={studentSelectData}
            value={targetStudentId}
            onChange={setTargetStudentId}
            nothingFoundMessage="No students available in current cohorts"
          />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setSaveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!targetStudentId}
              loading={saving}
              onClick={handleSavePrediction}
            >
              Save prediction
            </Button>
          </Group>
        </Stack>
      </Modal>
    </AppShell>
  );
}
