"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Container,
  Grid,
  Group,
  PasswordInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconArrowRight,
  IconChartDots3,
  IconFileAnalytics,
  IconLanguage,
  IconLock,
  IconMail,
  IconShieldCheck,
} from "@tabler/icons-react";
import { ApiError } from "@/lib/api";
import { useAuth, useI18n } from "@/components/providers";

export default function LoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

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
        paddingBlock: 32,
        position: "relative",
      }}
    >
      {/* Top-end language switch */}
      <Box style={{ position: "absolute", top: 20, insetInlineEnd: 24 }}>
        <Button
          variant="default"
          size="xs"
          leftSection={<IconLanguage size={14} stroke={1.8} />}
          onClick={() => setLocale(locale === "en" ? "ar" : "en")}
        >
          {locale === "en" ? "العربية" : "English"}
        </Button>
      </Box>

      <Container size="xl" w="100%">
        <Grid gutter={40} align="center">
          {/* Left Showcase Column — Halden Deep Petrol Hero Slab */}
          <Grid.Col span={{ base: 12, md: 6, lg: 7 }}>
            <Card p={{ base: "xl", sm: 36 }} className="hd-hero-slab">
              <Stack gap="lg">
              <Group gap="sm">
                <Box
                  w={44}
                  h={44}
                  style={{
                    borderRadius: 12,
                    background: "var(--acadion-primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow:
                      "inset 0 1px 0 rgba(255,255,255,0.32), 0 10px 24px -8px rgba(45, 91, 255, 0.55)",
                  }}
                >
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M12 4.5L18.5 18.5H15.4L14 15.2H10L8.6 18.5H5.5L12 4.5ZM12 9L10.9 12.4H13.1L12 9Z"
                      fill="#FFFFFF"
                    />
                  </svg>
                </Box>
                <Box>
                  <Text
                    fz={20}
                    fw={800}
                    lh={1.1}
                    style={{
                      fontFamily: "var(--font-display), var(--font-inter), sans-serif",
                      letterSpacing: "0.06em",
                    }}
                  >
                    ACADION
                  </Text>
                  <Text fz={12} c="var(--acadion-text-secondary)">
                    {t("brandSubtitle")}
                  </Text>
                </Box>
              </Group>

              <Box>
                <Badge
                  size="md"
                  variant="light"
                  color="cobalt"
                  mb="sm"
                  style={{ textTransform: "none", fontWeight: 600 }}
                >
                  {t("loginBadge")}
                </Badge>
                <Title
                  order={1}
                  fz={{ base: 32, sm: 42 }}
                  fw={800}
                  lh={1.18}
                  style={{
                    fontFamily: "var(--font-display), var(--font-inter), sans-serif",
                    letterSpacing: "-0.03em",
                  }}
                >
                  {t("loginHero")}
                </Title>
                <Text fz={16} lh={1.65} c="var(--acadion-text-secondary)" mt="md" maw={500}>
                  {t("loginSubtitle")}
                </Text>
              </Box>

              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md" mt="xs">
                <Card p="md">
                  <Stack gap={6}>
                    <IconShieldCheck size={20} color="var(--acadion-primary)" stroke={1.8} />
                    <Text
                      fz={22}
                      fw={700}
                      className="tabular-nums"
                      style={{ fontFamily: "var(--font-display), sans-serif" }}
                    >
                      89.5%
                    </Text>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {t("loginCard1Desc")}
                    </Text>
                  </Stack>
                </Card>

                <Card p="md">
                  <Stack gap={6}>
                    <IconChartDots3 size={20} color="var(--acadion-chart-secondary)" stroke={1.8} />
                    <Text
                      fz={22}
                      fw={700}
                      className="tabular-nums"
                      style={{ fontFamily: "var(--font-display), sans-serif" }}
                    >
                      36 → 62
                    </Text>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {t("loginCard2Desc")}
                    </Text>
                  </Stack>
                </Card>

                <Card p="md">
                  <Stack gap={6}>
                    <IconFileAnalytics size={20} color="var(--acadion-risk-low)" stroke={1.8} />
                    <Text
                      fz={22}
                      fw={700}
                      className="tabular-nums"
                      style={{ fontFamily: "var(--font-display), sans-serif" }}
                    >
                      A4 PDF
                    </Text>
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {t("loginCard3Desc")}
                    </Text>
                  </Stack>
                </Card>
              </SimpleGrid>
              </Stack>
            </Card>
          </Grid.Col>

          {/* Right Sign-In Card Column */}
          <Grid.Col span={{ base: 12, md: 6, lg: 5 }}>
            <Card p={{ base: "xl", sm: 36 }} className="acadion-hero-card" data-tint="brand">
              <Stack gap="lg">
                <Box>
                  <Title
                    order={2}
                    fz={24}
                    fw={700}
                    style={{
                      fontFamily: "var(--font-display), var(--font-inter), sans-serif",
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {t("loginTitle")}
                  </Title>
                  <Text fz={14} c="var(--acadion-text-secondary)" mt={4}>
                    {t("loginDesc")}
                  </Text>
                </Box>

                <form onSubmit={handleSubmit}>
                  <Stack gap="md">
                    {error && (
                      <Alert color="red" variant="light" icon={<IconAlertCircle size={16} />}>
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
                      value={password}
                      onChange={(e) => setPassword(e.currentTarget.value)}
                    />

                    <Button
                      type="submit"
                      size="md"
                      fullWidth
                      loading={submitting}
                      mt="xs"
                      rightSection={<IconArrowRight size={17} />}
                    >
                      {t("signInBtn")}
                    </Button>
                  </Stack>
                </form>

                <Box pt="xs" style={{ borderTop: "1px solid var(--card-border-gloss)" }}>
                  <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Text fz={12} c="var(--acadion-text-secondary)">
                      {t("quickFill")}
                    </Text>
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

                <Text fz={12} c="var(--acadion-text-secondary)" ta="center">
                  {t("responsibleDisclaimer")}
                </Text>
              </Stack>
            </Card>
          </Grid.Col>
        </Grid>
      </Container>
    </Box>
  );
}
