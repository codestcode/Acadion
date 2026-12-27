"use client";

import * as React from "react";
import Link from "next/link";
import {
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  IconArrowRight,
  IconBolt,
  IconBrain,
  IconCheck,
  IconCompass,
  IconSchool,
  IconShieldCheck,
  IconSparkles,
  IconUser,
} from "@tabler/icons-react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/acadion/page-header";
import { useI18n } from "@/components/providers";
import { getModelDisplayName } from "@/lib/labels";
import type { ServableModelKey } from "@/types/api";

interface ModelGuideEntry {
  key: ServableModelKey;
  tier: "primary" | "quick" | "advanced";
  accuracy: string;
  auc: string;
  fields: number;
  engine: string;
  questionEn: string;
  questionAr: string;
  whatEn: string;
  whatAr: string;
  whenEn: string;
  whenAr: string;
  outcomeEn: string;
  outcomeAr: string;
}

const MODEL_GUIDE: ModelGuideEntry[] = [
  {
    key: "confirmed_lightgbm",
    tier: "primary",
    accuracy: "93.7%",
    auc: "0.974",
    fields: 36,
    engine: "Fast LightGBM · Confirmed Outcomes",
    questionEn: "“If this student keeps this pace, will they graduate or leave university?”",
    questionAr: "«لو استمر الطالب على نفس مستواه الحالي، هل سيتخرّج أم سيترك الجامعة؟»",
    whatEn:
      "Trained exclusively on students whose final outcome is confirmed (Graduated vs. Dropped Out). Because in-progress students are excluded from training, the contrast between graduating and leaving is much sharper — giving higher accuracy and fast scoring.",
    whatAr:
      "دُرّب حصرياً على الطلاب الذين عُرفت نتيجتهم النهائية المؤكدة (تخرّج مقابل ترك الدراسة). وبسبب استبعاد الحالات غير المحسومة من التدريب، يكون الفارق بين مسار التخرج ومسار التعثر أوضح بكثير — مما يمنح دقة أعلى وسرعة كبيرة.",
    whenEn:
      "Best when you want the sharpest graduation-vs-dropout signal — such as end-of-semester reviews or high-priority advising cases.",
    whenAr:
      "الأفضل عندما تحتاج أدق مؤشر للتمييز بين التخرج وترك الدراسة — مثل مراجعات نهاية الفصل أو الحالات ذات الأولوية العالية.",
    outcomeEn: "Graduated vs. Dropout",
    outcomeAr: "التخرج مقابل ترك الدراسة",
  },
  {
    key: "lightgbm",
    tier: "primary",
    accuracy: "89.5%",
    auc: "0.939",
    fields: 36,
    engine: "LightGBM · All First-Year Students",
    questionEn: "“Is this student at risk of dropping out right now, or likely to stay enrolled?”",
    questionAr: "«هل هذا الطالب معرّض لترك الدراسة الآن، أم أنه مستمر في مساره الدراسي؟»",
    whatEn:
      "Trained on every first-year student — including those who graduated, dropped out, AND students still actively enrolled mid-degree. It acts like a decision tree checking course pass rates, grades, and tuition standing, with full SHAP factor explanations.",
    whatAr:
      "دُرّب على جميع طلاب السنة الأولى — بمن فيهم المتخرجون والمنسحبون والطلاب الذين ما زالوا قيد الدراسة حالياً. يفحص نسب النجاح والدرجات والوضع المالي بدقة، مع دعم شرح تفصيلي لأبرز العوامل المؤثرة (SHAP).",
    whenEn:
      "Best for broad, routine weekly cohort screening across an entire incoming first-year class during the semester.",
    whenAr:
      "الأفضل للفحص الدوري الشامل لكل طلاب السنة الأولى أثناء الفصل الدراسي لمتابعة الدفعة كاملة.",
    outcomeEn: "Staying Enrolled vs. Dropout",
    outcomeAr: "الاستمرار في الدراسة مقابل ترك الدراسة",
  },
  {
    key: "quick_confirmed_lightgbm",
    tier: "quick",
    accuracy: "92.8%",
    auc: "0.971",
    fields: 15,
    engine: "Quick 15-Field LightGBM · Confirmed Outcomes",
    questionEn: "“Fast Graduated-vs-Dropout estimate using only 15 key fields.”",
    questionAr: "«تقدير سريع للتخرج مقابل ترك الدراسة باستخدام أهم ١٥ حقلاً فقط.»",
    whatEn:
      "Uses only the 15 highest-impact fields (semester pass counts, grades, degree program, age, admission grade, tuition & debtor status) while keeping nearly the same 93% accuracy as the full 36-field form.",
    whatAr:
      "يعتمد على أهم ١٥ مؤشراً فقط (المقررات المجتازة والمسجلة، الدرجات، التخصص، العمر، درجة القبول، وحالة الرسوم) مع الحفاظ على دقة قريبة جداً من النموذج الكامل ذي الـ ٣٦ حقلاً.",
    whenEn:
      "Recommended for daily 1-on-1 advising meetings when you want a fast graduation forecast without typing 36 fields.",
    whenAr:
      "مُوصى به للجلسات الإرشادية اليومية السريعة عندما تريد توقّع التخرج بأقل وقت إدخال ممكن.",
    outcomeEn: "Graduated vs. Dropout (Quick)",
    outcomeAr: "التخرج مقابل ترك الدراسة (سريع)",
  },
  {
    key: "quick_lightgbm",
    tier: "quick",
    accuracy: "88.6%",
    auc: "0.935",
    fields: 15,
    engine: "Quick 15-Field LightGBM · All Students",
    questionEn: "“Fast Staying-Enrolled-vs-Dropout check using only 15 key fields.”",
    questionAr: "«فحص سريع للاستمرار مقابل ترك الدراسة باستخدام أهم ١٥ حقلاً فقط.»",
    whatEn:
      "Streamlined 15-field version of the All-Students Early Check — cuts advisor data entry by 58% while staying within 0.9% accuracy of the full 36-field model.",
    whatAr:
      "نسخة سريعة من الفحص الشامل تقلّص حقول الإدخال بنسبة ٥٨٪ مع الحفاظ على دقة شبه مطابقة للنموذج الكامل.",
    whenEn:
      "Best for quick mid-semester intake checks on any enrolled first-year student.",
    whenAr:
      "الأفضل للفحص السريع في منتصف الفصل لأي طالب مسجّل حالياً.",
    outcomeEn: "Staying Enrolled vs. Dropout (Quick)",
    outcomeAr: "الاستمرار مقابل ترك الدراسة (سريع)",
  },
  {
    key: "tabular_resnet",
    tier: "advanced",
    accuracy: "88.8%",
    auc: "0.932",
    fields: 36,
    engine: "Deep Neural Network · Entity-Embedding Tabular ResNet",
    questionEn: "“What does a deep neural network see across all fields combined?”",
    questionAr: "«ماذا ترى الشبكة العصبية العميقة عند قراءة كل البيانات معاً؟»",
    whatEn:
      "Unlike tree models (LightGBM) that split one rule at a time, this PyTorch neural network looks at all fields together and learns a signature for each degree program and background — noticing subtle patterns like how a grade of 11 differs between Engineering and Nursing.",
    whatAr:
      "بخلاف النماذج الشجرية التي تفصل القواعد خطوة بخطوة، تقرأ هذه الشبكة العصبية العميقة جميع البيانات معاً وتتعلم «بصمة» كل تخصص وخلفية — فتفهم مثلاً أن معدل ١١ في الهندسة يختلف في دلالته عن التمريض.",
    whenEn:
      "Used automatically in “Compare 4 models” as an independent second opinion from a completely different AI family.",
    whenAr:
      "تُستخدم تلقائياً في «مقارنة ٤ نماذج» كرأي ثانٍ مستقل من عائلة ذكاء اصطناعي مختلفة تماماً عن الأشجار.",
    outcomeEn: "Second Opinion · All Students",
    outcomeAr: "رأي ثانٍ · جميع الطلاب",
  },
  {
    key: "mlp",
    tier: "advanced",
    accuracy: "88.6%",
    auc: "0.937",
    fields: 36,
    engine: "Neural Baseline · Regularized Tabular MLP",
    questionEn: "“What is the calm, well-calibrated neural baseline probability?”",
    questionAr: "«ما هو التقدير العصبي المتوازن والمعاير في الحالات الرمادية؟»",
    whatEn:
      "A clean, regularized neural network known for smooth, conservative probability estimates — rarely overconfident on borderline students.",
    whatAr:
      "شبكة عصبية قياسية تتميز بنسب احتمالات متوازنة وهادئة لا تبالغ في الثقة في الحالات المتوسطة أو الرمادية.",
    whenEn:
      "Included in “Compare 4 models” to cross-check whether borderline cases are truly urgent or just need a routine check-in.",
    whenAr:
      "مضمّنة في «مقارنة ٤ نماذج» للتحقق مما إذا كانت الحالات الرمادية عاجلة فعلاً أم تحتاج متابعة دورية فقط.",
    outcomeEn: "Second Opinion · All Students",
    outcomeAr: "رأي ثانٍ · جميع الطلاب",
  },
  {
    key: "ensemble",
    tier: "advanced",
    accuracy: "89.3%",
    auc: "0.938",
    fields: 36,
    engine: "4-Model Weighted Ensemble · All Students",
    questionEn: "“What is the blended consensus of four models on all students?”",
    questionAr: "«ما هو التقدير الموحّد لأربعة نماذج مختلفة على مستوى الدفعة؟»",
    whatEn:
      "Blends LightGBM, XGBoost, CatBoost, and Logistic Regression into one balanced score across all enrolled first-year students.",
    whatAr:
      "يدمج أربعة نماذج مختلفة (LightGBM وXGBoost وCatBoost والانحدار اللوجستي) في تقدير واحد متوازن.",
    whenEn:
      "Used in multi-model comparisons when administrators want consensus across four distinct algorithms.",
    whenAr:
      "يُستخدم عند الرغبة في إجماع أربع خوارزميات مختلفة على تقييم واحد.",
    outcomeEn: "Consensus · All Students",
    outcomeAr: "توافق ٤ نماذج · جميع الطلاب",
  },
  {
    key: "confirmed_ensemble",
    tier: "advanced",
    accuracy: "93.8%",
    auc: "0.976",
    fields: 36,
    engine: "4-Model Ensemble · Confirmed Outcomes",
    questionEn: "“Maximum-precision 4-model blend for Graduated vs. Dropout.”",
    questionAr: "«دمج ٤ نماذج بأقصى دقة للتخرج مقابل ترك الدراسة.»",
    whatEn:
      "Combines four models on confirmed outcomes (only 0.1% higher than the fast Graduation Forecast, but slower on large batches — kept available for model benchmarking).",
    whatAr:
      "يدمج ٤ نماذج على النتائج المؤكدة (أعلى بـ 0.1% فقط من نموذج توقّع التخرج السريع، لكنه أبطأ في الدفعات الكبيرة — متاح للمقارنة والاختبار).",
    whenEn: "Available for benchmark comparisons in Model Performance.",
    whenAr: "متاح لأغراض المقارنة والتقييم في صفحة أداء النماذج.",
    outcomeEn: "Benchmark · Graduated vs. Dropout",
    outcomeAr: "مرجعي · التخرج مقابل ترك الدراسة",
  },
];

