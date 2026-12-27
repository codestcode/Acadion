import type { CaseStatus, RiskLevel, ServableModelKey } from "@/types/api";

export const COURSE_LABELS: Record<number, string> = {
  33: "Biofuel Production Technologies",
  171: "Animation & Multimedia Design",
  8014: "Social Service (Evening)",
  9003: "Agronomy",
  9070: "Communication Design",
  9085: "Veterinary Nursing",
  9119: "Informatics Engineering",
  9130: "Equinculture",
  9147: "Management",
  9238: "Social Service",
  9254: "Tourism",
  9500: "Nursing",
  9556: "Oral Hygiene",
  9670: "Advertising & Marketing Management",
  9773: "Journalism & Communication",
  9853: "Basic Education",
  9991: "Management (Evening)",
};

export const MARITAL_STATUS_LABELS: Record<number, string> = {
  1: "Single",
  2: "Married",
  3: "Widower",
  4: "Divorced",
  5: "Facto Union",
  6: "Legally Separated",
};

export const APPLICATION_MODE_LABELS: Record<number, string> = {
  1: "1st Phase — General Contingent",
  2: "Ordinance No. 612/93",
  5: "1st Phase — Azores Special",
  7: "Holders of Other Higher Courses",
  10: "Ordinance No. 854-B/99",
  15: "International Student (Bachelor)",
  16: "1st Phase — Madeira Special",
  17: "2nd Phase — General Contingent",
  18: "3rd Phase — General Contingent",
  26: "Ordinance No. 533-A/99 (Diff. Plan)",
  27: "Ordinance No. 533-A/99 (Other Inst.)",
  39: "Over 23 Years Old",
  42: "Transfer",
  43: "Change of Course",
  44: "Technological Specialization Diploma",
  51: "Change of Institution / Course",
  53: "Short Cycle Diploma Holder",
  57: "Change of Inst. / Course (Int'l)",
};

export const PREVIOUS_QUALIFICATION_LABELS: Record<number, string> = {
  1: "Secondary Education",
  2: "Higher Education — Bachelor's",
  3: "Higher Education — Degree",
  4: "Higher Education — Master's",
  5: "Higher Education — Doctorate",
  6: "Frequency of Higher Education",
  9: "12th Year — Not Completed",
  10: "11th Year — Not Completed",
  12: "Other — 11th Year",
  14: "10th Year of Schooling",
  15: "10th Year — Not Completed",
  19: "Basic Education 3rd Cycle",
  38: "Basic Education 2nd Cycle",
  39: "Technological Specialization",
  40: "Higher Education — Degree (1st Cycle)",
  42: "Professional Higher Technical",
  43: "Higher Education — Master (2nd Cycle)",
};

export const NATIONALITY_LABELS: Record<number, string> = {
  1: "Domestic (Portugal)",
  2: "German",
  6: "Spanish",
  11: "Italian",
  13: "Dutch",
  14: "English",
  17: "Lithuanian",
  21: "Angolan",
  22: "Cape Verdean",
  24: "Guinean",
  25: "Mozambican",
  26: "Santomean",
  32: "Turkish",
  41: "Brazilian",
  62: "Romanian",
  100: "Moldovan",
  101: "Mexican",
  103: "Ukrainian",
  105: "Russian",
  108: "Cuban",
  109: "Colombian",
};

export const PARENT_QUALIFICATION_LABELS: Record<number, string> = {
  1: "Secondary Education (12th Year)",
  2: "Higher Education — Bachelor's",
  3: "Higher Education — Degree",
  4: "Higher Education — Master's",
  5: "Higher Education — Doctorate",
  19: "Basic Education 3rd Cycle (9th-11th)",
  34: "Unknown",
  37: "Basic Education 1st Cycle (4th/5th)",
  38: "Basic Education 2nd Cycle (6th-8th)",
};

export const PARENT_OCCUPATION_LABELS: Record<number, string> = {
  0: "Student",
  1: "Legislative / Executive / Management",
  2: "Intellectual & Scientific Specialists",
  3: "Intermediate Technicians & Professions",
  4: "Administrative Staff",
  5: "Personal Services, Security & Sales",
  6: "Farmers & Skilled Agriculture",
  7: "Skilled Industry & Construction",
  8: "Machine Operators & Assembly",
  9: "Unskilled Workers",
  10: "Armed Forces",
  90: "Other Situation",
  99: "Unknown / Blank",
};

export const MODEL_DISPLAY_NAMES: Record<ServableModelKey, string> = {
  confirmed_lightgbm: "Graduation Forecast",
  lightgbm: "All-Students Early Check",
  quick_confirmed_lightgbm: "Quick Graduation Forecast",
  quick_lightgbm: "Quick Early Check",
  confirmed_ensemble: "Graduation Forecast (4-Model Ensemble)",
  ensemble: "Balanced Multi-Model Check",
  tabular_resnet: "Deep Pattern Check",
  mlp: "Neural Baseline Check",
};

