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
  Breadcrumbs,
  Burger,
  Button,
  Divider,
  Group,
  Kbd,
  Menu,
  ScrollArea,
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
  IconChevronLeft,
  IconChevronRight,
  IconDatabase,
  IconDotsVertical,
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

interface NavGroup {
  headingKey: TranslationKey;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    headingKey: "navMonitor",
    items: [
      { labelKey: "navOverview", href: "/", icon: IconLayoutDashboard },
      { labelKey: "navCohorts", href: "/cohorts", icon: IconFolders },
      { labelKey: "navBatch", href: "/batch", icon: IconUpload },
    ],
  },
  {
    headingKey: "navAct",
    items: [
      { labelKey: "navPredict", href: "/predict", icon: IconUserCheck },
      { labelKey: "navCases", href: "/cases", icon: IconBriefcase },
    ],
  },
  {
    headingKey: "navInsight",
    items: [{ labelKey: "navModels", href: "/models", icon: IconChartBar }],
  },
  {
    headingKey: "navSystem",
    items: [
      { labelKey: "navAdmin", href: "/admin", icon: IconShield, adminOnly: true },
      { labelKey: "navAbout", href: "/about", icon: IconInfoCircle },
    ],
  },
];

const ROUTE_TITLE_KEYS: Record<string, TranslationKey> = {
  "/": "navOverview",
  "/cohorts": "navCohorts",
  "/batch": "navBatch",
  "/predict": "navPredict",
  "/cases": "navCases",
  "/models": "navModels",
  "/admin": "navAdmin",
  "/about": "navAbout",
};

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
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="var(--acadion-primary)" />
      <path d="M12 5.5L17.5 17.5H14.8L13.6 14.7H10.4L9.2 17.5H6.5L12 5.5ZM12 9.4L11.1 12.2H12.9L12 9.4Z" fill="#FFFFFF" />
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
    sidebarCollapsed,
    setSidebarCollapsed,
  } = useUiPrefs();
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("light", { getInitialValueInEffect: true });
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

  const spotlightActions: SpotlightActionData[] = React.useMemo(() => {
    const items: SpotlightActionData[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.adminOnly && user?.role !== "admin") continue;
        const Icon = item.icon;
        items.push({
          id: item.href,
          label: t(item.labelKey),
          description: t(item.labelKey),
          leftSection: <Icon size={16} stroke={1.7} />,
          onClick: () => router.push(item.href),
        });
      }
    }
    return items;
  }, [router, user?.role, t]);

  const breadcrumbTitle = pathname.endsWith("/report")
    ? t("studentReport")
    : pathname.startsWith("/students/")
      ? t("studentDetail")
      : ROUTE_TITLE_KEYS[pathname]
        ? t(ROUTE_TITLE_KEYS[pathname])
        : "ACADION";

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
          placeholder: "Jump to a page...",
        }}
      />

      <MantineAppShell
        header={{ height: 56 }}
        navbar={{
          width: sidebarCollapsed ? 64 : 248,
          breakpoint: "md",
          collapsed: { mobile: !mobileOpened },
        }}
        padding={0}
        styles={{
          main: {
            backgroundColor: "var(--acadion-canvas)",
            minHeight: "100vh",
          },
          header: {
            backgroundColor: "var(--acadion-surface)",
            borderBottom: "1px solid var(--acadion-border)",
          },
          navbar: {
            backgroundColor: "var(--acadion-sidebar-bg)",
            borderRight: "1px solid var(--acadion-sidebar-border)",
            transition: "width 150ms ease",
          },
        }}
      >
        {/* Top Bar (56px) */}
        <MantineAppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
            {/* Left: Mobile Burger + Breadcrumbs + Command Search */}
            <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
              <Burger
                opened={mobileOpened}
                onClick={toggleMobile}
                hiddenFrom="md"
                size="sm"
                aria-label="Toggle navigation menu"
              />

              <Breadcrumbs
                separator="/"
                styles={{
                  separator: { color: "var(--acadion-text-secondary)", fontSize: 12 },
                }}
              >
                <Text
                  component={Link}
                  href="/"
                  fz={13}
                  fw={500}
                  c="var(--acadion-text-secondary)"
                  style={{ textDecoration: "none" }}
                >
                  ACADION
                </Text>
                <Text fz={13} fw={600} c="var(--acadion-text)">
                  {breadcrumbTitle}
                </Text>
              </Breadcrumbs>

              <UnstyledButton
                onClick={() => spotlight.open()}
                visibleFrom="sm"
                className="acadion-search-pill"
                aria-label="Open command search"
              >
                <IconSearch size={14} stroke={1.8} />
                <span>{t("searchPlaceholder")}</span>
                <Kbd size="xs" ml={6}>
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
                      fontWeight: 600,
                    },
                  }}
                >
                  {t("demoBadge")}
                </Badge>
              )}
            </Group>

            {/* Right: Model Selector, API Status Pill, Theme Toggle, View Menu */}
            <Group gap="xs" wrap="nowrap">
              <Select
                aria-label="Active prediction model"
                size="xs"
                w={168}
                visibleFrom="sm"
                allowDeselect={false}
                data={MODEL_SELECT_DATA}
                value={activeModel}
                onChange={(val) => {
                  if (val) setActiveModel(val as ServableModelKey);
                }}
              />

              <Badge
                component={Link}
                href="/about"
                size="md"
                variant="light"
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
                    backgroundColor: "var(--acadion-canvas)",
                    color: "var(--acadion-text)",
                    border: "1px solid var(--acadion-border)",
                    textTransform: "none",
                    fontWeight: 500,
                    height: 30,
                  },
                }}
              >
                {apiState === "online"
                  ? t("apiOnline")
                  : apiState === "waking"
                    ? t("apiWaking")
                    : t("apiOffline")}
              </Badge>

              <Tooltip label={locale === "en" ? "التبديل إلى العربية" : "Switch to English"}>
                <Button
                  variant="default"
                  size="xs"
                  h={30}
                  px={10}
                  leftSection={<IconLanguage size={14} stroke={1.8} />}
                  aria-label="Toggle language"
                  onClick={() => setLocale(locale === "en" ? "ar" : "en")}
                  styles={{
                    root: {
                      backgroundColor: "var(--acadion-surface)",
                      borderColor: "var(--acadion-border)",
                      color: "var(--acadion-text)",
                      fontWeight: 600,
                    },
                  }}
                >
                  {locale === "en" ? "عربي" : "EN"}
                </Button>
              </Tooltip>

              <Tooltip label={computedColorScheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
                <ActionIcon
                  variant="default"
                  size={30}
                  radius="6px"
                  aria-label="Toggle color scheme"
                  onClick={() =>
                    setColorScheme(computedColorScheme === "dark" ? "light" : "dark")
                  }
                  styles={{
                    root: {
                      backgroundColor: "var(--acadion-surface)",
                      borderColor: "var(--acadion-border)",
                      color: "var(--acadion-text)",
                    },
                  }}
                >
                  {computedColorScheme === "dark" ? (
                    <IconSun size={15} stroke={1.8} />
                  ) : (
                    <IconMoon size={15} stroke={1.8} />
                  )}
                </ActionIcon>
              </Tooltip>

              <Menu position="bottom-end" width={236} closeOnItemClick={false}>
                <Menu.Target>
                  <Button
                    variant="default"
                    size="xs"
                    h={30}
                    leftSection={<IconAdjustmentsHorizontal size={14} stroke={1.8} />}
                    styles={{
                      root: {
                        backgroundColor: "var(--acadion-surface)",
                        borderColor: "var(--acadion-border)",
                        color: "var(--acadion-text)",
                      },
                    }}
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
                          <Text fz={13}>Mask Student IDs</Text>
                        </Group>
                      }
                      checked={maskIds}
                      onChange={(e) => setMaskIds(e.currentTarget.checked)}
                    />
                  </Stack>
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
        </MantineAppShell.Header>

        {/* Left Sidebar (248px navy / 64px rail) */}
        <MantineAppShell.Navbar p={0}>
          <Box
            h={56}
            px={sidebarCollapsed ? "xs" : "md"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: sidebarCollapsed ? "center" : "space-between",
              borderBottom: "1px solid var(--acadion-sidebar-border)",
            }}
          >
            <Link
              href="/"
              onClick={closeMobile}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                textDecoration: "none",
              }}
            >
              <AcadionLogoMark />
              {!sidebarCollapsed && (
                <Text fz={15} fw={600} c="#FFFFFF" style={{ letterSpacing: "-0.01em" }}>
                  ACADION
                </Text>
              )}
            </Link>

            {!sidebarCollapsed && (
              <Tooltip label="Collapse sidebar" position="right">
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  visibleFrom="md"
                  aria-label="Collapse sidebar"
                  onClick={() => setSidebarCollapsed(true)}
                  styles={{ root: { color: "var(--acadion-sidebar-text-muted)" } }}
                >
                  <IconChevronLeft size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Box>

          <ScrollArea flex={1} px={sidebarCollapsed ? 8 : 12} py="xs">
            <Stack gap="sm">
              {NAV_GROUPS.map((group) => {
                const visibleItems = group.items.filter(
                  (item) => !item.adminOnly || user?.role === "admin"
                );
                if (visibleItems.length === 0) return null;

                return (
                  <Box key={group.headingKey}>
                    {!sidebarCollapsed && (
                      <Text
                        fz={11}
                        fw={600}
                        tt="uppercase"
                        c="var(--acadion-sidebar-text-muted)"
                        px={12}
                        mb={4}
                        style={{ letterSpacing: "0.06em" }}
                      >
                        {t(group.headingKey)}
                      </Text>
                    )}
                    <Stack gap={1}>
                      {visibleItems.map((item) => {
                        const Icon = item.icon;
                        const labelText = t(item.labelKey);
                        const active =
                          item.href === "/"
                            ? pathname === "/"
                            : pathname.startsWith(item.href);

                        const linkNode = (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={closeMobile}
                            data-active={active ? "true" : "false"}
                            className="acadion-nav-item"
                            style={
                              sidebarCollapsed
                                ? { justifyContent: "center", padding: "9px 0" }
                                : undefined
                            }
                          >
                            <span className="acadion-nav-icon">
                              <Icon size={16} stroke={1.8} />
                            </span>
                            {!sidebarCollapsed && <span>{labelText}</span>}
                          </Link>
                        );

                        return sidebarCollapsed ? (
                          <Tooltip key={item.href} label={labelText} position="right">
                            {linkNode}
                          </Tooltip>
                        ) : (
                          linkNode
                        );
                      })}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          </ScrollArea>

          {/* Expand rail button when collapsed */}
          {sidebarCollapsed && (
            <Box px={8} pb={8} visibleFrom="md" style={{ display: "flex", justifyContent: "center" }}>
              <Tooltip label="Expand sidebar" position="right">
                <ActionIcon
                  variant="subtle"
                  size="md"
                  aria-label="Expand sidebar"
                  onClick={() => setSidebarCollapsed(false)}
                  styles={{ root: { color: "var(--acadion-sidebar-text-muted)" } }}
                >
                  <IconChevronRight size={16} />
                </ActionIcon>
              </Tooltip>
            </Box>
          )}

          {/* User Card Pinned to Bottom */}
          <Divider color="var(--acadion-sidebar-border)" />
          <Box p={sidebarCollapsed ? 8 : 12}>
            {user ? (
              <Menu position="top-end" width={200}>
                <Menu.Target>
                  <UnstyledButton
                    w="100%"
                    p={6}
                    style={{
                      borderRadius: 6,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: sidebarCollapsed ? "center" : "space-between",
                      gap: 10,
                    }}
                  >
                    <Group gap={10} wrap="nowrap" style={{ minWidth: 0 }}>
                      <Avatar size={32} radius="6px" color="cobalt" variant="filled">
                        {userInitials}
                      </Avatar>
                      {!sidebarCollapsed && (
                        <Box style={{ minWidth: 0 }}>
                          <Text fz={13} fw={500} c="#FFFFFF" truncate>
                            {user.name}
                          </Text>
                          <Badge
                            size="xs"
                            variant="light"
                            styles={{
                              root: {
                                backgroundColor: "rgba(255,255,255,0.12)",
                                color: "#E2E8F0",
                                textTransform: "capitalize",
                                fontWeight: 500,
                              },
                            }}
                          >
                            {user.role}
                          </Badge>
                        </Box>
                      )}
                    </Group>
                    {!sidebarCollapsed && (
                      <IconDotsVertical
                        size={15}
                        color="var(--acadion-sidebar-text-muted)"
                        style={{ flexShrink: 0 }}
                      />
                    )}
                  </UnstyledButton>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>{user.email}</Menu.Label>
                  <Menu.Item
                    color="red"
                    leftSection={<IconLogout size={15} />}
                    onClick={handleLogout}
                  >
                    Sign out
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            ) : (
              <Button component={Link} href="/login" fullWidth size="xs" variant="light">
                {sidebarCollapsed ? "In" : "Sign in"}
              </Button>
            )}
          </Box>
        </MantineAppShell.Navbar>

        {/* Main Content Area (24px consistent padding) */}
        <MantineAppShell.Main>
          {apiState === "offline" && (
            <Box px={24} pt={16}>
              <Alert
                color="red"
                variant="light"
                icon={<IconAlertCircle size={16} />}
                title="Backend API unreachable"
                styles={{
                  root: {
                    backgroundColor: "var(--acadion-risk-high-bg)",
                    border: "1px solid var(--acadion-risk-high-border)",
                  },
                }}
              >
                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                  <Text fz={13} c="var(--acadion-risk-high-text)">
                    Predictions and cohort data cannot be loaded until the FastAPI server responds.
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
            </Box>
          )}

          <Box p={24} maw={1440} mx="auto">
            {children}
          </Box>
        </MantineAppShell.Main>
      </MantineAppShell>
    </>
  );
}
