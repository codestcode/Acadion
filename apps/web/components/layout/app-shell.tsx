"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ActionIcon,
  Alert,
  AppShell as MantineAppShell,
  Avatar,
  Badge,
  Box,
  Burger,
  Button,
  Divider,
  Drawer,
  Group,
  Kbd,
  Menu,
  Select,
  Stack,
  Switch,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { Spotlight, spotlight, type SpotlightActionData } from "@mantine/spotlight";
import {
  IconAdjustmentsHorizontal,
  IconAlertCircle,
  IconBriefcase,
  IconChartBar,
  IconDatabase,
  IconEyeOff,
  IconFolders,
  IconInfoCircle,
  IconLanguage,
  IconLayoutDashboard,
  IconLogout,
  IconMoon,
  IconPresentation,
  IconRefresh,
  IconSearch,
  IconShield,
  IconSun,
  IconUpload,
  IconUserCheck,
} from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { MODEL_DISPLAY_NAMES } from "@/lib/labels";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import type { TranslationKey } from "@/lib/i18n";
import type { HealthResponse, ServableModelKey } from "@/types/api";

interface NavItem {
  labelKey: TranslationKey;
  href: string;
  icon: typeof IconLayoutDashboard;
  adminOnly?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { labelKey: "navOverview", href: "/", icon: IconLayoutDashboard },
  { labelKey: "navPredict", href: "/predict", icon: IconUserCheck },
  { labelKey: "navBatch", href: "/batch", icon: IconUpload },
  { labelKey: "navCohorts", href: "/cohorts", icon: IconFolders },
  { labelKey: "navCases", href: "/cases", icon: IconBriefcase },
  { labelKey: "navModels", href: "/models", icon: IconChartBar },
  { labelKey: "navAdmin", href: "/admin", icon: IconShield, adminOnly: true },
  { labelKey: "navAbout", href: "/about", icon: IconInfoCircle },
];

const MODEL_SELECT_DATA = [
  {
    group: "All Students (89.5% Acc)",
    items: [
      { value: "lightgbm", label: MODEL_DISPLAY_NAMES.lightgbm },
      { value: "ensemble", label: MODEL_DISPLAY_NAMES.ensemble },
      { value: "mlp", label: MODEL_DISPLAY_NAMES.mlp },
      { value: "tabular_resnet", label: MODEL_DISPLAY_NAMES.tabular_resnet },
    ],
  },
  {
    group: "Confirmed Outcomes (93.8% Acc)",
    items: [
      { value: "confirmed_ensemble", label: `${MODEL_DISPLAY_NAMES.confirmed_ensemble} (93.8%)` },
      { value: "confirmed_lightgbm", label: `${MODEL_DISPLAY_NAMES.confirmed_lightgbm} (93.7%)` },
    ],
  },
];

function AcadionLogoMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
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
  );
}

