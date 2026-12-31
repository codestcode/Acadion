"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Card,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  IconArrowRight,
  IconHistory,
  IconScale,
  IconSchool,
  IconShield,
  IconUsers,
} from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n, useUiPrefs } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import type { User } from "@/types/api";

interface WorkflowOverview {
  summary: {
    total_students: number;
    unassigned_students: number;
    open_cases: number;
    overdue_followups: number;
    total_majors: number;
    total_professors: number;
  };
}

export default function AdminHubPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const { demoMode } = useUiPrefs();
  const isAr = locale === "ar";
  const isAdmin = user?.role === "admin";

  const usersQuery = useQuery<User[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<User[]>("/api/v1/users"),
    enabled: Boolean(isAdmin),
  });

  const overviewQuery = useQuery<WorkflowOverview>({
    queryKey: ["admin-workflow-overview", demoMode],
    queryFn: () =>
      apiRequest<WorkflowOverview>(`/api/v1/admin/workflow-overview?is_demo=${demoMode}`),
    enabled: Boolean(isAdmin),
  });

  const pendingCount = (usersQuery.data ?? []).filter((u) => u.status === "pending").length;
  const summary = overviewQuery.data?.summary;

  const sections = [
    {
      href: "/admin/majors",
      icon: IconSchool,
      title: isAr ? "التخصصات وتوزيع الطلاب" : "Majors & Assignments",
      description: isAr
        ? "إنشاء وأرشفة التخصصات، ربط الأساتذة بالتخصصات، وتوزيع الطلاب فردياً أو جماعياً أو عبر CSV مع سجل إعادة التوزيع."
        : "Create/archive majors, link professors to majors, and assign/reassign students individually, in bulk, or via CSV.",
      badge: `${summary?.total_majors ?? 0} ${isAr ? "تخصص" : "majors"} · ${summary?.unassigned_students ?? 0} ${isAr ? "غير معيّن" : "unassigned"}`,
      color: "teal",
    },
    {
      href: "/admin/users",
      icon: IconUsers,
      title: isAr ? "المستخدمون وطلبات الصلاحية" : "Users & Access",
      description: isAr
        ? "اعتماد أو رفض طلبات الانضمام المعلّقة، إنشاء حسابات جديدة، وتعديل أدوار المستخدمين وحالتهم."
        : "Approve or reject pending access requests, create accounts, and manage user roles and status.",
      badge:
        pendingCount > 0
          ? `${pendingCount} ${isAr ? "طلب معلّق" : "pending"}`
          : `${(usersQuery.data ?? []).length} ${isAr ? "مستخدم" : "users"}`,
      color: pendingCount > 0 ? "orange" : "blue",
    },
    {
      href: "/admin/operations",
      icon: IconScale,
      title: isAr ? "عبء المرشدين والعدالة والتصدير" : "Workload, Fairness & Exports",
      description: isAr
        ? "متابعة عبء الأساتذة، تقرير العدالة وانحراف النموذج، عتبات الخطورة، وتصدير Excel والنسخ الاحتياطي."
        : "Monitor professor workload, subgroup fairness & model drift, risk thresholds, and Excel/JSON backups.",
      badge: `${summary?.open_cases ?? 0} ${isAr ? "حالة مفتوحة" : "open cases"}`,
      color: "cyan",
    },
    {
      href: "/admin/audit",
      icon: IconHistory,
      title: isAr ? "سجل التدقيق" : "Audit Log",
      description: isAr
        ? "استعراض وتصفية سجل التدقيق غير القابل للتعديل لعمليات الدخول، التوزيع، الرسائل، ومسودات الذكاء الاصطناعي."
        : "Inspect and filter the immutable audit trail for logins, assignments, messages, reports, and AI drafts.",
      badge: isAr ? "سجل دائم" : "Immutable trail",
      color: "gray",
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "مركز الإدارة" : "Administration Hub"}
        description={
          isAr
            ? "تم تقسيم أدوات الإدارة إلى صفحات متخصصة لسهولة الوصول والتنظيم."
            : "Administration tools are organized into focused pages for faster, clearer workflows."
        }
      />

      {!isAdmin ? (
        <Paper p={40} ta="center" withBorder radius="md">
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} />
            <Title order={3}>{isAr ? "صلاحية المدير مطلوبة" : "Administrator access required"}</Title>
            <Text size="sm" c="dimmed">
              {isAr
                ? "لوحة الإدارة متاحة لحسابات مدير النظام فقط."
                : "Administration tools are restricted to users with the Admin role."}
            </Text>
          </Stack>
        </Paper>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {sections.map((sec) => {
            const Icon = sec.icon;
            return (
              <Card key={sec.href} padding="lg" radius="lg" withBorder>
                <Stack justify="space-between" h="100%" gap="md">
                  <Stack gap="xs">
                    <Group justify="space-between" wrap="nowrap">
                      <Group gap="xs">
                        <Icon size={20} stroke={1.8} />
                        <Title order={4}>{sec.title}</Title>
                      </Group>
                      <Badge size="sm" variant="light" color={sec.color}>
                        {sec.badge}
                      </Badge>
                    </Group>
                    <Text size="sm" c="dimmed">
                      {sec.description}
                    </Text>
                  </Stack>
                  <Group justify="flex-end">
                    <Button
                      component={Link}
                      href={sec.href}
                      variant="light"
                      size="xs"
                      rightSection={<IconArrowRight size={14} />}
                    >
                      {isAr ? "فتح الصفحة" : "Open"}
                    </Button>
                  </Group>
                </Stack>
              </Card>
            );
          })}
        </SimpleGrid>
      )}
    </AppShell>
  );
}
