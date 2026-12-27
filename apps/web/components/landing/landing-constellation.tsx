"use client";

import * as React from "react";
import type { LandingCopy, LandingLocale } from "./landing-content";
import s from "./landing-dark.module.css";

type Tier = "high" | "medium" | "low";

interface CohortDot {
  id: string;
  programEn: string;
  programAr: string;
  tier: Tier;
  sem2Pass: string;
  noteEn: string;
  noteAr: string;
}

const COHORT_DOTS: CohortDot[] = [
  { id: "STU-101", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "high", sem2Pass: "33%", noteEn: "Schedule advisor check-in and tutoring review.", noteAr: "جدولة جلسة إرشاد ومراجعة دروس الدعم." },
  { id: "STU-102", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "high", sem2Pass: "40%", noteEn: "Review missed coursework and study workload.", noteAr: "مراجعة المقررات المتعثرة وتوزيع العبء الدراسي." },
  { id: "STU-103", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "medium", sem2Pass: "67%", noteEn: "Send supportive mid-semester check-in.", noteAr: "إرسال متابعة داعمة في منتصف الفصل." },
  { id: "STU-104", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "low", sem2Pass: "100%", noteEn: "On track — keep regular advising schedule.", noteAr: "المسار مستقر — الاستمرار في المتابعة الدورية." },
  { id: "STU-105", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "low", sem2Pass: "83%", noteEn: "Steady progress across enrolled courses.", noteAr: "تقدّم ثابت في المقررات المسجلة." },
  { id: "STU-106", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "medium", sem2Pass: "60%", noteEn: "Check financial aid & exam preparation.", noteAr: "مراجعة الدعم المالي والاستعداد للاختبارات." },
  { id: "STU-107", programEn: "Informatics Engineering", programAr: "هندسة المعلوماتية", tier: "low", sem2Pass: "100%", noteEn: "Strong semester momentum.", noteAr: "زخم دراسي ممتاز خلال الفصل." },

  { id: "STU-201", programEn: "Nursing", programAr: "التمريض", tier: "low", sem2Pass: "100%", noteEn: "On track — no urgent action needed.", noteAr: "المسار مستقر — لا حاجة لتدخل عاجل." },
  { id: "STU-202", programEn: "Nursing", programAr: "التمريض", tier: "medium", sem2Pass: "67%", noteEn: "Recommend clinical lab study group.", noteAr: "اقتراح الانضمام لمجموعة مراجعة عملية." },
  { id: "STU-203", programEn: "Nursing", programAr: "التمريض", tier: "low", sem2Pass: "83%", noteEn: "Steady attendance and grades.", noteAr: "انتظام جيد ودرجات مستقرة." },
  { id: "STU-204", programEn: "Nursing", programAr: "التمريض", tier: "high", sem2Pass: "33%", noteEn: "Prioritize advisor meeting this week.", noteAr: "أولوية لعقد لقاء إرشادي هذا الأسبوع." },
  { id: "STU-205", programEn: "Nursing", programAr: "التمريض", tier: "low", sem2Pass: "100%", noteEn: "Strong course completion rate.", noteAr: "نسبة إنجاز عالية للمقررات." },
  { id: "STU-206", programEn: "Nursing", programAr: "التمريض", tier: "low", sem2Pass: "100%", noteEn: "On track for next semester.", noteAr: "جاهز للانتقال للفصل القادم بثبات." },

  { id: "STU-301", programEn: "Management", programAr: "الإدارة", tier: "high", sem2Pass: "25%", noteEn: "Offer 1-on-1 study plan & financial guidance.", noteAr: "تقديم خطة دراسية فردية وإرشاد مالي." },
  { id: "STU-302", programEn: "Management", programAr: "الإدارة", tier: "medium", sem2Pass: "50%", noteEn: "Follow up on Semester 2 midterm results.", noteAr: "متابعة نتائج منتصف الفصل الثاني." },
  { id: "STU-303", programEn: "Management", programAr: "الإدارة", tier: "low", sem2Pass: "83%", noteEn: "Consistent academic standing.", noteAr: "أداء أكاديمي متوازن ومستقر." },
  { id: "STU-304", programEn: "Management", programAr: "الإدارة", tier: "low", sem2Pass: "100%", noteEn: "On track — routine advising check.", noteAr: "المسار مستقر — متابعة اعتيادية." },
  { id: "STU-305", programEn: "Management", programAr: "الإدارة", tier: "high", sem2Pass: "33%", noteEn: "Open advising case and send supportive PDF.", noteAr: "فتح حالة متابعة وإرسال التقرير الداعم." },
  { id: "STU-306", programEn: "Management", programAr: "الإدارة", tier: "low", sem2Pass: "83%", noteEn: "Good pass rate across modules.", noteAr: "نسبة نجاح جيدة في المقررات." },

  { id: "STU-401", programEn: "Social Service", programAr: "الخدمة الاجتماعية", tier: "low", sem2Pass: "100%", noteEn: "On track across all enrolled credits.", noteAr: "تقدّم منتظم في جميع الساعات المسجلة." },
  { id: "STU-402", programEn: "Social Service", programAr: "الخدمة الاجتماعية", tier: "low", sem2Pass: "83%", noteEn: "Steady first-year adaptation.", noteAr: "تكيّف جيد خلال السنة الأولى." },
  { id: "STU-403", programEn: "Social Service", programAr: "الخدمة الاجتماعية", tier: "medium", sem2Pass: "67%", noteEn: "Check in before final exam period.", noteAr: "تواصل استباقي قبل فترة الاختبارات النهائية." },
  { id: "STU-404", programEn: "Social Service", programAr: "الخدمة الاجتماعية", tier: "high", sem2Pass: "33%", noteEn: "Connect with advisor and academic support.", noteAr: "الربط مع المرشد الأكاديمي ومركز الدعم." },
  { id: "STU-405", programEn: "Social Service", programAr: "الخدمة الاجتماعية", tier: "low", sem2Pass: "100%", noteEn: "Strong semester performance.", noteAr: "أداء فصلي متميز." },
];

