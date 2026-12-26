"use client";

import * as React from "react";
import { ActionIcon, Badge, Box, Group, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useI18n } from "@/components/providers";

interface DecorativeNode {
  id: number;
  cx: number;
  cy: number;
  r: number;
  tier: "low" | "medium" | "high" | "accent";
  delay: number;
  driftY: number;
}

/**
 * Purely decorative student-dot constellation (zero real student data).
 * Grouped into 4 visual clusters to evoke academic cohorts.
 */
const DECORATIVE_NODES: DecorativeNode[] = [
  // Cluster 1 (top-left)
  { id: 1, cx: 92, cy: 76, r: 4.5, tier: "low", delay: 0.0, driftY: 3 },
  { id: 2, cx: 128, cy: 56, r: 3.5, tier: "accent", delay: 0.4, driftY: -3 },
  { id: 3, cx: 148, cy: 96, r: 5.5, tier: "high", delay: 0.8, driftY: 4 },
  { id: 4, cx: 74, cy: 118, r: 3.5, tier: "low", delay: 1.1, driftY: -2 },
  { id: 5, cx: 118, cy: 126, r: 4, tier: "medium", delay: 0.3, driftY: 3 },
  { id: 6, cx: 168, cy: 68, r: 3.5, tier: "low", delay: 0.9, driftY: -3 },
  // Cluster 2 (center-top)
  { id: 7, cx: 256, cy: 62, r: 4.5, tier: "accent", delay: 0.2, driftY: 3 },
  { id: 8, cx: 292, cy: 84, r: 6, tier: "medium", delay: 0.6, driftY: -4 },
  { id: 9, cx: 232, cy: 108, r: 4, tier: "low", delay: 1.0, driftY: 2 },
  { id: 10, cx: 278, cy: 134, r: 4.5, tier: "low", delay: 0.5, driftY: -3 },
  { id: 11, cx: 324, cy: 58, r: 3.5, tier: "low", delay: 1.3, driftY: 3 },
  { id: 12, cx: 316, cy: 118, r: 5, tier: "high", delay: 0.1, driftY: -3 },
  // Cluster 3 (right)
  { id: 13, cx: 422, cy: 74, r: 5, tier: "low", delay: 0.7, driftY: 4 },
  { id: 14, cx: 464, cy: 98, r: 4, tier: "accent", delay: 0.2, driftY: -3 },
  { id: 15, cx: 404, cy: 124, r: 4.5, tier: "medium", delay: 0.9, driftY: 3 },
  { id: 16, cx: 452, cy: 148, r: 6, tier: "high", delay: 0.4, driftY: -4 },
  { id: 17, cx: 492, cy: 126, r: 3.5, tier: "low", delay: 1.2, driftY: 2 },
  { id: 18, cx: 434, cy: 178, r: 4, tier: "low", delay: 0.6, driftY: -2 },
  // Cluster 4 (bottom-center)
  { id: 19, cx: 188, cy: 204, r: 4.5, tier: "low", delay: 0.3, driftY: 3 },
  { id: 20, cx: 234, cy: 222, r: 5.5, tier: "accent", delay: 0.8, driftY: -4 },
  { id: 21, cx: 282, cy: 196, r: 4, tier: "medium", delay: 0.1, driftY: 3 },
  { id: 22, cx: 332, cy: 214, r: 5, tier: "low", delay: 0.5, driftY: -3 },
  { id: 23, cx: 144, cy: 230, r: 3.5, tier: "low", delay: 1.1, driftY: 2 },
  { id: 24, cx: 374, cy: 226, r: 4.5, tier: "medium", delay: 0.7, driftY: -3 },
];

const DECORATIVE_EDGES: Array<[number, number]> = [
  [1, 2], [2, 3], [1, 5], [3, 5], [4, 5], [2, 6],
  [7, 8], [8, 12], [7, 9], [9, 10], [8, 10], [8, 11],
  [13, 14], [13, 15], [15, 16], [14, 17], [16, 18], [16, 17],
  [19, 20], [20, 21], [21, 22], [19, 23], [22, 24],
  // Cross-cluster links
  [3, 9], [12, 15], [10, 21], [15, 22],
];

const TIER_FILL: Record<DecorativeNode["tier"], string> = {
  low: "#63C78D",
  medium: "#E6A54A",
  high: "#F08080",
  accent: "#55B4BC",
};

interface CarouselSlide {
  badgeEn: string;
  badgeAr: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  statValue: string;
  statLabelEn: string;
  statLabelAr: string;
}

