/**
 * Automated i18n parity and glossary test.
 * Fails (exit code 1) if:
 *  - Any key in TRANSLATIONS.en is missing from TRANSLATIONS.ar (or vice versa)
 *  - Any translation value is empty
 *  - Any course code in COURSE_LABELS is missing from COURSE_LABELS_AR
 *  - Any mandatory Arabic glossary term is missing
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const i18nSrc = fs.readFileSync(path.join(root, "lib", "i18n.ts"), "utf-8");
const labelsSrc = fs.readFileSync(path.join(root, "lib", "labels.ts"), "utf-8");

function extractObjectKeys(src, blockMarker) {
  const start = src.indexOf(blockMarker);
  if (start === -1) throw new Error(`Could not find marker: ${blockMarker}`);
  let depth = 0;
  let i = src.indexOf("{", start);
  const bodyStart = i + 1;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const body = src.slice(bodyStart, i);
  const keys = new Map();
  const re = /^\s*([a-zA-Z0-9_]+)\s*:\s*(?:"([^"]*)"|[\r\n]+\s*"([^"]*)")/gm;
  let m;
  while ((m = re.exec(body)) !== null) {
    keys.set(m[1], (m[2] ?? m[3] ?? "").trim());
  }
  return keys;
}

const enKeys = extractObjectKeys(i18nSrc, "en: {");
const arKeys = extractObjectKeys(i18nSrc, "ar: {");

const missingInAr = [...enKeys.keys()].filter((k) => !arKeys.has(k));
const missingInEn = [...arKeys.keys()].filter((k) => !enKeys.has(k));
const emptyInAr = [...arKeys.entries()].filter(([, v]) => !v).map(([k]) => k);
const emptyInEn = [...enKeys.entries()].filter(([, v]) => !v).map(([k]) => k);

// Check course labels parity
const courseEn = extractObjectKeys(labelsSrc, "COURSE_LABELS: Record<number, string> = {");
const courseAr = extractObjectKeys(labelsSrc, "COURSE_LABELS_AR: Record<number, string> = {");
const missingCoursesAr = [...courseEn.keys()].filter((k) => !courseAr.has(k));

// Check mandatory Arabic glossary terms
const mandatoryGlossary = [
  ["navOverview", "الرئيسية"],
  ["navCases", "حالات المتابعة"],
  ["highRisk", "خطر مرتفع"],
  ["mediumRisk", "خطر متوسط"],
  ["lowRisk", "خطر منخفض"],
  ["assigneeLabel", "المرشد الأكاديمي"],
];
const glossaryViolations = mandatoryGlossary
  .filter(([k, expected]) => arKeys.get(k) !== expected)
  .map(([k, expected]) => `${k}: expected "${expected}", got "${arKeys.get(k)}"`);

const failures = [];
if (missingInAr.length) failures.push(`Missing in AR: ${missingInAr.join(", ")}`);
if (missingInEn.length) failures.push(`Missing in EN: ${missingInEn.join(", ")}`);
if (emptyInAr.length) failures.push(`Empty in AR: ${emptyInAr.join(", ")}`);
if (emptyInEn.length) failures.push(`Empty in EN: ${emptyInEn.join(", ")}`);
if (missingCoursesAr.length) failures.push(`Missing courses in AR: ${missingCoursesAr.join(", ")}`);
if (glossaryViolations.length) failures.push(`Glossary mismatch: ${glossaryViolations.join("; ")}`);

if (failures.length > 0) {
  console.error("i18n check FAILED:\n - " + failures.join("\n - "));
  process.exit(1);
}

console.log(
  `i18n check PASSED: ${enKeys.size} EN/AR UI keys matched, ${courseEn.size} EN/AR course labels matched, all mandatory Arabic glossary terms verified.`
);