export const MODEL_DISPLAY_NAMES_AR: Record<ServableModelKey, string> = {
  confirmed_lightgbm: "توقّع التخرج",
  lightgbm: "الفحص الشامل للدفعة",
  quick_confirmed_lightgbm: "توقّع التخرج السريع",
  quick_lightgbm: "الفحص السريع للدفعة",
  confirmed_ensemble: "توقّع التخرج (مُجمّع ٤ نماذج)",
  ensemble: "الفحص المتوازن متعدد النماذج",
  tabular_resnet: "فحص الأنماط العميقة",
  mlp: "الفحص العصبي القياسي",
};

export function getModelDisplayName(model: string, locale: "en" | "ar" = "en"): string {
  const key = model as ServableModelKey;
  if (locale === "ar") {
    return MODEL_DISPLAY_NAMES_AR[key] ?? MODEL_DISPLAY_NAMES[key] ?? model;
  }
  return MODEL_DISPLAY_NAMES[key] ?? model;
}

export const MODEL_SHORT_DESC: Record<ServableModelKey, string> = {
  confirmed_ensemble: "Highest accuracy (93.8%) · Predicts Graduation vs. Dropout",
  lightgbm: "Broad coverage (89.5%) · Covers every enrolled first-year student",
  quick_confirmed_lightgbm: "15 fields · 92.8% accuracy · Fast Graduation vs. Dropout check",
  quick_lightgbm: "15 fields · 88.6% accuracy · Fast check for any enrolled student",
  confirmed_lightgbm: "36 fields · 93.7% accuracy · Single fast tree for Graduation vs. Dropout",
  ensemble: "36 fields · 89.3% accuracy · Blends 4 models for All Students",
  tabular_resnet: "36 fields · 88.8% accuracy · Deep neural network for All Students",
  mlp: "36 fields · 88.6% accuracy · Standard neural baseline for All Students",
};

export const MODEL_SHORT_DESC_AR: Record<ServableModelKey, string> = {
  confirmed_ensemble: "الأعلى دقة (93.8%) · يتوقع التخرج مقابل ترك الدراسة",
  lightgbm: "تغطية شاملة (89.5%) · يشمل جميع طلاب السنة الأولى المسجلين",
  quick_confirmed_lightgbm: "١٥ حقلاً · دقة 92.8% · فحص سريع للتخرج مقابل ترك الدراسة",
  quick_lightgbm: "١٥ حقلاً · دقة 88.6% · فحص سريع لأي طالب مسجّل",
  confirmed_lightgbm: "٣٦ حقلاً · دقة 93.7% · نموذج شجري سريع للتخرج مقابل ترك الدراسة",
  ensemble: "٣٦ حقلاً · دقة 89.3% · يدمج ٤ نماذج لفحص جميع الطلاب",
  tabular_resnet: "٣٦ حقلاً · دقة 88.8% · شبكة عصبية عميقة لجميع الطلاب",
  mlp: "٣٦ حقلاً · دقة 88.6% · نموذج عصبي قياسي لجميع الطلاب",
};

export function isConfirmedModel(model: string): boolean {
  return (
    model === "confirmed_lightgbm" ||
    model === "confirmed_ensemble" ||
    model === "quick_confirmed_lightgbm"
  );
}

export function getPredictEndpoint(model: ServableModelKey): string {
  if (model === "quick_confirmed_lightgbm") return "/api/v1/predict/quick-confirmed";
  if (model === "quick_lightgbm") return "/api/v1/predict/quick";
  if (model === "confirmed_ensemble") return "/api/v1/predict/confirmed/ensemble";
  if (model === "confirmed_lightgbm") return "/api/v1/predict/confirmed/lightgbm";
  return `/api/v1/predict/${model}`;
}

export const MARITAL_STATUS_LABELS_AR: Record<number, string> = {
  1: "أعزب / عزباء",
  2: "متزوج / متزوجة",
  3: "أرمل / أرملة",
  4: "مطلّق / مطلّقة",
  5: "ارتباط غير رسمي",
  6: "منفصل قانونياً",
};

export const APPLICATION_MODE_LABELS_AR: Record<number, string> = {
  1: "المرحلة الأولى — القبول العام",
  2: "نظام خاص 612/93",
  5: "المرحلة الأولى — فئة خاصة (الأزور)",
  7: "حملة شهادات جامعية أخرى",
  10: "نظام خاص 854-B/99",
  15: "طالب دولي (بكالوريوس)",
  16: "المرحلة الأولى — فئة خاصة (ماديرا)",
  17: "المرحلة الثانية — القبول العام",
  18: "المرحلة الثالثة — القبول العام",
  26: "نظام خاص 533-A/99 (خطة مختلفة)",
  27: "نظام خاص 533-A/99 (جامعة أخرى)",
  39: "قبول فوق ٢٣ عاماً",
  42: "تحويل من جامعة أخرى",
  43: "تغيير التخصص",
  44: "دبلوم التخصص التقني",
  51: "تحويل جامعة أو تخصص",
  53: "حامل دبلوم قصير",
  57: "تحويل جامعة أو تخصص (دولي)",
};

