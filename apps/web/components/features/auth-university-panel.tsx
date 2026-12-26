"use client";

import * as React from "react";
import { Box, Stack, Text, Title } from "@mantine/core";
import { useI18n } from "@/components/providers";

/**
 * Calm, flat university advising illustration:
 * An academic advisor talking with a student at a quiet campus desk.
 * Zero gradients, zero glows, zero network dots, zero extra logos.
 */
function AdvisorStudentIllustration() {
  return (
    <svg
      viewBox="0 0 420 260"
      width="100%"
      style={{ maxWidth: 390, height: "auto", display: "block" }}
      role="img"
      aria-label="Academic advisor speaking with a university student at a desk"
    >
      {/* Subtle flat backdrop frame */}
      <rect
        x="16"
        y="16"
        width="388"
        height="228"
        rx="16"
        fill="var(--acadion-surface)"
        stroke="var(--acadion-border)"
        strokeWidth="1.5"
      />

      {/* Quiet campus window / bookshelf hint */}
      <rect
        x="44"
        y="38"
        width="76"
        height="52"
        rx="6"
        fill="var(--acadion-surface-subtle)"
        stroke="var(--acadion-border)"
        strokeWidth="1.2"
      />
      <line x1="82" y1="38" x2="82" y2="90" stroke="var(--acadion-border)" strokeWidth="1.2" />
      <line x1="44" y1="64" x2="120" y2="64" stroke="var(--acadion-border)" strokeWidth="1.2" />

      {/* Bookshelf lines on right */}
      <line x1="296" y1="62" x2="372" y2="62" stroke="var(--acadion-border)" strokeWidth="2" strokeLinecap="round" />
      <rect x="304" y="42" width="10" height="20" rx="2" fill="var(--acadion-primary)" opacity="0.7" />
      <rect x="317" y="46" width="9" height="16" rx="2" fill="var(--acadion-border)" />
      <rect x="329" y="40" width="11" height="22" rx="2" fill="var(--acadion-primary)" opacity="0.4" />
      <rect x="344" y="47" width="12" height="15" rx="2" fill="var(--acadion-border)" />

      {/* Advisor (left) */}
      <circle cx="142" cy="110" r="20" fill="var(--acadion-primary)" opacity="0.9" />
      <path
        d="M110 184 C110 152, 174 152, 174 184 Z"
        fill="var(--acadion-primary)"
        opacity="0.82"
      />
      {/* Advisor arm gesturing gently toward notebook */}
      <path
        d="M164 166 L194 176"
        stroke="var(--acadion-primary)"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.82"
      />

      {/* Student (right) */}
      <circle cx="282" cy="114" r="19" fill="var(--acadion-text-secondary)" opacity="0.75" />
      <path
        d="M250 184 C250 154, 314 154, 314 184 Z"
        fill="var(--acadion-text-secondary)"
        opacity="0.65"
      />
      {/* Student arm resting near desk */}
      <path
        d="M258 168 L232 176"
        stroke="var(--acadion-text-secondary)"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.65"
      />

      {/* Conversation speech cue (flat, minimal) */}
      <rect
        x="184"
        y="78"
        width="54"
        height="28"
        rx="8"
        fill="var(--acadion-surface-subtle)"
        stroke="var(--acadion-primary)"
        strokeWidth="1.5"
      />
      <line x1="196" y1="89" x2="226" y2="89" stroke="var(--acadion-primary)" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="196" y1="97" x2="216" y2="97" stroke="var(--acadion-text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.6" />

      {/* Advising desk */}
      <rect
        x="62"
        y="184"
        width="296"
        height="12"
        rx="6"
        fill="var(--acadion-border)"
      />
      {/* Open study plan / notebook on desk */}
      <rect
        x="188"
        y="174"
        width="46"
        height="10"
        rx="3"
        fill="var(--acadion-primary)"
        opacity="0.55"
      />
      {/* Desk legs */}
      <rect x="86" y="196" width="8" height="32" rx="3" fill="var(--acadion-border)" />
      <rect x="326" y="196" width="8" height="32" rx="3" fill="var(--acadion-border)" />
    </svg>
  );
}

export function AuthUniversityPanel() {
  const { locale } = useI18n();
  const isAr = locale === "ar";

  return (
    <Box
      visibleFrom="md"
      style={{
        height: "100%",
        backgroundColor: "var(--acadion-surface-subtle)",
        borderInlineStart: "1px solid var(--acadion-border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 44px",
      }}
    >
      <Stack gap="lg" maw={420} w="100%">
        <AdvisorStudentIllustration />

        <Stack gap="xs">
          <Title
            order={2}
            fz={26}
            fw={700}
            lh={1.25}
            c="var(--acadion-text)"
            style={{ letterSpacing: "-0.02em" }}
          >
            {isAr ? "انتبه مبكراً. ساعد في الوقت المناسب." : "Notice early. Help in time."}
          </Title>
          <Text fz={14.5} c="var(--acadion-text-secondary)" lh={1.6}>
            {isAr
              ? "مساحة جامعية هادئة تساعد المرشدين الأكاديميين والطلاب على متابعة التقدم الدراسي وتقديم الدعم قبل فوات الأوان."
              : "A calm university workspace helping advisors and students spot academic challenges early and act with care."}
          </Text>
        </Stack>
      </Stack>
    </Box>
  );
}
