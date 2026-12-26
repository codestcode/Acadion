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
  Container,
  Divider,
  Grid,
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
  IconCircleCheck,
  IconLanguage,
  IconLock,
  IconMail,
  IconMoon,
  IconSun,
  IconUser,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth, useI18n } from "@/components/providers";
import { AuthConstellationPanel } from "@/components/features/auth-constellation-panel";
import type { SignupResponse } from "@/types/api";

export default function SignupPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState<SignupResponse | null>(null);

  React.useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(
        locale === "ar"
          ? "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل."
          : "Password must be at least 8 characters."
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<SignupResponse>("/api/v1/auth/signup", {
        method: "POST",
        body: { name: name.trim(), email: email.trim(), password },
        auth: false,
      });
      setSubmitted(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not submit your access request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      mih="100vh"
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        paddingBlock: 28,
        position: "relative",
      }}
    >
      <Group gap="xs" style={{ position: "absolute", top: 20, insetInlineEnd: 24, zIndex: 10 }}>
        <Button
          variant="default"
          size="xs"
          h={32}
          leftSection={<IconLanguage size={14} stroke={1.8} />}
          onClick={() => setLocale(locale === "en" ? "ar" : "en")}
        >
          {locale === "en" ? "العربية" : "English"}
        </Button>
        <Tooltip
          label={computedColorScheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          <ActionIcon
            variant="default"
            size={32}
            radius="10px"
            aria-label="Toggle color scheme"
            onClick={() => setColorScheme(computedColorScheme === "dark" ? "light" : "dark")}
          >
            {computedColorScheme === "dark" ? (
              <IconSun size={16} stroke={1.8} />
            ) : (
              <IconMoon size={16} stroke={1.8} />
            )}
          </ActionIcon>
        </Tooltip>
      </Group>

      <Container size="xl" w="100%" pt={{ base: 44, md: 0 }}>
        <Grid gutter={{ base: "lg", lg: 28 }} align="stretch">
          <Grid.Col span={{ base: 12, md: 5 }} style={{ display: "flex", alignItems: "center" }}>
            <Card p={{ base: "xl", sm: 36 }} w="100%">
              {submitted ? (
                <Stack gap="lg">
                  <Box
                    w={46}
                    h={46}
                    style={{
                      borderRadius: 12,
                      backgroundColor: "var(--acadion-risk-low-bg)",
                      border: "1px solid var(--acadion-risk-low-border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--acadion-risk-low-text)",
                    }}
                  >
                    <IconCircleCheck size={24} stroke={1.8} />
                  </Box>
                  <Box>
                    <Title order={1} fz={24} fw={800}>
                      {locale === "ar" ? "تم إرسال طلب الصلاحية" : "Access request submitted"}
                    </Title>
                    <Text fz={14} c="var(--acadion-text-secondary)" mt={8} lh={1.6}>
                      {locale === "ar"
                        ? `تم تسجيل طلبك للبريد ${submitted.email} بحالة قيد المراجعة. لن تتمكن من تسجيل الدخول حتى يوافق مسؤول النظام ويحدد صلاحياتك.`
                        : `Your request for ${submitted.email} is now PENDING. You will not have workspace access until an administrator approves your account and assigns your role.`}
                    </Text>
                  </Box>
                  <Button component={Link} href="/login" size="md" fullWidth>
                    {locale === "ar" ? "العودة إلى تسجيل الدخول" : "Return to sign in"}
                  </Button>
                </Stack>
              ) : (
                <Stack gap="lg">
                  <Box>
                    <Group gap="xs" mb="sm">
                      <svg width="26" height="26" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                        <rect
                          x="2.5"
                          y="2.5"
                          width="27"
                          height="27"
                          rx="8.5"
                          stroke="var(--hd-a400)"
                          strokeWidth="2.5"
                          fill="var(--hd-a950)"
                        />
                        <path
                          d="M16 8.5L22.5 22.5H19.4L18 19.2H14L12.6 22.5H9.5L16 8.5ZM16 13L14.9 16.4H17.1L16 13Z"
                          fill="#EEF7F7"
                        />
                      </svg>
                      <Text fz={15} fw={800} style={{ letterSpacing: "-0.02em" }}>
                        ACADION
                      </Text>
                    </Group>

                    <Title order={1} fz={26} fw={800} lh={1.2}>
                      {locale === "ar" ? "طلب صلاحية دخول" : "Request workspace access"}
                    </Title>
                    <Text fz={14} c="var(--acadion-text-secondary)" mt={6}>
                      {locale === "ar"
                        ? "أدخل بياناتك الجامعية. سيقوم مسؤول النظام بمراجعة الطلب وتحديد الدور المناسب."
                        : "Submit your university details. An administrator will review your request and assign your role."}
                    </Text>
                  </Box>

                  <form onSubmit={handleSubmit}>
                    <Stack gap="md">
                      {error && (
                        <Alert
                          color="red"
                          variant="light"
                          icon={<IconAlertCircle size={16} />}
                          role="alert"
                        >
                          {error}
                        </Alert>
                      )}

                      <TextInput
                        size="md"
                        label={locale === "ar" ? "الاسم الكامل" : "Full name"}
                        placeholder={locale === "ar" ? "د. سارة أحمد" : "Dr. Sara Ahmed"}
                        autoComplete="name"
                        leftSection={<IconUser size={17} stroke={1.7} />}
                        required
                        disabled={submitting}
                        value={name}
                        onChange={(e) => setName(e.currentTarget.value)}
                      />

                      <TextInput
                        size="md"
                        label={t("emailLabel")}
                        placeholder="advisor@university.edu"
                        type="email"
                        autoComplete="email"
                        leftSection={<IconMail size={17} stroke={1.7} />}
                        required
                        disabled={submitting}
                        value={email}
                        onChange={(e) => setEmail(e.currentTarget.value)}
                      />

                      <PasswordInput
                        size="md"
                        label={t("passwordLabel")}
                        description={
                          locale === "ar" ? "8 أحرف على الأقل" : "Minimum 8 characters"
                        }
                        placeholder={t("passwordPlaceholder")}
                        autoComplete="new-password"
                        leftSection={<IconLock size={17} stroke={1.7} />}
                        required
                        disabled={submitting}
                        value={password}
                        onChange={(e) => setPassword(e.currentTarget.value)}
                      />

                      <Button
                        type="submit"
                        size="md"
                        fullWidth
                        loading={submitting}
                        mt={4}
                        rightSection={<IconArrowRight size={17} />}
                      >
                        {locale === "ar" ? "إرسال طلب الدخول" : "Submit access request"}
                      </Button>
                    </Stack>
                  </form>

                  <Divider color="var(--acadion-border)" />

                  <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Text fz={13} c="var(--acadion-text-secondary)">
                      {locale === "ar" ? "لديك حساب معتمد بالفعل؟" : "Already have an account?"}
                    </Text>
                    <Button component={Link} href="/login" variant="subtle" size="compact-sm">
                      {locale === "ar" ? "تسجيل الدخول" : "Sign in"}
                    </Button>
                  </Group>

                  <Text fz={12} c="var(--acadion-text-secondary)" ta="center">
                    {t("responsibleDisclaimer")}
                  </Text>
                </Stack>
              )}
            </Card>
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 7 }}>
            <AuthConstellationPanel />
          </Grid.Col>
        </Grid>
      </Container>
    </Box>
  );
}
