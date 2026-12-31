"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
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
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import {
  Spotlight,
  spotlight,
  type SpotlightActionData,
  type SpotlightActionGroupData,
} from "@mantine/spotlight";
import {
  IconAdjustmentsHorizontal,
  IconAlertCircle,
  IconBell,
  IconBriefcase,
  IconCalendarEvent,
  IconChartBar,
  IconChecklist,
  IconChevronLeft,
  IconChevronRight,
  IconDatabase,
  IconDotsVertical,
  IconEyeOff,
  IconFolders,
  IconHeartHandshake,
  IconHistory,
  IconInfoCircle,
  IconLanguage,
  IconLayoutDashboard,
  IconLogout,
  IconMail,
  IconMoon,
  IconPresentation,
  IconRefresh,
  IconScale,
  IconSchool,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconSun,
  IconUpload,
  IconUserCheck,
  IconUsers,
} from "@tabler/icons-react";
import { apiRequest, ApiError } from "@/lib/api";
import { getCourseLabel, getRoleLabel } from "@/lib/labels";
import { formatPct, maskStudentId } from "@/lib/risk";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { AcadionBrandMark } from "@/components/acadion/brand-mark";
import { AcadionLogoLoader } from "@/components/acadion/logo-loader";
import type { TranslationKey } from "@/lib/i18n";
import type { HealthResponse, PaginatedStudents, ServableModelKey } from "@/types/api";

interface NavItem {
  labelKey: TranslationKey;
  customLabel?: string;
  customLabelAr?: string;
  href: string;
  icon: typeof IconLayoutDashboard;
  adminOnly?: boolean;
  staffOnly?: boolean;
  studentOnly?: boolean;
}

interface NavGroup {
  headingKey: TranslationKey;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    headingKey: "navMonitor",
    items: [
      { labelKey: "navOverview", href: "/overview", icon: IconLayoutDashboard, staffOnly: true },
      {
        labelKey: "navOverview",
        customLabel: "My Progress",
        customLabelAr: "تقدمي الدراسي",
        href: "/student-portal",
        icon: IconLayoutDashboard,
        studentOnly: true,
      },
      {
        labelKey: "navOverview",
        customLabel: "Tasks & Goals",
        customLabelAr: "المهام والأهداف",
        href: "/student-portal/tasks",
        icon: IconChecklist,
        studentOnly: true,
      },
      {
        labelKey: "navOverview",
        customLabel: "Meetings & Help",
        customLabelAr: "المواعيد والمساعدة",
        href: "/student-portal/meetings",
        icon: IconCalendarEvent,
        studentOnly: true,
      },
      {
        labelKey: "navOverview",
        customLabel: "AI Study Coach",
        customLabelAr: "المساعد الدراسي",
        href: "/student-portal/coach",
        icon: IconSparkles,
        studentOnly: true,
      },
      {
        labelKey: "navOverview",
        customLabel: "Wellbeing",
        customLabelAr: "الرفاهية والدعم",
        href: "/student-portal/wellbeing",
        icon: IconHeartHandshake,
        studentOnly: true,
      },
      { labelKey: "navCohorts", href: "/cohorts", icon: IconFolders, staffOnly: true },
      { labelKey: "navBatch", href: "/batch", icon: IconUpload, staffOnly: true },
    ],
  },
  {
    headingKey: "navAct",
    items: [
      { labelKey: "navPredict", href: "/predict", icon: IconUserCheck, staffOnly: true },
      { labelKey: "navCases", href: "/cases", icon: IconBriefcase, staffOnly: true },
      {
        labelKey: "navCases",
        customLabel: "Meetings & Slots",
        customLabelAr: "المواعيد وساعات المكتب",
        href: "/meetings",
        icon: IconCalendarEvent,
        staffOnly: true,
      },
      {
        labelKey: "navCases",
        customLabel: "Wellbeing & Help",
        customLabelAr: "الرفاهية وطلبات الدعم",
        href: "/support",
        icon: IconHeartHandshake,
        staffOnly: true,
      },
      {
        labelKey: "navCases",
        customLabel: "Messages",
        customLabelAr: "الرسائل",
        href: "/messages",
        icon: IconMail,
      },
    ],
  },
  {
    headingKey: "navInsight",
    items: [
      { labelKey: "navModels", href: "/models", icon: IconChartBar, adminOnly: true },
      {
        labelKey: "navModels",
        customLabel: "Model Guide",
        customLabelAr: "دليل النماذج",
        href: "/docs/models",
        icon: IconInfoCircle,
        staffOnly: true,
      },
    ],
  },
  {
    headingKey: "navSystem",
    items: [
      {
        labelKey: "navAdmin",
        customLabel: "Majors & Assignments",
        customLabelAr: "التخصصات والتوزيع",
        href: "/admin/majors",
        icon: IconSchool,
        adminOnly: true,
      },
      {
        labelKey: "navAdmin",
        customLabel: "Users & Access",
        customLabelAr: "المستخدمون والصلاحيات",
        href: "/admin/users",
        icon: IconUsers,
        adminOnly: true,
      },
      {
        labelKey: "navAdmin",
        customLabel: "Workload & Fairness",
        customLabelAr: "العبء والعدالة",
        href: "/admin/operations",
        icon: IconScale,
        adminOnly: true,
      },
      {
        labelKey: "navAdmin",
        customLabel: "Audit Log",
        customLabelAr: "سجل التدقيق",
        href: "/admin/audit",
        icon: IconHistory,
        adminOnly: true,
      },
      {
        labelKey: "navAdmin",
        customLabel: "Settings",
        customLabelAr: "الإعدادات",
        href: "/settings",
        icon: IconSettings,
        staffOnly: true,
      },
    ],
  },
];