export function LandingConstellation({
  copy,
  locale,
}: {
  copy: LandingCopy["constellation"];
  locale: LandingLocale;
}) {
  const isAr = locale === "ar";
  const [filter, setFilter] = React.useState<"all" | Tier>("all");
  const [selectedId, setSelectedId] = React.useState<string>("STU-101");

  const selected = COHORT_DOTS.find((d) => d.id === selectedId) ?? COHORT_DOTS[0]!;

  const groups = React.useMemo(() => {
    const map = new Map<string, CohortDot[]>();
    for (const d of COHORT_DOTS) {
      const key = isAr ? d.programAr : d.programEn;
      const list = map.get(key) ?? [];
      list.push(d);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [isAr]);

  const counts = React.useMemo(
    () => ({
      all: COHORT_DOTS.length,
      high: COHORT_DOTS.filter((d) => d.tier === "high").length,
      medium: COHORT_DOTS.filter((d) => d.tier === "medium").length,
      low: COHORT_DOTS.filter((d) => d.tier === "low").length,
    }),
    []
  );

  const tierLabel = (tier: Tier) =>
    tier === "high"
      ? copy.tierHigh
      : tier === "medium"
        ? copy.tierMedium
        : copy.tierLow;

  return (
    <section className={s.wrap} aria-labelledby="constellation-heading">
      <div className={s.constHead}>
        <div>
          <p className={s.label}>{copy.label}</p>
          <h2 id="constellation-heading" style={{ marginTop: 14 }}>
            {copy.title}
          </h2>
          <p style={{ marginTop: 12, maxWidth: "56ch" }}>{copy.lead}</p>
        </div>

        <div className={s.constFilters} role="group" aria-label="Risk tier filter">
          {(
            [
              { id: "all", label: copy.filterAll, count: counts.all },
              { id: "high", label: copy.filterHigh, count: counts.high },
              { id: "medium", label: copy.filterMedium, count: counts.medium },
              { id: "low", label: copy.filterLow, count: counts.low },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={s.constFilterBtn}
              data-on={filter === btn.id ? "true" : "false"}
              onClick={() => setFilter(btn.id)}
            >
              <span>{btn.label}</span>
              <small>{btn.count}</small>
            </button>
          ))}
        </div>
      </div>

      <div className={s.constShell}>
        <div className={s.constClusters}>
          {groups.map(([program, dots]) => (
            <div key={program} className={s.constCluster}>
              <div className={s.constClusterHead}>
                <span>{program}</span>
                <small>{dots.length}</small>
              </div>
              <div className={s.constDots}>
                {dots.map((dot) => {
                  const dimmed = filter !== "all" && dot.tier !== filter;
                  return (
                    <button
                      key={dot.id}
                      type="button"
                      className={s.constDot}
                      data-tier={dot.tier}
                      data-selected={dot.id === selected.id ? "true" : "false"}
                      data-dim={dimmed ? "true" : "false"}
                      aria-label={`${dot.id} — ${isAr ? dot.programAr : dot.programEn} (${tierLabel(dot.tier)})`}
                      onClick={() => setSelectedId(dot.id)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <aside className={s.constInspector} aria-live="polite">
          <span className={s.constTier} data-tier={selected.tier}>
            {tierLabel(selected.tier)}
          </span>
          <div>
            <h3>{selected.id}</h3>
            <p style={{ marginTop: 4, fontSize: 13.5 }}>
              {isAr ? selected.programAr : selected.programEn}
            </p>
          </div>
          <div className={s.constMetric}>
            <small>{copy.semesterLabel}</small>
            <strong>{selected.sem2Pass}</strong>
          </div>
          <div>
            <small className={s.constNoteLabel}>{copy.selectedNote}</small>
            <p style={{ marginTop: 6, fontSize: 14 }}>
              {isAr ? selected.noteAr : selected.noteEn}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}
