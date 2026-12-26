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
    sidebarCollapsed,
    setSidebarCollapsed,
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

  // Never flash the dashboard shell to unauthenticated visitors; redirect straight to /login
  if (!allowUnauthenticated && (loading || !user)) {
    return (
      <Box
        mih="100vh"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text fz={13} c="var(--acadion-text-secondary)">
          {loading ? "Loading workspace..." : "Redirecting to sign in..."}
        </Text>
      </Box>
    );
  }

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

      <MantineAppShell
        header={{ height: 58 }}
        navbar={{
          width: sidebarCollapsed ? 68 : 248,
          breakpoint: "md",
          collapsed: { mobile: !mobileOpened },
        }}
        padding={0}
        styles={{
          navbar: {
            backgroundColor: "var(--acadion-sidebar-bg)",
            borderInlineEnd: "1px solid var(--acadion-sidebar-border)",
            transition: "width 180ms ease",
          },
        }}
      >
        {/* Top Bar (58px Halden Frosted Bar) */}
        <MantineAppShell.Header>
          <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap="sm">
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
                  fw={600}
                  c="var(--acadion-text-secondary)"
                  style={{ textDecoration: "none" }}
                >
                  ACADION
                </Text>
                <Text fz={13} fw={700} c="var(--acadion-text)">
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
            </Group>

            <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
              <Select
                aria-label="Active prediction model"
                size="xs"
                w={196}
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
            </Group>
          </Group>
        </MantineAppShell.Header>

        {/* Halden Petrol Collapsible Left Sidebar */}
        <MantineAppShell.Navbar p={0} style={{ display: "flex", flexDirection: "column" }}>
          <Box
            h={58}
            px={sidebarCollapsed ? 12 : 16}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: sidebarCollapsed ? "center" : "space-between",
              borderBottom: "1px solid var(--acadion-sidebar-border)",
              flexShrink: 0,
            }}
          >
            <Link
              href="/"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                textDecoration: "none",
                color: "#EEF7F7",
              }}
            >
              <AcadionLogoMark />
              {!sidebarCollapsed && (
                <Text fz={17} fw={800} c="#EEF7F7" style={{ letterSpacing: "-0.03em" }}>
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

          <ScrollArea flex={1} px={sidebarCollapsed ? 8 : 12} py="sm">
            <Stack gap="md">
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
                        fw={700}
                        tt="uppercase"
                        c="var(--acadion-sidebar-text-muted)"
                        px={10}
                        mb={6}
                        style={{ letterSpacing: "0.08em" }}
                      >
                        {t(group.headingKey)}
                      </Text>
                    )}
                    <Stack gap={3}>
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
                            className="hd-nav-tab"
                            style={{
                              width: "100%",
                              height: 38,
                              justifyContent: sidebarCollapsed ? "center" : "flex-start",
                              padding: sidebarCollapsed ? "0" : "0 11px",
                              color: active ? "#EEF7F7" : "var(--acadion-sidebar-text)",
                              backgroundColor: active
                                ? "var(--acadion-sidebar-active-bg)"
                                : "transparent",
                              boxShadow: active
                                ? "inset 0 0 0 1px rgba(85, 180, 188, 0.28)"
                                : "none",
                            }}
                          >
                            <Icon
                              size={17}
                              stroke={1.8}
                              color={active ? "var(--hd-a400)" : undefined}
                            />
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

          {sidebarCollapsed && (
            <Box
              px={8}
              pb={8}
              visibleFrom="md"
              style={{ display: "flex", justifyContent: "center" }}
            >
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
                      borderRadius: 10,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: sidebarCollapsed ? "center" : "space-between",
                      gap: 8,
                    }}
                  >
                    <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                      <Avatar
                        size={32}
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
                      {!sidebarCollapsed && (
                        <Box style={{ minWidth: 0 }}>
                          <Text fz={13} fw={600} c="#EEF7F7" truncate>
                            {user.name}
                          </Text>
                          <Text
                            fz={11}
                            c="var(--acadion-sidebar-text-muted)"
                            tt="capitalize"
                            truncate
                          >
                            {user.role}
                          </Text>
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
                    {t("signOut")}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            ) : null}
          </Box>
        </MantineAppShell.Navbar>

        {/* Main Workspace Canvas */}
        <MantineAppShell.Main>
          <Box maw={1480} mx="auto" px={{ base: "md", lg: 24 }} py={{ base: "md", lg: 24 }}>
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
