"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Badge,
  Box,
  Card,
  Group,
  Stack,
  Text,
  Title,
  UnstyledButton,
  useComputedColorScheme,
} from "@mantine/core";
import {
  IconCalendarHeart,
  IconCheck,
  IconCompass,
  IconSparkles,
} from "@tabler/icons-react";
import { useI18n } from "@/components/providers";
import { AcadionBrandMark } from "@/components/acadion/brand-mark";

interface StorySlide {
  id: string;
  tagEn: string;
  tagAr: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  chipTitleEn: string;
  chipTitleAr: string;
  chipSubEn: string;
  chipSubAr: string;
  icon: typeof IconCompass;
  accent: string;
}

const STORY_SLIDES: StorySlide[] = [
  {
    id: "notice",
    tagEn: "01 · Early Signal",
    tagAr: "٠١ · رصد مبكر",
    titleEn: "Notice early. Help in time.",
    titleAr: "انتبه مبكراً. ساعد في الوقت المناسب.",
    bodyEn:
      "Spot subtle shifts in course engagement and semester pace weeks before finals, so advisors can reach out while support still changes the outcome.",
    bodyAr:
      "اكتشف التغيّرات المبكرة في المسار الدراسي قبل أسابيع من الاختبارات، ليتمكّن المرشد الأكاديمي من التدخل في الوقت الأنسب.",
    chipTitleEn: "Week 5 check-in suggested",
    chipTitleAr: "مقترح متابعة في الأسبوع الخامس",
    chipSubEn: "Early study-plan review · Supportive outreach",
    chipSubAr: "مراجعة مبكرة لخطة الدراسة · تواصل داعم",
    icon: IconCompass,
    accent: "#55b4bc",
  },
  {
    id: "care",
    tagEn: "02 · Human Advising",
    tagAr: "٠٢ · إرشاد إنساني",
    titleEn: "Built for advisors and students.",
    titleAr: "مصممة للمرشدين والطلاب معاً.",
    bodyEn:
      "Clear, compassionate feedback reports turn complex academic records into practical weekly steps — never cold labels or black-box scores.",
    bodyAr:
      "تقارير واضحة ولطيفة تحوّل البيانات الأكاديمية إلى خطوات أسبوعية عملية تدعم الطالب دون أحكام قاسية.",
    chipTitleEn: "Advisor meeting confirmed",
    chipTitleAr: "تم تأكيد جلسة الإرشاد",
    chipSubEn: "3 tailored goals shared with student",
    chipSubAr: "تمت مشاركة ٣ خطوات عملية مع الطالب",
    icon: IconCalendarHeart,
    accent: "#e68a5c",
  },
  {
    id: "impact",
    tagEn: "03 · Shared Progress",
    tagAr: "٠٣ · تقدّم ملموس",
    titleEn: "From first check-in to graduation.",
    titleAr: "من أول متابعة حتى التخرج.",
    bodyEn:
      "Follow every student's momentum across semesters with transparent what-if planning and campus-wide retention visibility.",
    bodyAr:
      "تابع تحسّن كل طالب عبر الفصول الدراسية مع محاكاة السيناريوهات ورؤية شاملة لاستمرارية الدفعة.",
    chipTitleEn: "Momentum back on track",
    chipTitleAr: "عودة المسار إلى الاستقرار",
    chipSubEn: "Follow-up logged · Next milestone set",
    chipSubAr: "تم توثيق المتابعة · تحديد الهدف القادم",
    icon: IconSparkles,
    accent: "#63c78d",
  },
];

/**
 * Animated semester trajectory arc — turns an early dip gently upward
 * into a steady graduation arc. Respects prefers-reduced-motion.
 */
