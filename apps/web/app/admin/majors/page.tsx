"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Paper, Stack, Text, Title } from "@mantine/core";
import { IconShield } from "@tabler/icons-react";
import { apiRequest } from "@/lib/api";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { AdminMajorsPanel } from "@/components/features/admin-majors-panel";
import type { User } from "@/types/api";

export default function AdminMajorsPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const isAdmin = user?.role === "admin";

  const usersQuery = useQuery<User[]>({
    queryKey: ["admin-users"],
    queryFn: () => apiRequest<User[]>("/api/v1/users"),
    enabled: Boolean(isAdmin),
  });

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "التخصصات وتوزيع الطلاب" : "Majors & Student Assignments"}
        description={
          isAr
            ? "إدارة التخصصات، ربط الأساتذة بالتخصصات، توزيع الطلاب فردياً أو جماعياً أو عبر CSV، وسجل إعادة التوزيع."
            : "Manage majors, link professors to majors, assign or reassign students individually, in bulk, or via CSV."
        }
      />

      {!isAdmin ? (
        <Paper p={40} ta="center" withBorder radius="md">
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} />
            <Title order={3}>{isAr ? "صلاحية المدير مطلوبة" : "Administrator access required"}</Title>
            <Text size="sm" c="dimmed">
              {isAr ? "هذه الصفحة متاحة لمدير النظام فقط." : "This page is restricted to administrators."}
            </Text>
          </Stack>
        </Paper>
      ) : (
        <AdminMajorsPanel users={usersQuery.data ?? []} />
      )}
    </AppShell>
  );
}
