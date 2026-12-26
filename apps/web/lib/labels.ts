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
  lightgbm: "LightGBM",
  ensemble: "Weighted Ensemble",
  mlp: "Regularized Tabular MLP",
  tabular_resnet: "Tabular ResNet",
  confirmed_ensemble: "Confirmed Ensemble",
  confirmed_lightgbm: "Confirmed LightGBM",
};

export const MODEL_SHORT_DESC: Record<ServableModelKey, string> = {
  lightgbm: "All Students · 89.5% Acc · 0.939 AUC",
  ensemble: "All Students · 89.3% Acc · 0.938 AUC",
  mlp: "All Students · 88.6% Acc · 0.937 AUC",
  tabular_resnet: "All Students · 88.8% Acc · 0.932 AUC",
  confirmed_ensemble: "Confirmed (Dropout vs Graduate) · 93.8% Acc · 0.976 AUC",
  confirmed_lightgbm: "Confirmed (Dropout vs Graduate) · 93.7% Acc · 0.974 AUC",
};

export function isConfirmedModel(model: string): boolean {
  return model === "confirmed_lightgbm" || model === "confirmed_ensemble";
}

export function getPredictEndpoint(model: ServableModelKey): string {
  if (model === "confirmed_ensemble") return "/api/v1/predict/confirmed/ensemble";
  if (model === "confirmed_lightgbm") return "/api/v1/predict/confirmed/lightgbm";
  return `/api/v1/predict/${model}`;
}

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
