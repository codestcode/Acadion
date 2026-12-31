"""Swappable backend-only LLM provider chain:
1. Primary: Groq (openai/gpt-oss-120b)
2. Secondary: Google Gemini (gemini-4-hydrogen)
3. Third: OpenRouter (google/gemma-4-26b-a4b-it:free)
4. Fallback: deterministic bilingual template generator

SECURITY:
- Never logs API keys or student PII.
- Never receives student names, emails, or IDs.
- Student study coach NEVER receives risk scores, tiers, model names, financial debt, or private notes.
- Crisis / self-harm guardrail intercepts BEFORE calling any external LLM.
"""

from collections import defaultdict, deque
import re
import time
from typing import Any, Protocol

import httpx

from app.core.config import get_settings
from app.core.logging import logger
from app.db.models import AcademicCheckin, Major, Prediction, Student, StudentGoal, StudentTask


# ---------------------------------------------------------------------------
# Rate limiter (per user, sliding window)
# ---------------------------------------------------------------------------

_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_llm_rate_limit(user_id: str) -> bool:
    settings = get_settings()
    now = time.monotonic()
    window = 3600.0
    q = _rate_buckets[user_id]
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= settings.llm_rate_limit_per_hour:
        return False
    q.append(now)
    return True


def clear_llm_rate_limits() -> None:
    _rate_buckets.clear()


# ---------------------------------------------------------------------------
# Distress / Self-harm Crisis Guardrail (bilingual EN + AR)
# ---------------------------------------------------------------------------

_CRISIS_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(suicide|suicidal|kill(?:ing)? myself|end(?:ing)? my life|self[\s-]?harm(?:ing)?|hurt(?:ing)? myself|harm(?:ing)? myself|want to die|no reason to live)\b", re.IGNORECASE),
    re.compile(r"(انتحار|أنتحر|انهاء حياتي|إنهاء حياتي|أؤذي نفسي|اؤذي نفسي|أقتل نفسي|اقتل نفسي|أريد أن أموت|اريد ان اموت|نفسي أموت|ما في داعي أعيش)"),
)


def detect_crisis_signal(text: str) -> bool:
    return any(p.search(text or "") for p in _CRISIS_PATTERNS)


def build_crisis_response(lang: str = "en") -> str:
    if lang == "ar":
        return (
            "أنا آسف جداً لأنك تمرّ بوقت صعب. لستَ وحدك، وسلامتك هي الأهم.\n\n"
            "أنا مساعد دراسي ولستُ طبيباً أو معالجاً نفسياً، لذا أنصحك بالتواصل الآن مع شخص تثق به "
            "(أحد أفراد عائلتك، صديق مقرّب، أو المرشد الأكاديمي) أو فريق الدعم النفسي والطلابي في الجامعة.\n\n"
            "جهات دعم فورية:\n"
            "• مكتب الإرشاد والدعم الطلابي بالجامعة — متاح لمساندتك بسرية تامة.\n"
            "• إذا كنت في خطر فوري، اتصل بخدمات الطوارئ المحلية أو خط المساندة النفسية في بلدك فوراً."
        )
    return (
        "I'm really sorry you're going through something this heavy. You are not alone, and your safety matters most.\n\n"
        "I'm a study assistant and not a therapist or counselor, so please reach out right away to someone you trust "
        "(a family member, close friend, or your academic advisor) or the university's student counseling and support team.\n\n"
        "Immediate support options:\n"
        "• University Student Counseling & Wellbeing Center — confidential human support.\n"
        "• If you are in immediate danger, please call your local emergency number or crisis helpline right now."
    )


# ---------------------------------------------------------------------------
# Anonymized Context Builder (NO names, emails, or IDs ever leave backend)
# ---------------------------------------------------------------------------


