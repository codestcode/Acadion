import * as React from "react";
import { Box, Group, Text, Title } from "@mantine/core";

interface PageHeaderProps {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <Group justify="space-between" align="flex-end" wrap="wrap" gap="md" mb="lg">
      <Box>
        <Title order={1} fz={24} lh="32px" fw={600} c="var(--acadion-text)">
          {title}
        </Title>
        <Text fz={14} lh="20px" c="var(--acadion-text-secondary)" mt={4}>
          {description}
        </Text>
      </Box>
      {action && <Group gap="sm">{action}</Group>}
    </Group>
  );
}
