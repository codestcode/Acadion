"use client";

import * as React from "react";
import Link from "next/link";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconLanguage,
  IconLock,
  IconMail,
  IconMoon,
  IconSun,
  IconUser,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useI18n } from "@/components/providers";
import { AuthUniversityPanel } from "@/components/features/auth-university-panel";
import type { SignupResponse } from "@/types/api";

function AcadionMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--acadion-primary)" />
      <path
        d="M16 8L22.5 22.5H19.4L18 19.2H14L12.6 22.5H9.5L16 8ZM16 12.6L14.9 16.2H17.1L16 12.6Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export default function SignupPage() {
  const { locale, setLocale } = useI18n();
  const isAr = locale === "ar";
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [capsLockOn, setCapsLockOn] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState<SignupResponse | null>(null);

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState("CapsLock"));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<SignupResponse>("/api/v1/auth/signup", {
        method: "POST",
        auth: false,
        body: { name: name.trim(), email: email.trim(), password },
      });
      setSubmitted(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(
          isAr
            ? "تعذّر إرسال الطلب حالياً. يرجى المحاولة مجدداً."
            : "Unable to submit your request right now. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      style={{
        minHeight: "100vh",
        height: "100dvh",
        backgroundColor: "var(--acadion-canvas)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <Group
        gap="xs"
        style={{
          position: "absolute",
          top: 16,
          insetInlineEnd: 20,
          zIndex: 20,
        }}
      >
        <Button
          variant="default"
          size="xs"
          leftSection={<IconLanguage size={14} />}
          onClick={() => setLocale(isAr ? "en" : "ar")}
        >
          {isAr ? "EN" : "عربي"}
        </Button>
        <Tooltip label={computedColorScheme === "dark" ? (isAr ? "الوضع الفاتح" : "Light mode") : (isAr ? "الوضع الداكن" : "Dark mode")}>
          <ActionIcon
            variant="default"
            size={30}
            aria-label="Toggle color theme"
            onClick={() => setColorScheme(computedColorScheme === "dark" ? "light" : "dark")}
          >
            {computedColorScheme === "dark" ? <IconSun size={15} /> : <IconMoon size={15} />}
          </ActionIcon>
        </Tooltip>
      </Group>

      <Box
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          height: "100%",
        }}
      >
        <Box
          px={{ base: 24, sm: 48 }}
          py={24}
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            backgroundColor: "var(--acadion-surface)",
          }}
        >
          <Stack gap="lg" w="100%" maw={390}>
            <Group gap="xs">
              <AcadionMark />
              <Text fw={700} fz={16} style={{ letterSpacing: "0.02em" }}>
                ACADION
              </Text>
            </Group>

            {submitted ? (
              <Stack gap="md">
                <Box
                  w={44}
                  h={44}
                  style={{
                    borderRadius: 10,
                    backgroundColor: "var(--acadion-risk-low-bg)",
                    color: "var(--acadion-risk-low-text)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <IconCheck size={22} />
                </Box>
                <Title order={1} fz={24} fw={700}>
                  {isAr ? "تم استلام طلبك" : "Request received"}
                </Title>
                <Text fz={14} c="var(--acadion-text-secondary)" lh={1.6}>
                  {isAr
                    ? `تم تسجيل طلب الحساب للبريد ${submitted.email}. سيقوم مدير النظام بمراجعته وتفعيل صلاحيتك قريباً.`
                    : `Your access request for ${submitted.email} is pending administrator review. You will be able to sign in once approved.`}
                </Text>
                <Button
                  component={Link}
                  href="/login"
                  variant="default"
                  leftSection={<IconArrowLeft size={15} />}
                >
                  {isAr ? "العودة لتسجيل الدخول" : "Back to sign in"}
                </Button>
              </Stack>
            ) : (
              <>
                <Box>
                  <Title order={1} fz={26} fw={700} lh={1.2} style={{ letterSpacing: "-0.02em" }}>
                    {isAr ? "طلب صلاحية الوصول" : "Request access"}
                  </Title>
                  <Text fz={14} c="var(--acadion-text-secondary)" mt={6}>
                    {isAr
                      ? "تُراجع الحسابات الجديدة من قِبل مدير النظام قبل تفعيلها."
                      : "New university accounts are reviewed and assigned a role by an administrator."}
                  </Text>
                </Box>

                {error && (
                  <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />} role="alert">
                    <Text fz={13}>{error}</Text>
                  </Alert>
                )}

                <form onSubmit={handleSubmit}>
                  <Stack gap="sm">
                    <TextInput
                      label={isAr ? "الاسم الكامل" : "Full name"}
                      placeholder={isAr ? "د. سارة أحمد" : "Dr. Sara Ahmed"}
                      required
                      minLength={2}
                      leftSection={<IconUser size={15} />}
                      value={name}
                      onChange={(e) => setName(e.currentTarget.value)}
                    />
                    <TextInput
                      label={isAr ? "البريد الجامعي" : "University email"}
                      placeholder="name@university.edu"
                      type="email"
                      autoComplete="email"
                      required
                      leftSection={<IconMail size={15} />}
                      value={email}
                      onChange={(e) => setEmail(e.currentTarget.value)}
                    />
                    <PasswordInput
                      label={isAr ? "كلمة المرور" : "Password"}
                      placeholder={isAr ? "٨ أحرف على الأقل" : "At least 8 characters"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      leftSection={<IconLock size={15} />}
                      value={password}
                      onChange={(e) => setPassword(e.currentTarget.value)}
                      onKeyDown={handleKeyEvent}
                      onKeyUp={handleKeyEvent}
                    />
                    {capsLockOn && (
                      <Text fz={12} c="var(--acadion-risk-medium-text)" fw={600}>
                        {isAr ? "تنبيه: زر الأحرف الكبيرة (Caps Lock) مفعّل." : "Caps Lock is on."}
                      </Text>
                    )}
                    <Button type="submit" fullWidth mt={4} size="md" loading={submitting}>
                      {isAr ? "إرسال الطلب" : "Submit request"}
                    </Button>
                  </Stack>
                </form>

                <Group justify="center" gap={6}>
                  <Text fz={13} c="var(--acadion-text-secondary)">
                    {isAr ? "لديك حساب بالفعل؟" : "Already have an account?"}
                  </Text>
                  <Button component={Link} href="/login" variant="subtle" size="compact-sm" px={4}>
                    {isAr ? "تسجيل الدخول" : "Sign in"}
                  </Button>
                </Group>
              </>
            )}
          </Stack>
        </Box>

        <AuthUniversityPanel />
      </Box>
    </Box>
  );
}