def build_anonymized_student_context(
    student: Student,
    major: Major | None,
    *,
    audience: str,  # "professor" | "student"
    prediction: Prediction | None = None,
    checkins: list[AcademicCheckin] | None = None,
    tasks: list[StudentTask] | None = None,
    goals: list[StudentGoal] | None = None,
) -> dict[str, Any]:
    """Build strictly anonymized context dictionary with zero PII."""
    f = student.features or {}
    major_name = major.name_en if major else "Undergraduate Program"

    base: dict[str, Any] = {
        "program": major_name,
        "sem1_enrolled": int(f.get("cu_1st_sem_enrolled", 0)),
        "sem1_approved": int(f.get("cu_1st_sem_approved", 0)),
        "sem1_grade_avg": round(float(f.get("cu_1st_sem_grade", 0.0)), 1),
        "sem1_pass_rate_pct": round(student.sem1_pass_rate * 100.0, 1),
        "sem2_enrolled": int(f.get("cu_2nd_sem_enrolled", 0)),
        "sem2_approved": int(f.get("cu_2nd_sem_approved", 0)),
        "sem2_grade_avg": round(float(f.get("cu_2nd_sem_grade", 0.0)), 1),
        "sem2_pass_rate_pct": round(student.sem2_pass_rate * 100.0, 1),
    }

    if audience == "student":
        # STRICT: NO risk score, NO risk tier, NO model name, NO debt/tuition status, NO private notes
        return {
            **base,
            "open_tasks": [t.title for t in (tasks or []) if not t.completed][:6],
            "active_goals": [
                {"title": g.title, "progress_pct": g.progress}
                for g in (goals or [])
                if g.status == "active"
            ][:5],
        }

    # Professor-only context (still zero name, email, or student ID!)
    prof_ctx: dict[str, Any] = {
        **base,
        "debtor_flag": bool(student.debtor),
        "tuition_up_to_date": bool(student.tuition_fees_up_to_date),
        "scholarship_holder": bool(student.scholarship_holder),
        "recent_checkins": [
            {
                "attendance_pct": round(c.attendance_rate, 1),
                "midterm_out_of_20": round(c.midterm_score, 1),
                "warning": c.warning_level,
            }
            for c in (checkins or [])[:3]
        ],
    }
    if prediction is not None:
        prof_ctx["ml_risk_tier"] = prediction.risk_level
        prof_ctx["ml_limited_reliability"] = bool(prediction.limited_reliability)
        prof_ctx["main_factors"] = [
            str(r.get("label", "")) for r in (prediction.reasons or [])[:4] if r.get("label")
        ]
    return prof_ctx


# ---------------------------------------------------------------------------
# Swappable Provider Interface & Implementations
# ---------------------------------------------------------------------------


class LLMProvider(Protocol):
    name: str
    model: str

    def is_configured(self) -> bool: ...

    async def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
        timeout: float,
    ) -> str: ...


class GroqProvider:
    name = "groq"

    def __init__(self, api_key: str | None, model: str) -> None:
        self._api_key = api_key
        self.model = model

    def is_configured(self) -> bool:
        return bool(self._api_key)

    async def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
        timeout: float,
    ) -> str:
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system_prompt}, *messages],
            "temperature": 0.4,
            "max_tokens": 900,
        }
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {self._api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return str(text).strip()


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str | None, model: str) -> None:
        self._api_key = api_key
        self.model = model

    def is_configured(self) -> bool:
        return bool(self._api_key)

    async def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
        timeout: float,
    ) -> str:
        convo = "\n\n".join(f"{m['role'].upper()}: {m['content']}" for m in messages)
        prompt_text = f"{system_prompt}\n\n{convo}"
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                "https://generativelanguage.googleapis.com/v1beta/interactions",
                headers={
                    "x-goog-api-key": str(self._api_key),
                    "Content-Type": "application/json",
                },
                json={"model": self.model, "input": prompt_text},
            )
            resp.raise_for_status()
            data = resp.json()
            # Support common response shapes cleanly
            if isinstance(data.get("output"), str) and data["output"].strip():
                return data["output"].strip()
            if isinstance(data.get("outputs"), list) and data["outputs"]:
                first = data["outputs"][0]
                if isinstance(first, dict) and first.get("text"):
                    return str(first["text"]).strip()
            if isinstance(data.get("text"), str) and data["text"].strip():
                return data["text"].strip()
            candidates = data.get("candidates") or []
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                if parts and parts[0].get("text"):
                    return str(parts[0]["text"]).strip()
            raise ValueError("Unexpected Gemini response format.")


