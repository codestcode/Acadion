"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Divider,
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
  IconArrowRight,
  IconLanguage,
  IconLock,
  IconMail,
  IconMoon,
  IconSun,
} from "@tabler/icons-react";
import { ApiError } from "@/lib/api";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { AuthUniversityPanel } from "@/components/features/auth-university-panel";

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

const DEMO_ACCOUNTS = [
  { labelEn: "Admin", labelAr: "مدير النظام", email: "admin@acadion.edu", password: "AdminPassword123!" },
  { labelEn: "Professor", labelAr: "مرشد أكاديمي", email: "advisor1@acadion.edu", password: "AdvisorPassword123!" },
  { labelEn: "Student", labelAr: "طالب", email: "dean@acadion.edu", password: "ViewerPassword123!" },
];

export default function LoginPage() {
  const router = useRouter();
  const { login, user } = useAuth();
  const { demoMode } = useUiPrefs();
  const { locale, setLocale } = useI18n();
  const isAr = locale === "ar";
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [capsLockOn, setCapsLockOn] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const showDemoQuickFill = demoMode || process.env.NEXT_PUBLIC_DEMO_MODE === "true";

  React.useEffect(() => {
    if (user) {
      router.replace(user.role === "viewer" ? "/student-portal" : "/");
    }
  }, [user, router]);

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState("CapsLock"));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await login(email.trim(), password);
      router.replace(signedIn.role === "viewer" ? "/student-portal" : "/");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "ACCOUNT_PENDING") {
          setError(
            isAr
              ? "طلب حسابك قيد المراجعة. يرجى انتظار موافقة مدير النظام."
              : "Your access request is pending administrator approval."
          );
        } else if (err.status === 429) {
          setError(
            isAr
              ? "عدد محاولات تسجيل الدخول كبير جداً. يرجى الانتظار بضع دقائق."
              : "Too many sign-in attempts. Please wait a few minutes and try again."
          );
        } else {
          setError(err.message);
        }
      } else {
        setError(
          isAr
            ? "تعذّر الاتصال بالخادم. يرجى المحاولة مجدداً."
            : "Unable to reach the server. Please try again."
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
        display: "grid",
        gridTemplateColumns: "1fr",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Top-corner utility controls — never overlapping form or illustration */}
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
        {/* Left/Start: Calm Sign-in Form */}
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

            <Box>
              <Title order={1} fz={26} fw={700} lh={1.2} style={{ letterSpacing: "-0.02em" }}>
                {isAr ? "مرحباً بعودتك" : "Welcome back"}
              </Title>
              <Text fz={14} c="var(--acadion-text-secondary)" mt={6}>
                {isAr
                  ? "سجّل الدخول بحسابك الجامعي"
                  : "Sign in with your university account"}
              </Text>
            </Box>

            {error && (
              <Alert
                color="red"
                variant="light"
                icon={<IconAlertCircle size={16} />}
                role="alert"
              >
                <Text fz={13}>{error}</Text>
              </Alert>
            )}

            <form onSubmit={handleSubmit}>
              <Stack gap="sm">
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
                  placeholder={isAr ? "أدخل كلمة المرور" : "Enter your password"}
                  autoComplete="current-password"
                  required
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

                <Button
                  type="submit"
                  fullWidth
                  mt={4}
                  size="md"
                  loading={submitting}
                  rightSection={<IconArrowRight size={15} />}
                >
                  {isAr ? "تسجيل الدخول" : "Sign in"}
                </Button>
              </Stack>
            </form>

            {showDemoQuickFill && (
              <Stack gap="xs">
                <Divider
                  label={isAr ? "حسابات تجريبية" : "Demo accounts"}
                  labelPosition="center"
                />
                <Group grow gap="xs">
                  {DEMO_ACCOUNTS.map((acct) => (
                    <Button
                      key={acct.email}
                      variant="default"
                      size="xs"
                      onClick={() => {
                        setEmail(acct.email);
                        setPassword(acct.password);
                        setError(null);
                      }}
                    >
                      {isAr ? acct.labelAr : acct.labelEn}
                    </Button>
                  ))}
                </Group>
              </Stack>
            )}

            <Group justify="center" gap={6}>
              <Text fz={13} c="var(--acadion-text-secondary)">
                {isAr ? "ليس لديك حساب؟" : "Don't have an account?"}
              </Text>
              <Button
                component={Link}
                href="/signup"
                variant="subtle"
                size="compact-sm"
                px={4}
              >
                {isAr ? "اطلب صلاحية الوصول" : "Request access"}
              </Button>
            </Group>
          </Stack>
        </Box>

        {/* Right/End: Calm University Panel */}
        <AuthUniversityPanel />
      </Box>
    </Box>
  );
}
