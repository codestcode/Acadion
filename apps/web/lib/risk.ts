import type { RiskLevel, RiskThresholds } from "@/types/api";

// Mirrored from GET /api/v1/config on startup so frontend & backend never disagree.
let activeThresholds: RiskThresholds = {
  low_max: 0.4,
  high_min: 0.7,
};

export function setRiskThresholds(thresholds: RiskThresholds): void {
  activeThresholds = thresholds;
}

export function getRiskThresholds(): RiskThresholds {
  return activeThresholds;
}

export function classifyRisk(
  probability: number,
  thresholds: RiskThresholds = activeThresholds
): RiskLevel {
  if (probability < thresholds.low_max) return "low";
  if (probability < thresholds.high_min) return "medium";
  return "high";
}

export function computePassRate(approved: number, enrolled: number): number {
  if (enrolled <= 0) return 0;
  const ratio = approved / enrolled;
  return Math.max(0, Math.min(1, ratio));
}

export function formatPct(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function maskStudentId(externalId: string, masked: boolean): string {
  if (!masked) return externalId;
  if (externalId.length <= 4) return "••••";
  return `${externalId.slice(0, 3)}•••${externalId.slice(-2)}`;
}
