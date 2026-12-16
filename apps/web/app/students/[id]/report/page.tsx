"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Box, Button, Stack } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { AppShell } from "@/components/layout/app-shell";
import { StudentReportView } from "@/components/features/student-report-view";

export default function StudentReportPage() {
  const params = useParams<{ id: string }>();
  const studentId = params?.id ?? "";

  return (
    <AppShell>
      <Stack gap="md">
        <Box className="acadion-no-print">
          <Button
            component={Link}
            href={`/students/${studentId}`}
            variant="subtle"
            size="compact-xs"
            px={0}
            leftSection={<IconArrowLeft size={14} />}
          >
            Back to student detail
          </Button>
        </Box>
        <StudentReportView studentId={studentId} />
      </Stack>
    </AppShell>
  );
}