export const PREVIOUS_QUALIFICATION_LABELS_AR: Record<number, string> = {
  1: "الثانوية العامة",
  2: "تعليم جامعي — بكالوريوس",
  3: "تعليم جامعي — درجة علمية",
  4: "دراسات عليا — ماجستير",
  5: "دراسات عليا — دكتوراه",
  6: "دراسة جامعية سابقة",
  9: "الصف الثاني عشر (غير مكتمل)",
  10: "الصف الحادي عشر (غير مكتمل)",
  12: "مؤهل آخر — الصف الحادي عشر",
  14: "الصف العاشر",
  15: "الصف العاشر (غير مكتمل)",
  19: "التعليم الأساسي — المرحلة الثالثة",
  38: "التعليم الأساسي — المرحلة الثانية",
  39: "تخصص تقني",
  40: "درجة جامعية أولى",
  42: "دبلوم تقني عالٍ",
  43: "ماجستير (المرحلة الثانية)",
};

export const NATIONALITY_LABELS_AR: Record<number, string> = {
  1: "محلي (البرتغال)",
  2: "ألماني",
  6: "إسباني",
  11: "إيطالي",
  13: "هولندي",
  14: "بريطاني",
  17: "ليتواني",
  21: "أنغولي",
  22: "من الرأس الأخضر",
  24: "غيني",
  25: "موزمبيقي",
  26: "من ساو تومي",
  32: "تركي",
  41: "برازيلي",
  62: "روماني",
  100: "مولدوفي",
  101: "مكسيكي",
  103: "أوكراني",
  105: "روسي",
  108: "كوبي",
  109: "كولومبي",
};

export const PARENT_QUALIFICATION_LABELS_AR: Record<number, string> = {
  1: "الثانوية العامة",
  2: "بكالوريوس",
  3: "شهادة جامعية",
  4: "ماجستير",
  5: "دكتوراه",
  19: "التعليم الإعدادي (الصف ٩–١١)",
  34: "غير معروف",
  37: "التعليم الابتدائي (الصف ٤–٥)",
  38: "التعليم المتوسط (الصف ٦–٨)",
};

export const PARENT_OCCUPATION_LABELS_AR: Record<number, string> = {
  0: "طالب",
  1: "إدارة تنفيذية وتشريعية",
  2: "تخصصات علمية وفكرية",
  3: "فنيون ومهن مساعدة",
  4: "موظفون إداريون",
  5: "خدمات شخصية وأمن ومبيعات",
  6: "الزراعة والأعمال الميدانية",
  7: "الصناعة والبناء",
  8: "تشغيل الآلات والتجميع",
  9: "أعمال غير متخصصة",
  10: "القوات المسلحة",
  90: "وضع آخر",
  99: "غير معروف",
};

export const COURSE_LABELS_AR: Record<number, string> = {
  33: "تقنيات إنتاج الوقود الحيوي",
  171: "الرسوم المتحركة وتصميم الوسائط",
  8014: "الخدمة الاجتماعية (مسائي)",
  9003: "العلوم الزراعية",
  9070: "تصميم الاتصال",
  9085: "التمريض البيطري",
  9119: "هندسة المعلوماتية",
  9130: "علوم الفروسية",
  9147: "الإدارة",
  9238: "الخدمة الاجتماعية",
  9254: "السياحة",
  9500: "التمريض",
  9556: "صحة الفم والأسنان",
  9670: "إدارة الإعلان والتسويق",
  9773: "الصحافة والاتصال",
  9853: "التعليم الأساسي",
  9991: "الإدارة (مسائي)",
};

export const ROLE_LABELS_EN: Record<string, string> = {
  admin: "Admin",
  advisor: "Professor (Advisor)",
  viewer: "Student",
};

export const ROLE_LABELS_AR: Record<string, string> = {
  admin: "مدير النظام",
  advisor: "المرشد الأكاديمي",
  viewer: "طالب",
};

export const RISK_LABELS_AR: Record<RiskLevel, string> = {
  low: "خطر منخفض",
  medium: "خطر متوسط",
  high: "خطر مرتفع",
};

export const CASE_STATUS_LABELS_AR: Record<CaseStatus, string> = {
  new: "جديدة",
  contacted: "تم التواصل",
  in_progress: "قيد المتابعة",
  resolved: "تم الحل",
  dropped_out: "ترك الدراسة",
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
};

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  new: "New",
  contacted: "Contacted",
  in_progress: "In progress",
  resolved: "Resolved",
  dropped_out: "Dropped out",
};