export default function ModelDocsPage() {
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const primary = MODEL_GUIDE.filter((m) => m.tier === "primary");
  const quick = MODEL_GUIDE.filter((m) => m.tier === "quick");
  const advanced = MODEL_GUIDE.filter((m) => m.tier === "advanced");

  const renderCard = (m: ModelGuideEntry) => (
    <Card
      key={m.key}
      id={m.key}
      p="lg"
      style={{
        scrollMarginTop: 88,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" gap="xs">
          <Box>
            <Title order={3} fz={17} fw={700}>
              {getModelDisplayName(m.key, locale)}
            </Title>
            <Text fz={12} c="var(--acadion-primary)" fw={600} mt={2}>
              {isAr ? m.outcomeAr : m.outcomeEn} · {m.fields} {isAr ? "حقلاً" : "fields"}
            </Text>
          </Box>
          <Badge
            size="sm"
            variant="light"
            color={m.tier === "primary" ? "teal" : m.tier === "quick" ? "green" : "gray"}
          >
            {m.accuracy} Acc · {m.auc} AUC
          </Badge>
        </Group>

        <Text fz={13.5} fw={600} c="var(--acadion-text)" lh={1.5}>
          {isAr ? m.questionAr : m.questionEn}
        </Text>

        <Text fz={13.5} c="var(--acadion-text-secondary)" lh={1.6}>
          {isAr ? m.whatAr : m.whatEn}
        </Text>

        <Box
          p="xs"
          style={{
            borderRadius: 10,
            backgroundColor: "var(--acadion-canvas)",
            border: "1px solid var(--acadion-border)",
          }}
        >
          <Text fz={11.5} fw={700} c="var(--acadion-primary)" mb={2}>
            {isAr ? "متى تستخدمه؟" : "When to use it"}
          </Text>
          <Text fz={12.5} c="var(--acadion-text-secondary)" lh={1.5}>
            {isAr ? m.whenAr : m.whenEn}
          </Text>
        </Box>
      </Stack>

      <Box mt="md">
        <Divider mb="xs" color="var(--acadion-border)" />
        <Group justify="space-between" align="center" gap="xs">
          <Text fz={11} ff="monospace" c="var(--acadion-text-secondary)">
            {m.engine}
          </Text>
          <Button
            component={Link}
            href="/predict"
            size="compact-xs"
            variant="subtle"
            rightSection={<IconArrowRight size={13} />}
          >
            {isAr ? "جرّبه الآن" : "Use in Predict"}
          </Button>
        </Group>
      </Box>
    </Card>
  );

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "دليل نماذج التقييم" : "Prediction Model Guide"}
        description={
          isAr
            ? "شرح مبسّط باللغة اليومية للفرق بين نموذج «التخرج مقابل ترك الدراسة» ونموذج «الفحص الشامل للدفعة»، مع مثال عملي."
            : "Plain-language guide explaining the difference between Graduated vs. Dropout and All-Students screening, with a worked student example."
        }
        action={
          <Button component={Link} href="/predict" rightSection={<IconArrowRight size={15} />}>
            {isAr ? "العودة إلى تقييم طالب" : "Go to Predict Student"}
          </Button>
        }
      />

      <Stack gap="lg">
        {/* 1. The Two Main Choices Side-by-Side */}
        <Card p="lg">
          <Stack gap="md">
            <Group gap="xs">
              <IconCompass size={20} color="var(--acadion-primary)" />
              <Title order={2} fz={18}>
                {isAr
                  ? "الفرق بين الاختيارين الرئيسيين في ١٠ ثوانٍ"
                  : "The Two Main Choices — Explained in 10 Seconds"}
              </Title>
            </Group>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
              <Box
                p="md"
                style={{
                  borderRadius: 12,
                  border: "1px solid var(--acadion-primary)",
                  backgroundColor: "var(--acadion-primary-subtle)",
                }}
              >
                <Group justify="space-between" mb={6}>
                  <Text fz={15} fw={700}>
                    {isAr ? "١. توقّع التخرج (التخرج مقابل ترك الدراسة)" : "1. Graduation Forecast (Graduated vs. Dropout)"}
                  </Text>
                  <Badge color="teal" variant="light">
                    93.7% Acc
                  </Badge>
                </Group>
                <Text fz={13} lh={1.65} c="var(--acadion-text)">
                  {isAr
                    ? "اتدرّب على طلاب عُرفت نتيجتهم النهائية فعلاً (تخرّج أو ترك الدراسة)، واستبعد الطلاب الذين ما زالوا في منتصف الطريق. لذلك دقته أعلى، ويجيب عن سؤال: «لو استمر هذا الطالب بنفس المستوى، هل سيتخرج أم سيترك الجامعة؟»"
                    : "Trained only on students whose final outcome is already confirmed (Graduated or Dropped Out). Excluding in-progress students makes the signal sharper — answering: “If this student keeps this pace, will they graduate or leave?”"}
                </Text>
              </Box>

              <Box
                p="md"
                style={{
                  borderRadius: 12,
                  border: "1px solid var(--acadion-border)",
                  backgroundColor: "var(--acadion-canvas)",
                }}
              >
                <Group justify="space-between" mb={6}>
                  <Text fz={15} fw={700}>
                    {isAr ? "٢. الفحص الشامل للدفعة (الاستمرار مقابل ترك الدراسة)" : "2. All-Students Early Check (Enrolled vs. Dropout)"}
                  </Text>
                  <Badge color="cobalt" variant="light">
                    89.5% Acc
                  </Badge>
                </Group>
                <Text fz={13} lh={1.65} c="var(--acadion-text)">
                  {isAr
                    ? "اتدرّب على جميع طلاب السنة الأولى بمن فيهم الطلاب المستمرون حالياً في الدراسة. يجيب عن سؤال أوسع: «هل هذا الطالب معرّض لترك الدراسة الآن أم أنه مستمر في مساره؟» — وهو الأنسب للمتابعة الأسبوعية للدفعة كاملة."
                    : "Trained on every first-year student — including those still actively enrolled. It answers a broader question: “Is this student at risk of leaving right now, or likely to stay enrolled?” — ideal for weekly whole-cohort screening."}
                </Text>
              </Box>
            </SimpleGrid>
          </Stack>
        </Card>

        {/* 2. Worked Student Example */}
        <Card p="lg">
          <Stack gap="md">
            <Group gap="xs">
              <IconUser size={20} color="var(--acadion-primary)" />
              <Title order={2} fz={18}>
                {isAr ? "مثال عملي لطالب واحد" : "Real-World Example: One Student, Both Views"}
              </Title>
            </Group>

            <Box
              p="sm"
              style={{
                borderRadius: 10,
                backgroundColor: "var(--acadion-canvas)",
                border: "1px solid var(--acadion-border)",
              }}
            >
              <Text fz={13.5} fw={700} mb={4}>
                {isAr
                  ? "أحمد — طالب سنة أولى (هندسة معلوماتية)"
                  : "Ahmed — 1st-Year Informatics Engineering Student"}
              </Text>
              <Text fz={13} c="var(--acadion-text-secondary)" lh={1.6}>
                {isAr
                  ? "الفصل الأول: سجّل ٦ مواد ونجح في ٤ (معدل 11.8/20) · الفصل الثاني: سجّل ٦ مواد ونجح في مادتين فقط (معدل 10.2/20) · الرسوم الدراسية متأخرة ولا يحصل على منحة."
                  : "Semester 1: passed 4 of 6 courses (11.8/20 avg) · Semester 2: passed only 2 of 6 courses (10.2/20 avg) · Tuition fees overdue, no scholarship."}
              </Text>
            </Box>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
              <Box
                p="sm"
                style={{
                  borderRadius: 10,
                  border: "1px solid var(--acadion-border)",
                  backgroundColor: "var(--acadion-canvas)",
                }}
              >
                <Group justify="space-between" mb={4}>
                  <Text fz={13.5} fw={700}>
                    {isAr ? "قراءة «توقّع التخرج»" : "Graduation Forecast View"}
                  </Text>
                  <Badge color="red" variant="light">
                    {isAr ? "~84% ترك · 16% تخرج" : "~84% Dropout · 16% Graduate"}
                  </Badge>
                </Group>
                <Text fz={12.5} c="var(--acadion-text-secondary)" lh={1.55}>
                  {isAr
                    ? "بمقارنة أحمد بالطلاب الذين تخرجوا فعلاً، مستواه الحالي بعيد عن مسار التخرج ويحتاج خطة إنقاذ سريعة (تقوية دراسية + خطة سداد رسوم)."
                    : "Compared with students who went on to graduate, Ahmed's current trajectory rarely ends in graduation without timely academic and financial support."}
                </Text>
              </Box>

              <Box
                p="sm"
                style={{
                  borderRadius: 10,
                  border: "1px solid var(--acadion-border)",
                  backgroundColor: "var(--acadion-canvas)",
                }}
              >
                <Group justify="space-between" mb={4}>
                  <Text fz={13.5} fw={700}>
                    {isAr ? "قراءة «الفحص الشامل للدفعة»" : "All-Students Early Check View"}
                  </Text>
                  <Badge color="orange" variant="light">
                    {isAr ? "~72% ترك · 28% استمرار" : "~72% Dropout · 28% Staying"}
                  </Badge>
                </Group>
                <Text fz={12.5} c="var(--acadion-text-secondary)" lh={1.55}>
                  {isAr
                    ? "يعكس أن بعض الطلاب بظروف مشابهة يستمرون بصعوبة للفصل القادم، لكن احتمال ترك الدراسة مرتفع ويستحق فتح حالة متابعة وجلسة إرشاد."
                    : "Reflects that some similar students stay enrolled with difficulty, yet dropout risk is high enough to open an advising case and schedule outreach."}
                </Text>
              </Box>
            </SimpleGrid>
          </Stack>
        </Card>

        {/* 3. Primary Recommended Pair */}
        <Box>
          <Group gap="xs" mb="sm">
            <IconSparkles size={18} color="var(--acadion-primary)" />
            <Title order={2} fz={18}>
              {isAr ? "الاختياران الرئيسيان (٣٦ حقلاً كاملاً)" : "Primary Models (Full 36 Fields)"}
            </Title>
          </Group>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            {primary.map(renderCard)}
          </SimpleGrid>
        </Box>

        {/* 4. Quick 15-Field Models */}
        <Box>
          <Group gap="xs" mb="sm">
            <IconBolt size={18} color="var(--acadion-risk-low)" />
            <Title order={2} fz={18}>
              {isAr ? "النماذج السريعة (١٥ حقلاً فقط — مُوصى بها يومياً)" : "Quick Mode Models (15 Fields — Recommended Daily)"}
            </Title>
          </Group>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            {quick.map(renderCard)}
          </SimpleGrid>
        </Box>

        {/* 5. Neural Networks & Second-Opinion Models */}
        <Box>
          <Group gap="xs" mb="sm">
            <IconBrain size={18} color="var(--acadion-primary)" />
            <Title order={2} fz={18}>
              {isAr
                ? "نماذج الشبكات العصبية والرأي الثاني (للمقارنة)"
                : "Neural Networks & Second-Opinion Models"}
            </Title>
          </Group>
          <Text fz={13} c="var(--acadion-text-secondary)" mb="sm">
            {isAr
              ? "عندما يضغط مدير النظام على «مقارنة ٤ نماذج»، تعمل الشبكات العصبية بجانب LightGBM كرأي ثانٍ مستقل: اتفاق ٤ من ٤ يعني ثقة عالية، واختلافها يعني أن الحالة رمادية وتحتاج مراجعة بشرية أدق."
              : "When an admin clicks “Compare 4 models”, these neural networks run alongside LightGBM as an independent second opinion: 4-of-4 agreement signals strong confidence, while disagreement flags borderline cases for closer advisor review."}
          </Text>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            {advanced.map(renderCard)}
          </SimpleGrid>
        </Box>

        {/* 6. Responsible Use */}
        <Card p="md">
          <Group gap="xs" align="flex-start">
            <IconShieldCheck size={18} color="var(--acadion-risk-low)" style={{ marginTop: 2, flexShrink: 0 }} />
            <Group gap="xs" wrap="wrap">
              <IconSchool size={16} color="var(--acadion-text-secondary)" />
              <Text fz={12.5} c="var(--acadion-text-secondary)">
                {isAr
                  ? "ملاحظة مهمة: جميع النماذج تدعم قرار المرشد الأكاديمي البشري فقط ولا تُستخدم أبداً لفرض عقوبات تلقائية."
                  : "Important: Every model supports human advisor judgment and is never used for automatic academic or financial penalties."}
              </Text>
              <IconCheck size={14} color="var(--acadion-risk-low)" />
            </Group>
          </Group>
        </Card>
      </Stack>
    </AppShell>
  );
}