class OpenRouterProvider:
    name = "openrouter"

    def __init__(self, api_key: str | None, model: str) -> None:
        self._api_key = api_key
        self.model = model

    def is_configured(self) -> bool:
        return bool(self._api_key)

    async def generate(
        self,
        *,
        system_prompt: str,
        messages: list[dict[str, str]],
        timeout: float,
    ) -> str:
        payload = {
            "model": self.model,
            "messages": [{"role": "system", "content": system_prompt}, *messages],
            "temperature": 0.4,
            "max_tokens": 900,
        }
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {self._api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return str(text).strip()


def _template_fallback(
    *,
    kind: str,
    lang: str,
    context: dict[str, Any],
) -> str:
    is_ar = lang == "ar"
    s1 = context.get("sem1_pass_rate_pct", 0)
    s2 = context.get("sem2_pass_rate_pct", 0)
    prog = context.get("program", "your program")

    if kind == "student_chat":
        if is_ar:
            return (
                f"ملخص خطة دراسة عملية (وضع القالب الاحتياطي):\n"
                f"1. قسّم مواد هذا الأسبوع في {prog} إلى مهام يومية قصيرة (45 دقيقة دراسة + 10 دقائق راحة).\n"
                f"2. ابدأ بالمادة الأكثر تحدياً وأنجز تمريناً عملياً واحداً يومياً.\n"
                f"3. احجز موعداً مع مرشدك الأكاديمي لمراجعة النقاط الصعبة قبل التقييم القادم."
            )
        return (
            f"Practical study plan (offline template fallback):\n"
            f"1. Break this week's {prog} coursework into 45-minute focused blocks with 10-minute breaks.\n"
            f"2. Start with the hardest topic first and complete one active-recall exercise each day.\n"
            f"3. Book a short slot with your assigned professor to review any sticking points."
        )

    if kind == "student_report":
        if is_ar:
            return (
                f"مرحباً،\n\n"
                f"أرسل لك هذه المتابعة الداعمة بخصوص مسارك في {prog}. لاحظنا تغيّراً بين نسبة الاجتياز في الفصل الأول ({s1}%) والفصل الثاني ({s2}%). "
                f"نحن هنا لدعمك — لنضع معاً خطة عملية للأسبوعين القادمين ونتحدث في ساعات المكتب."
            )
        return (
            f"Hello,\n\n"
            f"I wanted to share a supportive check-in on your progress in {prog}. "
            f"Your course pass rate shifted from {s1}% in Semester 1 to {s2}% in Semester 2. "
            f"You are not alone — let's build a simple two-week plan together during office hours."
        )

    if kind == "outreach_message":
        if is_ar:
            return (
                f"مرحباً،\n\nأود الاطمئنان على سير دراستك في {prog} هذا الأسبوع. "
                f"هل يناسبك حجز موعد قصير لمناقشة جدولك الدراسي وكيف يمكننا دعمك؟"
            )
        return (
            f"Hello,\n\nI wanted to check in on how your semester in {prog} is going. "
            f"Could we schedule a quick 20-minute meeting this week to review your workload and any support you need?"
        )

    if kind == "support_plan":
        if is_ar:
            return (
                f"خطة دعم مقترحة (مسودة قابلة للتعديل):\n"
                f"- الأسبوع 1: مراجعة المقررات المتعثرة وحجز جلسة إرشاد أكاديمي.\n"
                f"- الأسبوع 2: متابعة الالتزام بجدول المذاكرة وحل التمارين الأساسية.\n"
                f"- الأسبوع 3: تقييم التقدم وتحديد الحاجة إلى دروس مساندة أو دعم مالي."
            )
        return (
            f"Suggested Support Plan (editable draft):\n"
            f"- Week 1: Review current coursework bottlenecks and meet in office hours.\n"
            f"- Week 2: Track weekly study block completion and tutoring attendance.\n"
            f"- Week 3: Check progress and adjust support referrals as needed."
        )

    # advisor_report
    tier = context.get("ml_risk_tier", "unknown")
    factors = ", ".join(context.get("main_factors") or ["recent academic trend"])
    if is_ar:
        return (
            f"مسودة تقرير المرشد الأكاديمي ({prog}):\n"
            f"- مستوى الأولوية المسجّل من النموذج: {tier}\n"
            f"- نسبة الاجتياز: الفصل 1 ({s1}%) → الفصل 2 ({s2}%)\n"
            f"- أبرز العوامل: {factors}\n"
            f"- التوصية: تواصل إنساني داعم ومراجعة خطة المقررات. (التقديرات لدعم قرار المرشد وليست حكماً نهائياً)."
        )
    return (
        f"Advisor Briefing Draft ({prog}):\n"
        f"- Recorded risk tier: {tier}\n"
        f"- Pass rate trend: Sem 1 ({s1}%) -> Sem 2 ({s2}%)\n"
        f"- Key observed factors: {factors}\n"
        f"- Recommended next step: Schedule a supportive advising meeting. (Model estimates support human judgment only.)"
    )


class LLMOrchestrator:
    def __init__(self, providers: list[LLMProvider] | None = None) -> None:
        self._custom_providers = providers

    def _get_providers(self) -> list[LLMProvider]:
        if self._custom_providers is not None:
            return self._custom_providers
        s = get_settings()
        return [
            GroqProvider(s.groq_api_key, s.groq_model),
            GeminiProvider(s.gemini_api_key, s.gemini_model),
            OpenRouterProvider(s.openrouter_api_key, s.openrouter_model),
        ]

    async def generate_with_fallback(
        self,
        *,
        kind: str,
        lang: str,
        system_prompt: str,
        messages: list[dict[str, str]],
        context: dict[str, Any],
    ) -> tuple[str, str, str]:
        """Returns (text, provider_name, model_used)."""
        timeout = get_settings().llm_timeout_seconds
        for provider in self._get_providers():
            if not provider.is_configured():
                continue
            try:
                text = await provider.generate(
                    system_prompt=system_prompt,
                    messages=messages,
                    timeout=timeout,
                )
                if text:
                    return text, provider.name, provider.model
            except Exception as exc:
                logger.warning(
                    "LLM provider %s failed (%s); trying next provider.",
                    provider.name,
                    type(exc).__name__,
                )
                continue

        return _template_fallback(kind=kind, lang=lang, context=context), "template_fallback", "local-template-v1"


llm_orchestrator = LLMOrchestrator()