function TrajectoryArc({
  activeIndex,
  isDark,
  reduceMotion,
}: {
  activeIndex: number;
  isDark: boolean;
  reduceMotion: boolean;
}) {
  const strokeMain = isDark ? "#55b4bc" : "#0e6b74";
  const strokeWarm = "#e68a5c";
  const gridLine = isDark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.10)";
  const nodePositions = [
    { cx: 88, cy: 96 },
    { cx: 190, cy: 76 },
    { cx: 306, cy: 36 },
  ];
  const activeNode = nodePositions[activeIndex] ?? { cx: 88, cy: 96 };

  return (
    <svg
      viewBox="0 0 360 132"
      width="100%"
      style={{ display: "block", overflow: "visible" }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="acadionArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={strokeWarm} stopOpacity="0.9" />
          <stop offset="48%" stopColor={strokeMain} stopOpacity="1" />
          <stop offset="100%" stopColor="#63c78d" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="acadionAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={strokeMain} stopOpacity={isDark ? "0.26" : "0.18"} />
          <stop offset="100%" stopColor={strokeMain} stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Subtle horizon baselines */}
      <line x1="16" y1="44" x2="344" y2="44" stroke={gridLine} strokeDasharray="3 5" />
      <line x1="16" y1="84" x2="344" y2="84" stroke={gridLine} strokeDasharray="3 5" />
      <line x1="16" y1="118" x2="344" y2="118" stroke={gridLine} />

      {/* Soft area beneath trajectory */}
      <path
        d="M 24 88 C 66 106, 114 106, 166 84 C 218 62, 260 44, 334 28 L 334 118 L 24 118 Z"
        fill="url(#acadionAreaGrad)"
      />

      {/* Main curved trajectory path */}
      <motion.path
        d="M 24 88 C 66 106, 114 106, 166 84 C 218 62, 260 44, 334 28"
        fill="none"
        stroke="url(#acadionArcGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
        initial={reduceMotion ? false : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* Milestone nodes */}
      {nodePositions.map((pt, idx) => {
        const isCurrent = idx === activeIndex;
        return (
          <g key={`${pt.cx}-${pt.cy}`}>
            {isCurrent && !reduceMotion && (
              <motion.circle
                cx={pt.cx}
                cy={pt.cy}
                r={14}
                fill={strokeMain}
                initial={{ opacity: 0.32, scale: 0.7 }}
                animate={{ opacity: [0.32, 0.08, 0.32], scale: [0.8, 1.35, 0.8] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            <circle
              cx={pt.cx}
              cy={pt.cy}
              r={isCurrent ? 6.5 : 4.5}
              fill={isCurrent ? "#ffffff" : strokeMain}
              stroke={isCurrent ? strokeMain : "transparent"}
              strokeWidth={isCurrent ? 2.5 : 0}
            />
          </g>
        );
      })}

      {/* Floating connector tick under active node */}
      <motion.line
        x1={activeNode.cx}
        x2={activeNode.cx}
        y1={activeNode.cy + 10}
        y2={118}
        stroke={strokeMain}
        strokeOpacity="0.45"
        strokeWidth="1.2"
        strokeDasharray="2 3"
        animate={{ x1: activeNode.cx, x2: activeNode.cx, y1: activeNode.cy + 10 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

export function AuthUniversityPanel({
  glassStyle,
}: {
  glassStyle?: React.CSSProperties;
}) {
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });
  const isDark = computedColorScheme === "dark";
  const reduceMotion = useReducedMotion() ?? false;
  const [activeIdx, setActiveIdx] = React.useState(0);

  React.useEffect(() => {
    if (reduceMotion) return undefined;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % STORY_SLIDES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  const slide = STORY_SLIDES[activeIdx] ?? STORY_SLIDES[0]!;
  const SlideIcon = slide.icon;

  return (
    <Box
      visibleFrom="md"
      style={{
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 52px",
        position: "relative",
        zIndex: 2,
      }}
    >
      <Stack gap="lg" maw={470} w="100%">
        {/* Prominent Glassy ACADION Brand Emblem */}
        <Group gap="md" align="center">
          <Box
            w={62}
            h={62}
            style={{
              borderRadius: 18,
              background: isDark
                ? "linear-gradient(145deg, rgba(255,255,255,0.14), rgba(12,24,28,0.62))"
                : "linear-gradient(145deg, rgba(255,255,255,0.92), rgba(232,244,245,0.78))",
              border: isDark
                ? "1px solid rgba(255, 255, 255, 0.22)"
                : "1px solid rgba(18, 112, 122, 0.22)",
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              boxShadow: isDark
                ? "inset 0 1px 0 rgba(255,255,255,0.28), 0 14px 32px -10px rgba(0,0,0,0.55)"
                : "inset 0 1px 0 rgba(255,255,255,0.95), 0 12px 28px -10px rgba(14,94,102,0.22)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <AcadionBrandMark size={42} variant="auto" />
          </Box>
          <Stack gap={4}>
            <Text
              fz={22}
              fw={900}
              lh={1}
              c={isDark ? "#f4fafa" : "#0e1b1d"}
              style={{ letterSpacing: "0.05em" }}
            >
              ACADION
            </Text>
            <Badge
              size="sm"
              radius="xl"
              variant="light"
              style={{
                backgroundColor: isDark
                  ? "rgba(12, 20, 24, 0.52)"
                  : "rgba(255, 255, 255, 0.72)",
                color: isDark ? "#cfeef0" : "#0e4d54",
                border: isDark
                  ? "1px solid rgba(255, 255, 255, 0.14)"
                  : "1px solid rgba(15, 23, 42, 0.12)",
                backdropFilter: "blur(12px)",
                textTransform: "none",
                fontWeight: 600,
              }}
            >
              {isAr ? "منصة الإنذار المبكر الجامعية" : "University Student Retention"}
            </Badge>
          </Stack>
        </Group>

        {/* Animated Editorial Headline & Copy */}
        <Box mih={148}>
          <AnimatePresence mode="wait">
            <motion.div
              key={slide.id}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            >
              <Stack gap="xs">
                <Text
                  fz={12}
                  fw={700}
                  tt="uppercase"
                  c={isDark ? "#7ad3d9" : "#0d636c"}
                  style={{ letterSpacing: isAr ? 0 : "0.1em" }}
                >
                  {isAr ? slide.tagAr : slide.tagEn}
                </Text>
                <Title
                  order={2}
                  fz={34}
                  fw={800}
                  lh={1.15}
                  c={isDark ? "#f4fafa" : "#0e1b1d"}
                  style={{
                    letterSpacing: "-0.03em",
                    textShadow: isDark ? "0 4px 24px rgba(0,0,0,0.32)" : "none",
                  }}
                >
                  {isAr ? slide.titleAr : slide.titleEn}
                </Title>
                <Text
                  fz={15}
                  lh={1.6}
                  c={isDark ? "rgba(232, 242, 243, 0.84)" : "rgba(17, 26, 27, 0.78)"}
                >
                  {isAr ? slide.bodyAr : slide.bodyEn}
                </Text>
              </Stack>
            </motion.div>
          </AnimatePresence>
        </Box>

        {/* Glassy Trajectory & Live Milestone Preview Card */}
        <Card
          p="lg"
          radius="lg"
          className="acadion-auth-glass-card"
          style={glassStyle}
        >
          <Stack gap="sm">
            <Group justify="space-between" align="center">
              <Text fz={12} fw={700} c="var(--acadion-text-secondary)">
                {isAr ? "مسار الدعم الأكاديمي خلال الفصل" : "Semester support trajectory"}
              </Text>
              <Badge
                size="xs"
                variant="light"
                color="teal"
                leftSection={<IconCheck size={11} />}
                style={{ textTransform: "none" }}
              >
                {isAr ? "دعم استباقي" : "Proactive care"}
              </Badge>
            </Group>

            <TrajectoryArc
              activeIndex={activeIdx}
              isDark={isDark}
              reduceMotion={reduceMotion}
            />

            <AnimatePresence mode="wait">
              <motion.div
                key={`chip-${slide.id}`}
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.28 }}
              >
                <Group
                  gap="sm"
                  p="xs"
                  style={{
                    borderRadius: 12,
                    backgroundColor: isDark
                      ? "rgba(255, 255, 255, 0.05)"
                      : "rgba(15, 23, 42, 0.04)",
                    border: isDark
                      ? "1px solid rgba(255, 255, 255, 0.08)"
                      : "1px solid rgba(15, 23, 42, 0.08)",
                  }}
                >
                  <Box
                    w={34}
                    h={34}
                    style={{
                      borderRadius: 10,
                      backgroundColor: `${slide.accent}24`,
                      color: slide.accent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <SlideIcon size={18} stroke={1.9} />
                  </Box>
                  <Box style={{ minWidth: 0 }}>
                    <Text fz={13} fw={700} lh={1.3}>
                      {isAr ? slide.chipTitleAr : slide.chipTitleEn}
                    </Text>
                    <Text fz={12} c="var(--acadion-text-secondary)" lh={1.35}>
                      {isAr ? slide.chipSubAr : slide.chipSubEn}
                    </Text>
                  </Box>
                </Group>
              </motion.div>
            </AnimatePresence>
          </Stack>
        </Card>

        {/* Interactive Story Stepper Pills */}
        <Group gap="xs">
          {STORY_SLIDES.map((item, idx) => {
            const active = idx === activeIdx;
            return (
              <UnstyledButton
                key={item.id}
                onClick={() => setActiveIdx(idx)}
                aria-label={isAr ? item.tagAr : item.tagEn}
                style={{
                  height: 8,
                  width: active ? 36 : 12,
                  borderRadius: 999,
                  backgroundColor: active
                    ? isDark
                      ? "#7ad3d9"
                      : "#0e6b74"
                    : isDark
                      ? "rgba(255, 255, 255, 0.24)"
                      : "rgba(15, 23, 42, 0.2)",
                  transition: "width 280ms cubic-bezier(0.22,1,0.36,1), background-color 200ms ease",
                }}
              />
            );
          })}
        </Group>
      </Stack>
    </Box>
  );
}