const SLIDES: CarouselSlide[] = [
  {
    badgeEn: "Early-Warning Intelligence",
    badgeAr: "الإنذار المبكر الذكي",
    titleEn: "Spot at-risk students before mid-semester drift.",
    titleAr: "اكتشف الطلاب المعرضين للتعثر قبل منتصف الفصل الدراسي.",
    bodyEn:
      "Compare All-Students (89.5% Acc) and Confirmed Outcomes (93.8% Acc) models built on 36→62 leakage-free academic & financial features.",
    bodyAr:
      "قارن بين نماذج جميع الطلاب (دقة 89.5%) والنتائج المؤكدة (دقة 93.8%) المبنية على 62 ميزة أكاديمية ومالية موثقة.",
    statValue: "93.8%",
    statLabelEn: "Confirmed Outcomes Accuracy",
    statLabelAr: "دقة نماذج النتائج المؤكدة",
  },
  {
    badgeEn: "Explainable Interventions",
    badgeAr: "تدخلات قابلة للتفسير",
    titleEn: "Turn risk probabilities into clear advising plans.",
    titleAr: "حوّل احتمالات المخاطر إلى خطط إرشاد واضحة وقابلة للتنفيذ.",
    bodyEn:
      "Every prediction includes plain-language risk drivers, LightGBM SHAP attributions, and live What-If simulations showing what helps most.",
    bodyAr:
      "كل تقييم يتضمن أسباب الخطر بلغة واضحة ومساهمات SHAP ومحاكاة فورية لأثر خطط الدعم الأكاديمي والمالي.",
    statValue: "6 Models",
    statLabelEn: "Calibrated ML & Deep Learning",
    statLabelAr: "نماذج تعلم آلي وعميق معتمدة",
  },
  {
    badgeEn: "Advisor-First Governance",
    badgeAr: "حوكمة تضع المرشد أولاً",
    titleEn: "Human judgment supported by printable A4 briefings.",
    titleAr: "قرار إنساني مدعوم بتقارير PDF جاهزة للطباعة والمشاركة.",
    bodyEn:
      "Manage outreach cases, log advisor notes, and export audit-logged student reports. Predictions never trigger automatic penalties.",
    bodyAr:
      "أدر حالات التدخل وسجّل ملاحظات المرشدين وصدّر تقارير الطلاب. التنبؤات تدعم المرشد ولا تفرض أي عقوبات تلقائية.",
    statValue: "A4 PDF",
    statLabelEn: "Audit-Logged Case Reports",
    statLabelAr: "تقارير حالات موثقة في السجل",
  },
];

