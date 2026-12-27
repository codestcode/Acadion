"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Card,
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
import { AcadionBrandMark } from "@/components/acadion/brand-mark";
import { AuthUniversityPanel } from "@/components/features/auth-university-panel";
import {
  AuthGlassControls,
  buildAuthGlassStyle,
  useAuthGlassPrefs,
} from "@/components/features/auth-glass-controls";
import { Grainient } from "@/components/ui/grainient";

const BRAND_GRAINIENT_COLORS = ["#091012", "#0c272c", "#116973", "#38a3a8", "#d66838"];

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
  const isDark = computedColorScheme === "dark";
  const { prefs: glassPrefs, setPrefs: setGlassPrefs } = useAuthGlassPrefs();
  const glassStyle = React.useMemo(
    () => buildAuthGlassStyle(glassPrefs, isDark),
    [glassPrefs, isDark]
  );

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [capsLockOn, setCapsLockOn] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const showDemoQuickFill = demoMode || process.env.NEXT_PUBLIC_DEMO_MODE === "true";

  React.useEffect(() => {
    if (user) {
      router.replace(user.role === "viewer" ? "/student-portal" : "/overview");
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
      router.replace(signedIn.role === "viewer" ? "/student-portal" : "/overview");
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
        position: "relative",
        overflow: "hidden",
        backgroundColor: isDark ? "#091012" : "#f3f4f3",
      }}
    >
      {/* Live WebGL2 Grainient background tuned to ACADION brand lighting */}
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
        {/* Start side: Elevated frosted form card with subtle inner shadow */}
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

              <Box>
                <Title order={1} fz={25} fw={700} lh={1.2} style={{ letterSpacing: "-0.02em" }}>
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
          </Card>
        </Box>

        {/* End side: Calm University Panel floating over Grainient */}
        <AuthUniversityPanel glassStyle={glassStyle} />
      </Box>
    </Box>
  );
}
