"use client";

import * as React from "react";
import { Paper, Stack, Title } from "@mantine/core";
import { IconShield } from "@tabler/icons-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth, useI18n } from "@/components/providers";
import { PageHeader } from "@/components/acadion/page-header";
import { AdminOperationsPanel } from "@/components/features/admin-operations-panel";

export default function AdminOperationsPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const isAdmin = user?.role === "admin";

  return (
    <AppShell>
      <PageHeader
        title={isAr ? "عبء المرشدين والعدالة والتصدير" : "Workload, Fairness & Exports"}
        description={
          isAr
            ? "متابعة عبء الأساتذة، تقرير العدالة وانحراف النموذج، عتبات الخطورة، والتصدير والنسخ الاحتياطي."
            : "Monitor professor workload, subgroup fairness & model drift, risk thresholds, and Excel/JSON backups."
        }
      />

      {!isAdmin ? (
        <Paper p={40} ta="center" withBorder radius="md">
          <Stack align="center" gap="xs" maw={420} mx="auto">
            <IconShield size={28} stroke={1.6} />
            <Title order={3}>{isAr ? "صلاحية المدير مطلوبة" : "Administrator access required"}</Title>
          </Stack>
        </Paper>
      ) : (
        <AdminOperationsPanel />
      )}
    </AppShell>
  );
}