export function getCourseLabel(code: number, locale: "en" | "ar" = "en"): string {
  if (locale === "ar") {
    return COURSE_LABELS_AR[code] ?? `برنامج ${code}`;
  }
  return COURSE_LABELS[code] ?? `Course ${code}`;
}

export function getRiskLabel(level: RiskLevel, locale: "en" | "ar" = "en"): string {
  return locale === "ar" ? RISK_LABELS_AR[level] : RISK_LABELS[level];
}

export function getCaseStatusLabel(status: CaseStatus, locale: "en" | "ar" = "en"): string {
  return locale === "ar" ? CASE_STATUS_LABELS_AR[status] : CASE_STATUS_LABELS[status];
}

export function getRoleLabel(role: string, locale: "en" | "ar" = "en"): string {
  return locale === "ar"
    ? (ROLE_LABELS_AR[role] ?? role)
    : (ROLE_LABELS_EN[role] ?? role);
}

export function getOptionLabel(map: Record<number, string>, code: number, fallbackPrefix = "Code"): string {
  return map[code] ?? `${fallbackPrefix} ${code}`;
}

export function translateReason(
  reason: { code: string; label: string },
  locale: "en" | "ar" = "en"
): string {
  if (locale !== "ar") return reason.label;

  const { code, label } = reason;
  if (code === "zero_approved_sem2") {
    const m = label.match(/of\s+(\d+)/i);
    return m
      ? `لم يجتز أي مقرر من أصل ${m[1]} في الفصل الثاني (نسبة النجاح 0%)`
      : "لم يجتز أي مقرر في الفصل الثاني (نسبة النجاح 0%)";
  }
  if (code === "low_sem2_pass_rate") {
    const m = label.match(/Passed\s+(\d+)\s+of\s+(\d+).*?\(([\d.]+)%/i);
    return m
      ? `اجتاز ${m[1]} من أصل ${m[2]} مقررات في الفصل الثاني (نسبة النجاح ${m[3]}%)`
      : "انخفاض نسبة النجاح في الفصل الثاني (أقل من 50%)";
  }
  if (code === "sem1_to_sem2_drop") {
    const m = label.match(/dropped\s+(\d+).*?\((\d+)%\).*?\((\d+)%\)/i);
    return m
      ? `تراجعت نسبة النجاح بمقدار ${m[1]} نقطة مئوية من الفصل الأول (${m[2]}%) إلى الفصل الثاني (${m[3]}%)`
      : "تراجع نسبة النجاح بين الفصل الأول والفصل الثاني";
  }
  if (code === "sem1_to_sem2_grade_drop") {
    return "انخفاض متوسط الدرجات بين الفصل الأول والفصل الثاني";
  }
  if (code === "tuition_overdue") {
    return "الرسوم الدراسية غير مسدّدة في موعدها";
  }
  if (code === "debtor") {
    return "توجد مديونية مالية مستحقة للجامعة";
  }
  if (code === "no_scholarship") {
    return "لا توجد منحة دراسية مسجلة لتخفيف العبء المالي";
  }
  if (code === "older_age") {
    const m = label.match(/(\d+)/);
    return m
      ? `العمر عند الالتحاق (${m[1]} عاماً) قد يصاحبه التزامات إضافية`
      : "العمر عند الالتحاق 25 عاماً فأكثر";
  }
  if (code === "strong_sem2_pass_rate") {
    return "نسبة نجاح قوية في الفصل الدراسي الثاني";
  }
  if (code === "scholarship_support") {
    return "يحصل على منحة دراسية تدعم استمراريته";
  }
  if (code === "tuition_current") {
    return "الرسوم الدراسية مسدّدة بانتظام";
  }
  return label;
}

export function translateIntervention(
  category: string,
  action: string | undefined,
  locale: "en" | "ar" = "en"
): { category: string; action?: string } {
  if (locale !== "ar") return { category, action };
  const lower = category.toLowerCase();
  if (lower.includes("urgent")) {
    return {
      category: "متابعة عاجلة من المرشد الأكاديمي",
      action: action ? "تواصل فردي عاجل خلال ٤٨ ساعة لوضع خطة دعم مخصصة" : undefined,
    };
  }
  if (lower.includes("financial")) {
    return {
      category: "دعم مالي",
      action: action ? "إحالة إلى مكتب المساعدات المالية لترتيب خطة سداد أو منحة طارئة" : undefined,
    };
  }
  if (lower.includes("academic")) {
    return {
      category: "دعم أكاديمي",
      action: action ? "تحديد جلسات تقوية ومراجعة خطة الدراسة مع المرشد الأكاديمي" : undefined,
    };
  }
  return { category, action };
}