export function AuthConstellationPanel() {
  const { locale, isRtl } = useI18n();
  const reduceMotion = useReducedMotion();
  const [slideIdx, setSlideIdx] = React.useState(0);

  React.useEffect(() => {
    if (reduceMotion) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [reduceMotion]);

  const activeSlide = SLIDES[slideIdx] ?? SLIDES[0]!;
  const nodeMap = React.useMemo(
    () => new Map(DECORATIVE_NODES.map((n) => [n.id, n])),
    []
  );

  return (
    <Box
      className="hd-hero-slab"
      p={{ base: "xl", sm: 32 }}
      style={{
        borderRadius: 22,
        height: "100%",
        minHeight: 540,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 24,
      }}
    >
      {/* Top Brand Header */}
      <Group justify="space-between" align="center" wrap="nowrap">
        <Group gap="sm" wrap="nowrap">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect
              x="2.5"
              y="2.5"
              width="27"
              height="27"
              rx="8.5"
              stroke="#55B4BC"
              strokeWidth="2.5"
              fill="#072428"
            />
            <path
              d="M16 8.5L22.5 22.5H19.4L18 19.2H14L12.6 22.5H9.5L16 8.5ZM16 13L14.9 16.4H17.1L16 13Z"
              fill="#EEF7F7"
            />
          </svg>
          <Box>
            <Text fz={18} fw={800} c="#EEF7F7" lh={1.1} style={{ letterSpacing: "-0.03em" }}>
              ACADION
            </Text>
            <Text fz={11.5} c="#C5E0E1">
              {locale === "ar"
                ? "منصة الإنذار المبكر للإرشاد الأكاديمي"
                : "Academic Advising Early-Warning Platform"}
            </Text>
          </Box>
        </Group>

        <Badge
          size="sm"
          variant="light"
          styles={{
            root: {
              backgroundColor: "rgba(85, 180, 188, 0.16)",
              color: "#C6F1F3",
              border: "1px solid rgba(85, 180, 188, 0.3)",
              textTransform: "none",
              fontWeight: 700,
            },
          }}
        >
          {activeSlide.statValue} · {locale === "ar" ? activeSlide.statLabelAr : activeSlide.statLabelEn}
        </Badge>
      </Group>

      {/* Center Decorative Student-Dot Constellation */}
      <Box
        my="xs"
        p="sm"
        style={{
          borderRadius: 16,
          backgroundColor: "rgba(7, 36, 40, 0.55)",
          border: "1px solid rgba(238, 247, 247, 0.1)",
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 560 268" width="100%" style={{ display: "block", overflow: "visible" }}>
          {/* Connecting edges */}
          {DECORATIVE_EDGES.map(([aId, bId], idx) => {
            const a = nodeMap.get(aId);
            const b = nodeMap.get(bId);
            if (!a || !b) return null;
            return (
              <line
                key={idx}
                x1={a.cx}
                y1={a.cy}
                x2={b.cx}
                y2={b.cy}
                stroke="rgba(197, 224, 225, 0.16)"
                strokeWidth="1.2"
              />
            );
          })}

          {/* Decorative student dots */}
          {DECORATIVE_NODES.map((node) => {
            const fill = TIER_FILL[node.tier];
            if (reduceMotion) {
              return (
                <g key={node.id}>
                  <circle cx={node.cx} cy={node.cy} r={node.r + 4} fill={fill} opacity={0.14} />
                  <circle cx={node.cx} cy={node.cy} r={node.r} fill={fill} />
                </g>
              );
            }
            return (
              <motion.g
                key={node.id}
                animate={{ y: [0, node.driftY, 0] }}
                transition={{
                  duration: 4.5 + (node.id % 3),
                  delay: node.delay,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              >
                <motion.circle
                  cx={node.cx}
                  cy={node.cy}
                  r={node.r + 4.5}
                  fill={fill}
                  animate={{ opacity: [0.1, 0.26, 0.1] }}
                  transition={{
                    duration: 3.4,
                    delay: node.delay,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
                <circle cx={node.cx} cy={node.cy} r={node.r} fill={fill} />
              </motion.g>
            );
          })}
        </svg>

        <Group justify="space-between" px="xs" pt={4}>
          <Group gap="md">
            <Group gap={6}>
              <Box w={7} h={7} style={{ borderRadius: "50%", backgroundColor: "#63C78D" }} />
              <Text fz={11} c="#C5E0E1">
                {locale === "ar" ? "خطر منخفض" : "Low risk"}
              </Text>
            </Group>
            <Group gap={6}>
              <Box w={7} h={7} style={{ borderRadius: "50%", backgroundColor: "#E6A54A" }} />
              <Text fz={11} c="#C5E0E1">
                {locale === "ar" ? "خطر متوسط" : "Medium risk"}
              </Text>
            </Group>
            <Group gap={6}>
              <Box w={7} h={7} style={{ borderRadius: "50%", backgroundColor: "#F08080" }} />
              <Text fz={11} c="#C5E0E1">
                {locale === "ar" ? "خطر مرتفع" : "High risk"}
              </Text>
            </Group>
          </Group>
          <Text fz={11} c="rgba(197, 224, 225, 0.65)">
            {locale === "ar" ? "رسم توضيحي" : "Illustrative cohort view"}
          </Text>
        </Group>
      </Box>

      {/* Bottom BoardUI Media Carousel Copy + Controls */}
      <Stack gap="md">
        <Box mih={118}>
          <AnimatePresence mode="wait">
            <motion.div
              key={slideIdx}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <Text
                fz={11.5}
                fw={700}
                tt="uppercase"
                c="#55B4BC"
                style={{ letterSpacing: "0.08em" }}
              >
                {locale === "ar" ? activeSlide.badgeAr : activeSlide.badgeEn}
              </Text>
              <Title order={2} fz={{ base: 22, sm: 25 }} fw={800} c="#FFFFFF" lh={1.2} mt={6}>
                {locale === "ar" ? activeSlide.titleAr : activeSlide.titleEn}
              </Title>
              <Text fz={13.5} c="#C5E0E1" lh={1.55} mt={8}>
                {locale === "ar" ? activeSlide.bodyAr : activeSlide.bodyEn}
              </Text>
            </motion.div>
          </AnimatePresence>
        </Box>

        <Group justify="space-between" align="center">
          {/* Carousel indicator pills */}
          <Group gap={6} role="tablist" aria-label="Feature highlights">
            {SLIDES.map((s, idx) => {
              const active = idx === slideIdx;
              return (
                <UnstyledButton
                  key={s.badgeEn}
                  role="tab"
                  aria-selected={active}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setSlideIdx(idx)}
                  style={{
                    height: 6,
                    width: active ? 26 : 8,
                    borderRadius: 999,
                    backgroundColor: active ? "#55B4BC" : "rgba(238, 247, 247, 0.25)",
                    transition: "width 220ms ease, background-color 220ms ease",
                  }}
                />
              );
            })}
          </Group>

          <Group gap={6}>
            <ActionIcon
              variant="subtle"
              size="sm"
              radius="md"
              aria-label="Previous highlight"
              onClick={() => setSlideIdx((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)}
              styles={{
                root: {
                  color: "#EEF7F7",
                  border: "1px solid rgba(238, 247, 247, 0.2)",
                },
              }}
            >
              {isRtl ? <IconChevronRight size={15} /> : <IconChevronLeft size={15} />}
            </ActionIcon>
            <ActionIcon
              variant="subtle"
              size="sm"
              radius="md"
              aria-label="Next highlight"
              onClick={() => setSlideIdx((prev) => (prev + 1) % SLIDES.length)}
              styles={{
                root: {
                  color: "#EEF7F7",
                  border: "1px solid rgba(238, 247, 247, 0.2)",
                },
              }}
            >
              {isRtl ? <IconChevronLeft size={15} /> : <IconChevronRight size={15} />}
            </ActionIcon>
          </Group>
        </Group>
      </Stack>
    </Box>
  );
}
