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
  IconDatabase,
  IconLanguage,
  IconLock,
  IconMail,
  IconMoon,
  IconSun,
} from "@tabler/icons-react";
import { ApiError } from "@/lib/api";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { AuthConstellationPanel } from "@/components/features/auth-constellation-panel";

export default function LoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const { demoMode } = useUiPrefs();
  const { locale, setLocale, t } = useI18n();
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const showDemoQuickFill = demoMode || process.env.NEXT_PUBLIC_DEMO_MODE === "true";

  React.useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to sign in. Verify your credentials and try again."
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
      {/* Top-end language & theme controls */}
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
          {/* Form Column (BoardUI auth-card style) */}
          <Grid.Col span={{ base: 12, md: 5 }} style={{ display: "flex", alignItems: "center" }}>
            <Card p={{ base: "xl", sm: 36 }} w="100%">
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
                    {t("loginTitle")}
                  </Title>
                  <Text fz={14} c="var(--acadion-text-secondary)" mt={6}>
                    {t("loginDesc")}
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
                      label={t("emailLabel")}
                      placeholder="advisor1@acadion.edu"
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
                      placeholder={t("passwordPlaceholder")}
                      autoComplete="current-password"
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
                      {t("signInBtn")}
                    </Button>
                  </Stack>
                </form>

                {/* Demo quick-fill buttons shown ONLY in demo mode */}
                {showDemoQuickFill && (
                  <Box pt="xs" style={{ borderTop: "1px solid var(--acadion-border)" }}>
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                      <Group gap={6}>
                        <IconDatabase size={13} color="var(--acadion-text-secondary)" />
                        <Text fz={12} c="var(--acadion-text-secondary)">
                          {t("quickFill")}
                        </Text>
                      </Group>
                      <Group gap={6}>
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => {
                            setEmail("admin@acadion.edu");
                            setPassword("AdminPassword123!");
                            setError(null);
                          }}
                        >
                          Admin
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => {
                            setEmail("advisor1@acadion.edu");
                            setPassword("AdvisorPassword123!");
                            setError(null);
                          }}
                        >
                          Advisor
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => {
                            setEmail("dean@acadion.edu");
                            setPassword("ViewerPassword123!");
                            setError(null);
                          }}
                        >
                          Viewer
                        </Button>
                      </Group>
                    </Group>
                  </Box>
                )}

                <Divider color="var(--acadion-border)" />

                <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                  <Text fz={13} c="var(--acadion-text-secondary)">
                    {t("needAccessPrompt")}
                  </Text>
                  <Button component={Link} href="/signup" variant="subtle" size="compact-sm">
                    {t("requestAccessLink")}
                  </Button>
                </Group>

                <Text fz={12} c="var(--acadion-text-secondary)" ta="center">
                  {t("responsibleDisclaimer")}
                </Text>
              </Stack>
            </Card>
          </Grid.Col>

          {/* Visual Column (BoardUI auth-media-carousel + Decorative Student Constellation) */}
          <Grid.Col span={{ base: 12, md: 7 }}>
            <AuthConstellationPanel />
          </Grid.Col>
        </Grid>
      </Container>
    </Box>
  );
}
