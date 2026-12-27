"use client";

import * as React from "react";
import Link from "next/link";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Card,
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
import { AcadionBrandMark } from "@/components/acadion/brand-mark";
import { AuthUniversityPanel } from "@/components/features/auth-university-panel";
import {
  AuthGlassControls,
  buildAuthGlassStyle,
  useAuthGlassPrefs,
} from "@/components/features/auth-glass-controls";
import { Grainient } from "@/components/ui/grainient";
import type { SignupResponse } from "@/types/api";

const BRAND_GRAINIENT_COLORS = ["#091012", "#0c272c", "#116973", "#38a3a8", "#d66838"];

export default function SignupPage() {
  const { locale, setLocale } = useI18n();
  const isAr = locale === "ar";
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });
  const isDark = computedColorScheme === "dark";
  const { prefs: glassPrefs, setPrefs: setGlassPrefs } = useAuthGlassPrefs();
  const glassStyle = React.useMemo(
    () => buildAuthGlassStyle(glassPrefs, isDark),
    [glassPrefs, isDark]
  );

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
        position: "relative",
        overflow: "hidden",
        backgroundColor: isDark ? "#091012" : "#f3f4f3",
      }}
    >
      <Box
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
        }}
      >
        <Grainient
          colors={BRAND_GRAINIENT_COLORS}
          angle={52}
          flow={0.78}
          speed={0.48}
          silk={0.32}
          grainAmount={0.055}
          grainSize={1.15}
          contrast={0.96}
          saturation={0.92}
          lightMode={!isDark}
        />
      </Box>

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
          component={Link}
          href="/"
          variant="default"
          size="xs"
          style={{
            backdropFilter: "blur(10px)",
            backgroundColor: isDark ? "rgba(18, 24, 26, 0.72)" : "rgba(255, 255, 255, 0.8)",
          }}
        >
          {isAr ? "الرئيسية" : "Home"}
        </Button>
        <AuthGlassControls prefs={glassPrefs} onChange={setGlassPrefs} isDark={isDark} />
        <Button
          variant="default"
          size="xs"
          leftSection={<IconLanguage size={14} />}
          onClick={() => setLocale(isAr ? "en" : "ar")}
          style={{
            backdropFilter: "blur(10px)",
            backgroundColor: isDark ? "rgba(18, 24, 26, 0.72)" : "rgba(255, 255, 255, 0.8)",
          }}
        >
          {isAr ? "EN" : "عربي"}
        </Button>
        <Tooltip
          label={
            isDark
              ? isAr
                ? "الوضع الفاتح"
                : "Light mode"
              : isAr
                ? "الوضع الداكن"
                : "Dark mode"
          }
        >
          <ActionIcon
            variant="default"
            size={30}
            aria-label="Toggle color theme"
            onClick={() => setColorScheme(isDark ? "light" : "dark")}
            style={{
              backdropFilter: "blur(10px)",
              backgroundColor: isDark ? "rgba(18, 24, 26, 0.72)" : "rgba(255, 255, 255, 0.8)",
            }}
          >
            {isDark ? <IconSun size={15} /> : <IconMoon size={15} />}
          </ActionIcon>
        </Tooltip>
      </Group>

      <Box
        style={{
          position: "relative",
          zIndex: 2,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          height: "100%",
        }}
      >
        <Box
          px={{ base: 20, sm: 40 }}
          py={24}
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Card
            p={{ base: "lg", sm: 32 }}
            radius="lg"
            w="100%"
            maw={430}
            className="acadion-auth-glass-card"
            style={glassStyle}
          >
            <Stack gap="md">
              <Group gap="sm" align="center">
                <Box
                  p={6}
                  style={{
                    borderRadius: 14,
                    background: isDark
                      ? "rgba(255, 255, 255, 0.08)"
                      : "rgba(18, 112, 122, 0.08)",
                    border: isDark
                      ? "1px solid rgba(255, 255, 255, 0.16)"
                      : "1px solid rgba(18, 112, 122, 0.18)",
                    boxShadow: "0 8px 20px -8px rgba(18, 112, 122, 0.55)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AcadionBrandMark size={42} variant="auto" />
                </Box>
                <Box>
                  <Text fw={800} fz={20} lh={1.1} style={{ letterSpacing: "0.03em" }}>
                    ACADION
                  </Text>
                  <Text fz={11.5} c="var(--acadion-text-secondary)" fw={600}>
                    {isAr ? "منصة الإنذار المبكر الجامعية" : "Early-Warning Retention"}
                  </Text>
                </Box>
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
                    <Title order={1} fz={25} fw={700} lh={1.2} style={{ letterSpacing: "-0.02em" }}>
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
          </Card>
        </Box>

        <AuthUniversityPanel glassStyle={glassStyle} />
      </Box>
    </Box>
  );
}
