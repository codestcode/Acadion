"""Single source of truth for risk thresholds and pass-rate calculation."""

from typing import Literal

RiskLevel = Literal["low", "medium", "high"]

# Canonical risk thresholds:
#   Low:    p < 0.40
#   Medium: 0.40 <= p < 0.70
#   High:   p >= 0.70
RISK_LOW_MAX: float = 0.40
RISK_HIGH_MIN: float = 0.70


def classify_risk(probability: float) -> RiskLevel:
    """Classify a dropout probability in [0, 1] into low, medium, or high risk."""
    if probability < RISK_LOW_MAX:
        return "low"
    if probability < RISK_HIGH_MIN:
        return "medium"
    return "high"


def compute_pass_rate(approved: int | float, enrolled: int | float) -> float:
    """Shared pass-rate helper. Safely returns 0.0 when enrolled <= 0."""
    if enrolled <= 0:
        return 0.0
    rate = float(approved) / float(enrolled)
    return round(max(0.0, min(1.0, rate)), 4)