export function AppShell({
  children,
  allowUnauthenticated = false,
}: {
  children: React.ReactNode;
  allowUnauthenticated?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const { locale, setLocale, t } = useI18n();
  const {
    activeModel,
    setActiveModel,
    demoMode,
    setDemoMode,
    presentationMode,
    setPresentationMode,
    maskIds,
    setMaskIds,
  } = useUiPrefs();
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", { getInitialValueInEffect: true });
  const [mobileOpened, { toggle: toggleMobile, close: closeMobile }] = useDisclosure(false);

  const healthQuery = useQuery<HealthResponse>({
    queryKey: ["system-health"],
    queryFn: () => apiRequest<HealthResponse>("/api/v1/health", { auth: false }),
    refetchInterval: 45_000,
    retry: 0,
  });

  React.useEffect(() => {
    if (!allowUnauthenticated && !loading && !user) {
      router.replace("/login");
    }
  }, [allowUnauthenticated, loading, user, router]);

  const apiState: "online" | "waking" | "offline" = healthQuery.isLoading
    ? "waking"
    : healthQuery.isError || healthQuery.data?.status !== "ok"
      ? "offline"
      : "online";

  const visibleNav = React.useMemo(
    () => PRIMARY_NAV.filter((item) => !item.adminOnly || user?.role === "admin"),
    [user?.role]
  );

  const spotlightActions: SpotlightActionData[] = React.useMemo(
    () =>
      visibleNav.map((item) => {
        const Icon = item.icon;
        return {
          id: item.href,
          label: t(item.labelKey),
          description: t(item.labelKey),
          leftSection: <Icon size={16} stroke={1.7} />,
          onClick: () => router.push(item.href),
        };
      }),
    [visibleNav, router, t]
  );

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  const userInitials = (user?.name ?? "AD")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <Spotlight
        actions={spotlightActions}
        nothingFound="No matching pages"
        highlightQuery
        shortcut={["mod + K"]}
        searchProps={{
          leftSection: <IconSearch size={16} stroke={1.7} />,
          placeholder: t("searchPlaceholder"),
        }}
      />

      {/* Mobile Navigation Drawer */}
      <Drawer
        opened={mobileOpened}
        onClose={closeMobile}
        size="xs"
        title={
          <Group gap="xs">
            <AcadionLogoMark />
            <Text fz={16} fw={800} style={{ letterSpacing: "-0.03em" }}>
              ACADION
            </Text>
          </Group>
        }
      >
        <Stack gap={4} mt="sm">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobile}
                data-active={active ? "true" : "false"}
                className="hd-nav-tab"
                style={{ width: "100%", height: 42, justifyContent: "flex-start" }}
              >
                <Icon size={18} stroke={1.8} />
                <span>{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </Stack>
      </Drawer>

      <MantineAppShell header={{ height: 64 }} padding={0}>
        {/* Halden Sticky Top Bar (64px) */}
        <MantineAppShell.Header>
          <Box
            h="100%"
            maw={1520}
            mx="auto"
            px={{ base: "md", lg: "lg" }}
            style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}
          >
            {/* Left: Mobile Burger + Brand + Halden Horizontal Pill Nav */}
            <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
              <Burger
                opened={mobileOpened}
                onClick={toggleMobile}
                hiddenFrom="lg"
                size="sm"
                aria-label="Toggle navigation menu"
              />

              <Link
                href="/"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 9,
                  textDecoration: "none",
                  color: "var(--acadion-text)",
                  flexShrink: 0,
                }}
              >
                <AcadionLogoMark />
                <Text fz={18} fw={800} style={{ letterSpacing: "-0.04em" }}>
                  ACADION
                </Text>
              </Link>

              <Group gap={2} wrap="nowrap" visibleFrom="lg" ml={6}>
                {visibleNav.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      data-active={active ? "true" : "false"}
                      className="hd-nav-tab"
                    >
                      <Icon size={16} stroke={1.8} />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  );
                })}
              </Group>
            </Group>

            {/* Right: Search, Demo Pill, Model Selector, API Status, Language, Theme, View, User */}
            <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
              <UnstyledButton
                onClick={() => spotlight.open()}
                visibleFrom="xl"
                className="acadion-search-pill"
                aria-label="Open command search"
              >
                <IconSearch size={14} stroke={1.8} />
                <span>{t("searchPlaceholder")}</span>
                <Kbd size="xs" ml={4}>
                  Ctrl K
                </Kbd>
              </UnstyledButton>

              {demoMode && (
                <Badge
                  size="sm"
                  variant="light"
                  leftSection={<IconDatabase size={12} stroke={1.8} />}
                  styles={{
                    root: {
                      backgroundColor: "var(--acadion-risk-medium-bg)",
                      color: "var(--acadion-risk-medium-text)",
                      border: "1px solid var(--acadion-risk-medium-border)",
                      textTransform: "none",
                      fontWeight: 700,
                    },
                  }}
                >
                  {t("demoBadge")}
                </Badge>
              )}

              <Select
                aria-label="Active prediction model"
                size="xs"
                w={188}
                visibleFrom="md"
                allowDeselect={false}
                data={MODEL_SELECT_DATA}
                value={activeModel}
                onChange={(val) => {
                  if (val) setActiveModel(val as ServableModelKey);
                }}
              />

              <Tooltip
                label={
                  apiState === "online"
                    ? t("apiOnline")
                    : apiState === "waking"
                      ? t("apiWaking")
                      : t("apiOffline")
                }
              >
                <Badge
                  component={Link}
                  href="/about"
                  size="sm"
                  variant="light"
                  visibleFrom="sm"
                  style={{ cursor: "pointer", textDecoration: "none" }}
                  leftSection={
                    <Box
                      w={7}
                      h={7}
                      style={{
                        borderRadius: "50%",
                        backgroundColor:
                          apiState === "online"
                            ? "var(--acadion-risk-low)"
                            : apiState === "waking"
                              ? "var(--acadion-risk-medium)"
                              : "var(--acadion-risk-high)",
                      }}
                    />
                  }
                  styles={{
                    root: {
                      backgroundColor: "var(--acadion-surface)",
                      color: "var(--acadion-text)",
                      border: "1px solid var(--acadion-border)",
                      textTransform: "none",
                      fontWeight: 600,
                      height: 32,
                    },
                  }}
                >
                  {apiState === "online"
                    ? t("apiOnline")
                    : apiState === "waking"
                      ? t("apiWaking")
                      : t("apiOffline")}
                </Badge>
              </Tooltip>

              <Tooltip label={locale === "en" ? "التبديل إلى العربية" : "Switch to English"}>
                <Button
                  variant="default"
                  size="xs"
                  h={32}
                  px={10}
                  leftSection={<IconLanguage size={14} stroke={1.8} />}
                  aria-label="Toggle language"
                  onClick={() => setLocale(locale === "en" ? "ar" : "en")}
                >
                  {locale === "en" ? "عربي" : "EN"}
                </Button>
              </Tooltip>

              <Tooltip
                label={
                  computedColorScheme === "dark" ? "Switch to light mode" : "Switch to dark mode"
                }
              >
                <ActionIcon
                  variant="default"
                  size={32}
                  radius="10px"
                  aria-label="Toggle color scheme"
                  onClick={() =>
                    setColorScheme(computedColorScheme === "dark" ? "light" : "dark")
                  }
                >
                  {computedColorScheme === "dark" ? (
                    <IconSun size={16} stroke={1.8} />
                  ) : (
                    <IconMoon size={16} stroke={1.8} />
                  )}
                </ActionIcon>
              </Tooltip>

              <Menu position="bottom-end" width={236} closeOnItemClick={false}>
                <Menu.Target>
                  <Button
                    variant="default"
                    size="xs"
                    h={32}
                    px={10}
                    leftSection={<IconAdjustmentsHorizontal size={14} stroke={1.8} />}
                  >
                    {t("viewMenu")}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown p="xs">
                  <Menu.Label>{t("viewMenu")}</Menu.Label>
                  <Stack gap="xs" px="xs" py={4}>
                    <Switch
                      size="xs"
                      label={
                        <Group gap={6}>
                          <IconDatabase size={14} />
                          <Text fz={13}>{t("demoMode")}</Text>
                        </Group>
                      }
                      checked={demoMode}
                      onChange={(e) => setDemoMode(e.currentTarget.checked)}
                    />
                    <Switch
                      size="xs"
                      label={
                        <Group gap={6}>
                          <IconPresentation size={14} />
                          <Text fz={13}>{t("presentationMode")}</Text>
                        </Group>
                      }
                      checked={presentationMode}
                      onChange={(e) => setPresentationMode(e.currentTarget.checked)}
                    />
                    <Switch
                      size="xs"
                      label={
                        <Group gap={6}>
                          <IconEyeOff size={14} />
                          <Text fz={13}>{t("maskIds")}</Text>
                        </Group>
                      }
                      checked={maskIds}
                      onChange={(e) => setMaskIds(e.currentTarget.checked)}
                    />
                  </Stack>
                </Menu.Dropdown>
              </Menu>

              {user && (
                <Menu position="bottom-end" width={210}>
                  <Menu.Target>
                    <UnstyledButton aria-label="Account menu" ml={2}>
                      <Avatar
                        size={34}
                        radius="xl"
                        styles={{
                          placeholder: {
                            backgroundColor: "var(--hd-a700)",
                            color: "#EEF7F7",
                            fontSize: 12,
                            fontWeight: 700,
                          },
                        }}
                      >
                        {userInitials}
                      </Avatar>
                    </UnstyledButton>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Label>
                      <Text fz={13} fw={700} c="var(--acadion-text)">
                        {user.name}
                      </Text>
                      <Text fz={11} c="var(--acadion-text-secondary)" tt="capitalize">
                        {user.role} · {user.email}
                      </Text>
                    </Menu.Label>
                    <Divider my={4} />
                    <Menu.Item
                      color="red"
                      leftSection={<IconLogout size={15} />}
                      onClick={handleLogout}
                    >
                      {t("signOut")}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              )}
            </Group>
          </Box>
        </MantineAppShell.Header>

        {/* Main Workspace Canvas */}
        <MantineAppShell.Main>
          <Box
            maw={1520}
            mx="auto"
            px={{ base: "md", lg: "lg" }}
            py={{ base: "md", lg: 24 }}
          >
            {apiState === "offline" && (
              <Alert
                color="red"
                variant="light"
                icon={<IconAlertCircle size={16} />}
                mb="md"
                title="Prediction API is offline"
              >
                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                  <Text fz={13}>
                    Could not reach the FastAPI backend. Verify the server is running and retry.
                  </Text>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconRefresh size={13} />}
                    onClick={() => healthQuery.refetch()}
                  >
                    Retry
                  </Button>
                </Group>
              </Alert>
            )}

            {children}
          </Box>
        </MantineAppShell.Main>
      </MantineAppShell>
    </>
  );
}