const ROUTE_TITLE_KEYS: Record<string, TranslationKey> = {
  "/overview": "navOverview",
  "/cohorts": "navCohorts",
  "/batch": "navBatch",
  "/predict": "navPredict",
  "/cases": "navCases",
  "/models": "navModels",
  "/docs/models": "navModels",
  "/admin": "navAdmin",
  "/about": "navAbout",
};

const MODEL_SELECT_DATA = [
  {
    group: "Recommended",
    items: [
      { value: "confirmed_lightgbm", label: "Graduation Forecast (93.7%)" },
      { value: "lightgbm", label: "All-Students Early Check (89.5%)" },
    ],
  },
  {
    group: "More Models",
    items: [
      { value: "ensemble", label: "Balanced Multi-Model Check (89.3%)" },
      { value: "tabular_resnet", label: "Deep Pattern Check (88.8%)" },
      { value: "mlp", label: "Neural Baseline Check (88.6%)" },
    ],
  },
];

function AcadionLogoMark() {
  return <AcadionBrandMark size={30} variant="dark" />;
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
  const queryClient = useQueryClient();
  const { user, loading, logout } = useAuth();
  const [switchingModel, setSwitchingModel] = React.useState(false);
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
  const [spotlightQuery, setSpotlightQuery] = React.useState("");
  const [debouncedSpotlight] = useDebouncedValue(spotlightQuery.trim(), 220);

  const studentLookupQuery = useQuery<PaginatedStudents>({
    queryKey: ["spotlight-students", debouncedSpotlight, demoMode],
    queryFn: () => {
      const params = new URLSearchParams();
      params.set("is_demo", String(demoMode));
      params.set("search", debouncedSpotlight);
      params.set("page_size", "6");
      return apiRequest<PaginatedStudents>(`/api/v1/students?${params.toString()}`);
    },
    enabled: Boolean(user) && user?.role !== "viewer" && debouncedSpotlight.length >= 2,
  });

  const healthQuery = useQuery<HealthResponse>({
    queryKey: ["system-health"],
    queryFn: () => apiRequest<HealthResponse>("/api/v1/health", { auth: false }),
    refetchInterval: 45_000,
    retry: 0,
  });

  React.useEffect(() => {
    if (!allowUnauthenticated && !loading && !user) {
      router.replace("/login");
    } else if (
      user?.role === "viewer" &&
      (pathname === "/" ||
        pathname === "/overview" ||
        pathname.startsWith("/admin") ||
        pathname.startsWith("/cases") ||
        pathname.startsWith("/cohorts") ||
        pathname.startsWith("/batch") ||
        pathname.startsWith("/predict") ||
        pathname.startsWith("/models") ||
        pathname.startsWith("/students"))
    ) {
      router.replace("/student-portal");
    }
  }, [allowUnauthenticated, loading, user, router, pathname]);

  const notificationsQuery = useQuery<
    Array<{ id: string; title: string; body: string; is_read: boolean; link: string | null }>
  >({
    queryKey: ["portal-notifications"],
    queryFn: () =>
      apiRequest<
        Array<{ id: string; title: string; body: string; is_read: boolean; link: string | null }>
      >("/api/v1/portal/notifications"),
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });
  const unreadNotifCount = (notificationsQuery.data ?? []).filter((n) => !n.is_read).length;

  const apiState: "online" | "waking" | "offline" = healthQuery.isLoading
    ? "waking"
    : healthQuery.isError || healthQuery.data?.status !== "ok"
      ? "offline"
      : "online";

  const spotlightActions: (SpotlightActionGroupData | SpotlightActionData)[] = React.useMemo(() => {
    const navItems: SpotlightActionData[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.adminOnly && user?.role !== "admin") continue;
        const Icon = item.icon;
        navItems.push({
          id: item.href,
          label: t(item.labelKey),
          description: item.href,
          leftSection: <Icon size={16} stroke={1.7} />,
          onClick: () => router.push(item.href),
        });
      }
    }

    const studentItems: SpotlightActionData[] = (studentLookupQuery.data?.items ?? []).map((st) => ({
      id: `student-${st.id}`,
      label: st.full_name
        ? `${st.full_name} (${maskStudentId(st.external_student_id, maskIds)})`
        : maskStudentId(st.external_student_id, maskIds),
      description: `${getCourseLabel(st.course)}${
        st.latest_prediction
          ? ` · ${formatPct(st.latest_prediction.dropout_probability, 0)} risk`
          : ""
      }`,
      leftSection: <IconUserCheck size={16} stroke={1.7} />,
      onClick: () => router.push(`/students/${st.id}`),
    }));

    const groups: SpotlightActionGroupData[] = [
      { group: locale === "ar" ? "الصفحات" : "Navigation", actions: navItems },
    ];
    if (studentItems.length > 0) {
      groups.unshift({
        group: locale === "ar" ? "الطلاب" : "Students",
        actions: studentItems,
      });
    }
    return groups;
  }, [router, user?.role, t, studentLookupQuery.data?.items, maskIds, locale]);

  const breadcrumbTitle = pathname.endsWith("/report")
    ? t("studentReport")
    : pathname.startsWith("/students/")
      ? t("studentDetail")
      : ROUTE_TITLE_KEYS[pathname]
        ? t(ROUTE_TITLE_KEYS[pathname])
        : "ACADION";

  const handleSwitchActiveModel = async (nextModel: ServableModelKey) => {
    if (nextModel === activeModel || switchingModel) return;
    setSwitchingModel(true);
    try {
      const res = await apiRequest<{
        name: string;
        display_name: string;
        rescored_count: number;
        cached_count: number;
      }>("/api/v1/models/active", {
        method: "PATCH",
        body: { model_name: nextModel },
        timeoutMs: 60_000,
      });
      setActiveModel(nextModel);
      await queryClient.invalidateQueries();
      notifications.show({
        title: locale === "ar" ? "تم تحديث النموذج النشط" : "Active model updated",
        message:
          locale === "ar"
            ? `${res.display_name} (${res.rescored_count} مُعاد تقييمه، ${res.cached_count} من الذاكرة المؤقتة)`
            : `${res.display_name} (${res.rescored_count} scored, ${res.cached_count} cached)`,
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: locale === "ar" ? "تعذّر تبديل النموذج" : "Could not switch model",
        message:
          err instanceof ApiError
            ? err.message
            : "Model failed to load. Previous model kept.",
        color: "red",
      });
    } finally {
      setSwitchingModel(false);
    }
  };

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

  // Never flash the dashboard shell to unauthenticated visitors; redirect straight to /welcome or /login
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
        <AcadionLogoLoader
          size="lg"
          label={
            loading
              ? locale === "ar"
                ? "جارٍ تحميل مساحة العمل..."
                : "Loading ACADION..."
              : locale === "ar"
                ? "جارٍ التحويل..."
                : "Redirecting..."
          }
        />
      </Box>
    );
  }

  return (
    <>
      <Spotlight
        actions={spotlightActions}
        query={spotlightQuery}
        onQueryChange={setSpotlightQuery}
        nothingFound={locale === "ar" ? "لا توجد نتائج مطابقة" : "No matching pages or students"}
        highlightQuery
        shortcut={["mod + K"]}
        searchProps={{
          leftSection: <IconSearch size={16} stroke={1.7} />,
          placeholder:
            locale === "ar"
              ? "ابحث عن صفحة أو رقم طالب..."
              : "Search pages or student ID (e.g. STU-001)...",
        }}
      />

      <MantineAppShell
        header={{ height: 70 }}
        navbar={{
          width: sidebarCollapsed ? 68 : 248,
          breakpoint: "md",
          collapsed: { mobile: !mobileOpened },
        }}
        padding={0}
        styles={{
          navbar: {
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

              <Group gap={8} wrap="nowrap">
                <AcadionBrandMark size={24} variant="auto" />
                <Breadcrumbs
                  separator="/"
                  styles={{
                    separator: { color: "var(--acadion-text-secondary)", fontSize: 12 },
                  }}
                >
                  <Text
                    component={Link}
                    href="/overview"
                    fz={13}
                    fw={700}
                    c="var(--acadion-text-secondary)"
                    style={{ textDecoration: "none", letterSpacing: "0.02em" }}
                  >
                    ACADION
                  </Text>
                  <Text fz={13.5} fw={700} c="var(--acadion-text)">
                    {breadcrumbTitle}
                  </Text>
                </Breadcrumbs>
              </Group>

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
              {user?.role === "admin" && (
                <Select
                  aria-label="Active prediction model"
                  size="xs"
                  w={206}
                  visibleFrom="sm"
                  disabled={switchingModel}
                  allowDeselect={false}
                  data={MODEL_SELECT_DATA}
                  value={activeModel}
                  onChange={(val) => {
                    if (val) void handleSwitchActiveModel(val as ServableModelKey);
                  }}
                />
              )}

              <Menu position="bottom-end" width={300}>
                <Menu.Target>
                  <Tooltip label={locale === "ar" ? "الإشعارات" : "Notifications"}>
                    <ActionIcon
                      variant="default"
                      size={32}
                      aria-label="Notifications"
                      style={{ position: "relative" }}
                    >
                      <IconBell size={15} stroke={1.8} />
                      {unreadNotifCount > 0 && (
                        <Box
                          w={7}
                          h={7}
                          style={{
                            position: "absolute",
                            top: 5,
                            right: 5,
                            borderRadius: "50%",
                            backgroundColor: "var(--acadion-risk-high)",
                          }}
                        />
                      )}
                    </ActionIcon>
                  </Tooltip>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>
                    {locale === "ar" ? "الإشعارات" : "Notifications"} ({unreadNotifCount})
                  </Menu.Label>
                  {(notificationsQuery.data ?? []).length === 0 ? (
                    <Menu.Item disabled>
                      {locale === "ar" ? "لا توجد إشعارات جديدة" : "No notifications yet"}
                    </Menu.Item>
                  ) : (
                    (notificationsQuery.data ?? []).slice(0, 6).map((n) => (
                      <Menu.Item
                        key={n.id}
                        onClick={() => {
                          apiRequest(`/api/v1/portal/notifications/${n.id}/read`, {
                            method: "PATCH",
                          }).catch(() => {});
                          if (n.link) router.push(n.link);
                        }}
                      >
                        <Text fz={12} fw={n.is_read ? 500 : 700} lineClamp={1}>
                          {n.title}
                        </Text>
                        <Text fz={11} c="var(--acadion-text-secondary)" lineClamp={2}>
                          {n.body}
                        </Text>
                      </Menu.Item>
                    ))
                  )}
                </Menu.Dropdown>
              </Menu>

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
              href="/overview"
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
                const visibleItems = group.items.filter((item) => {
                  if (item.adminOnly && user?.role !== "admin") return false;
                  if (item.staffOnly && user?.role === "viewer") return false;
                  if (item.studentOnly && user?.role !== "viewer") return false;
                  return true;
                });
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
                        const labelText =
                          locale === "ar"
                            ? (item.customLabelAr ?? t(item.labelKey))
                            : (item.customLabel ?? t(item.labelKey));
                        const active =
                          item.href === "/overview"
                            ? pathname === "/overview"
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
                            truncate
                          >
                            {getRoleLabel(user.role, locale)}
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
