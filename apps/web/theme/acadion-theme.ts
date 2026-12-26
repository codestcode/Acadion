import {
  Badge,
  Button,
  Card,
  createTheme,
  CSSVariablesResolver,
  Drawer,
  Menu,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  TextInput,
  Tooltip,
  type MantineColorsTuple,
} from "@mantine/core";

export type AcadionPaletteKey = "navy-cobalt" | "graphite-teal";

/**
 * Swap between Palette A ("navy-cobalt", default) and Palette B ("graphite-teal")
 * in this single line. No component hard-codes colors.
 */
export const ACTIVE_PALETTE: AcadionPaletteKey = "navy-cobalt";

const COBALT_SCALE: MantineColorsTuple = [
  "#dff1f1",
  "#c6e6e7",
  "#96d0d3",
  "#55b4bc",
  "#2797a2",
  "#12707a",
  "#0f5e67",
  "#0d4f57",
  "#0a3338",
  "#072326",
];

const TEAL_SCALE: MantineColorsTuple = [
  "#e6f7fa",
  "#c6ebf2",
  "#8ed8e6",
  "#53c3d8",
  "#24b0ca",
  "#0891b2",
  "#077b98",
  "#07657d",
  "#065063",
  "#053c4b",
];

export interface PaletteTokens {
  primaryColor: "cobalt" | "brandTeal";
  light: {
    sidebarBg: string;
    sidebarText: string;
    sidebarTextMuted: string;
    sidebarActiveBg: string;
    sidebarActiveBar: string;
    sidebarBorder: string;
    canvas: string;
    surface: string;
    surfaceSubtle: string;
    border: string;
    text: string;
    textSecondary: string;
    primary: string;
    primaryHover: string;
    primaryTint: string;
    chartSecondary: string;
    riskLow: string;
    riskLowText: string;
    riskLowBg: string;
    riskLowBorder: string;
    riskMedium: string;
    riskMediumText: string;
    riskMediumBg: string;
    riskMediumBorder: string;
    riskHigh: string;
    riskHighText: string;
    riskHighBg: string;
    riskHighBorder: string;
  };
  dark: {
    sidebarBg: string;
    sidebarText: string;
    sidebarTextMuted: string;
    sidebarActiveBg: string;
    sidebarActiveBar: string;
    sidebarBorder: string;
    canvas: string;
    surface: string;
    surfaceSubtle: string;
    border: string;
    text: string;
    textSecondary: string;
    primary: string;
    primaryHover: string;
    primaryTint: string;
    chartSecondary: string;
    riskLow: string;
    riskLowText: string;
    riskLowBg: string;
    riskLowBorder: string;
    riskMedium: string;
    riskMediumText: string;
    riskMediumBg: string;
    riskMediumBorder: string;
    riskHigh: string;
    riskHighText: string;
    riskHighBg: string;
    riskHighBorder: string;
  };
}

export const PALETTES: Record<AcadionPaletteKey, PaletteTokens> = {
  "navy-cobalt": {
    primaryColor: "cobalt",
    light: {
      sidebarBg: "#0A3338",
      sidebarText: "#C5E0E1",
      sidebarTextMuted: "#86A8AA",
      sidebarActiveBg: "rgba(255, 255, 255, 0.10)",
      sidebarActiveBar: "#55B4BC",
      sidebarBorder: "rgba(255, 255, 255, 0.10)",
      canvas: "#F3F4F3",
      surface: "#FDFDFC",
      surfaceSubtle: "#ECEEED",
      border: "#E0E4E3",
      text: "#111A1B",
      textSecondary: "#5D6869",
      primary: "#12707A",
      primaryHover: "#0D4F57",
      primaryTint: "#DFF1F1",
      chartSecondary: "#2A78D6",
      riskLow: "#1D7745",
      riskLowText: "#1D7745",
      riskLowBg: "#E3F3E8",
      riskLowBorder: "#B9E3C6",
      riskMedium: "#A5620A",
      riskMediumText: "#A5620A",
      riskMediumBg: "#FDF2E0",
      riskMediumBorder: "#F3D39E",
      riskHigh: "#BF3838",
      riskHighText: "#BF3838",
      riskHighBg: "#FDECEB",
      riskHighBorder: "#F6BEBA",
    },
    dark: {
      sidebarBg: "#0D1112",
      sidebarText: "#C5D2D3",
      sidebarTextMuted: "#7E8E90",
      sidebarActiveBg: "rgba(85, 180, 188, 0.14)",
      sidebarActiveBar: "#55B4BC",
      sidebarBorder: "#263032",
      canvas: "#0D1112",
      surface: "#161C1E",
      surfaceSubtle: "#1F2628",
      border: "#263032",
      text: "#E8EEEE",
      textSecondary: "#A0ABAC",
      primary: "#198591",
      primaryHover: "#12707A",
      primaryTint: "rgba(85, 180, 188, 0.15)",
      chartSecondary: "#55B4BC",
      riskLow: "#63C78D",
      riskLowText: "#63C78D",
      riskLowBg: "rgba(99, 199, 141, 0.13)",
      riskLowBorder: "rgba(99, 199, 141, 0.30)",
      riskMedium: "#E6A54A",
      riskMediumText: "#E6A54A",
      riskMediumBg: "rgba(230, 165, 74, 0.13)",
      riskMediumBorder: "rgba(230, 165, 74, 0.30)",
      riskHigh: "#F08080",
      riskHighText: "#F08080",
      riskHighBg: "rgba(240, 128, 128, 0.13)",
      riskHighBorder: "rgba(240, 128, 128, 0.30)",
    },
  },
  "graphite-teal": {
    primaryColor: "brandTeal",
    light: {
      sidebarBg: "#121417",
      sidebarText: "#CBD2DC",
      sidebarTextMuted: "#848E9C",
      sidebarActiveBg: "rgba(255, 255, 255, 0.08)",
      sidebarActiveBar: "#0891B2",
      sidebarBorder: "rgba(255, 255, 255, 0.08)",
      canvas: "#F6F7F9",
      surface: "#FFFFFF",
      surfaceSubtle: "#EDF0F4",
      border: "#E2E6EC",
      text: "#0F172A",
      textSecondary: "#5B6475",
      primary: "#0891B2",
      primaryHover: "#0E7490",
      primaryTint: "#E6F7FA",
      chartSecondary: "#2D5BFF",
      riskLow: "#16A34A",
      riskLowText: "#15703A",
      riskLowBg: "#E8F7EE",
      riskLowBorder: "#BBF0CE",
      riskMedium: "#D97706",
      riskMediumText: "#9A4A04",
      riskMediumBg: "#FEF3C7",
      riskMediumBorder: "#FDE08B",
      riskHigh: "#DC2626",
      riskHighText: "#B91C1C",
      riskHighBg: "#FDECEC",
      riskHighBorder: "#FBC5C5",
    },
    dark: {
      sidebarBg: "#0C0E11",
      sidebarText: "#CBD2DC",
      sidebarTextMuted: "#848E9C",
      sidebarActiveBg: "rgba(255, 255, 255, 0.08)",
      sidebarActiveBar: "#22D3EE",
      sidebarBorder: "#232830",
      canvas: "#0F1115",
      surface: "#171A20",
      surfaceSubtle: "#1F232B",
      border: "#2A303A",
      text: "#F1F5F9",
      textSecondary: "#94A3B8",
      primary: "#22D3EE",
      primaryHover: "#38BDF8",
      primaryTint: "rgba(34, 211, 238, 0.14)",
      chartSecondary: "#5B84FF",
      riskLow: "#22C55E",
      riskLowText: "#4ADE80",
      riskLowBg: "#0E291C",
      riskLowBorder: "#1E5136",
      riskMedium: "#F59E0B",
      riskMediumText: "#FBBF24",
      riskMediumBg: "#2E2109",
      riskMediumBorder: "#594114",
      riskHigh: "#EF4444",
      riskHighText: "#F87171",
      riskHighBg: "#311217",
      riskHighBorder: "#63222B",
    },
  },
};

const currentPalette = PALETTES[ACTIVE_PALETTE];

export const acadionTheme = createTheme({
  fontFamily: "var(--font-inter), Inter, -apple-system, BlinkMacSystemFont, sans-serif",
  fontFamilyMonospace: "var(--font-mono), ui-monospace, SFMono-Regular, monospace",
  primaryColor: currentPalette.primaryColor,
  primaryShade: { light: 5, dark: 4 },
  defaultRadius: "6px",
  colors: {
    cobalt: COBALT_SCALE,
    brandTeal: TEAL_SCALE,
  },
  headings: {
    fontFamily: "var(--font-inter), Manrope, -apple-system, BlinkMacSystemFont, sans-serif",
    fontWeight: "800",
    sizes: {
      h1: { fontSize: "30px", lineHeight: "36px" },
      h2: { fontSize: "16.5px", lineHeight: "24px" },
      h3: { fontSize: "14.5px", lineHeight: "20px" },
    },
  },
  fontSizes: {
    xs: "12px",
    sm: "14px",
    md: "14px",
    lg: "16px",
    xl: "24px",
  },
  shadows: {
    xs: "none",
    sm: "0 4px 16px rgba(15, 23, 42, 0.08)",
    md: "0 8px 24px rgba(15, 23, 42, 0.12)",
  },
  components: {
    Card: Card.extend({
      defaultProps: {
        radius: "8px",
        withBorder: true,
        padding: "lg",
        shadow: "xs",
      },
      styles: {
        root: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
        },
      },
    }),
    Paper: Paper.extend({
      defaultProps: {
        radius: "8px",
        shadow: "xs",
      },
      styles: {
        root: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
        },
      },
    }),
    Button: Button.extend({
      defaultProps: {
        radius: "10px",
        size: "sm",
      },
      styles: {
        root: {
          fontWeight: 600,
        },
      },
    }),
    TextInput: TextInput.extend({
      defaultProps: { radius: "6px", size: "sm" },
      styles: {
        input: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
          color: "var(--acadion-text)",
        },
        label: {
          fontWeight: 500,
          fontSize: "12px",
          marginBottom: "4px",
          color: "var(--acadion-text)",
        },
        description: {
          fontSize: "12px",
          color: "var(--acadion-text-secondary)",
        },
      },
    }),
    NumberInput: NumberInput.extend({
      defaultProps: { radius: "6px", size: "sm" },
      styles: {
        input: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
          color: "var(--acadion-text)",
          fontVariantNumeric: "tabular-nums",
        },
        label: {
          fontWeight: 500,
          fontSize: "12px",
          marginBottom: "4px",
          color: "var(--acadion-text)",
        },
        description: {
          fontSize: "12px",
          color: "var(--acadion-text-secondary)",
        },
      },
    }),
    Select: Select.extend({
      defaultProps: {
        radius: "6px",
        size: "sm",
        comboboxProps: { shadow: "sm", withinPortal: true },
      },
      styles: {
        input: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
          color: "var(--acadion-text)",
        },
        label: {
          fontWeight: 500,
          fontSize: "12px",
          marginBottom: "4px",
          color: "var(--acadion-text)",
        },
        dropdown: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
        },
      },
    }),
    SegmentedControl: SegmentedControl.extend({
      defaultProps: { radius: "6px", size: "xs", fullWidth: true },
      styles: {
        root: {
          backgroundColor: "var(--acadion-surface-subtle)",
          border: "1px solid var(--acadion-border)",
          padding: "2px",
        },
        indicator: {
          backgroundColor: "var(--acadion-surface)",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.08)",
        },
        label: {
          fontWeight: 500,
        },
      },
    }),
    Badge: Badge.extend({
      defaultProps: { radius: "6px" },
    }),
    Menu: Menu.extend({
      defaultProps: { shadow: "sm", radius: "6px" },
      styles: {
        dropdown: {
          backgroundColor: "var(--acadion-surface)",
          borderColor: "var(--acadion-border)",
        },
      },
    }),
    Drawer: Drawer.extend({
      defaultProps: { shadow: "md" },
      styles: {
        content: { backgroundColor: "var(--acadion-surface)" },
        header: {
          backgroundColor: "var(--acadion-surface)",
          borderBottom: "1px solid var(--acadion-border)",
        },
      },
    }),
    Modal: Modal.extend({
      defaultProps: { radius: "8px", shadow: "md", centered: true },
      styles: {
        content: { backgroundColor: "var(--acadion-surface)", border: "1px solid var(--acadion-border)" },
        header: { backgroundColor: "var(--acadion-surface)" },
      },
    }),
    Tooltip: Tooltip.extend({
      defaultProps: { radius: "6px", withArrow: true, openDelay: 150 },
    }),
  },
});

export const acadionCssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    "--acadion-sidebar-width": "248px",
    "--acadion-sidebar-collapsed": "64px",
    "--acadion-header-height": "56px",
  },
  light: {
    "--mantine-color-body": currentPalette.light.canvas,
    "--mantine-color-text": currentPalette.light.text,
    "--mantine-color-dimmed": currentPalette.light.textSecondary,
    "--mantine-color-default-border": currentPalette.light.border,
    "--acadion-sidebar-bg": currentPalette.light.sidebarBg,
    "--acadion-sidebar-text": currentPalette.light.sidebarText,
    "--acadion-sidebar-text-muted": currentPalette.light.sidebarTextMuted,
    "--acadion-sidebar-active-bg": currentPalette.light.sidebarActiveBg,
    "--acadion-sidebar-active-bar": currentPalette.light.sidebarActiveBar,
    "--acadion-sidebar-border": currentPalette.light.sidebarBorder,
    "--acadion-canvas": currentPalette.light.canvas,
    "--acadion-surface": currentPalette.light.surface,
    "--acadion-surface-subtle": currentPalette.light.surfaceSubtle,
    "--acadion-border": currentPalette.light.border,
    "--acadion-text": currentPalette.light.text,
    "--acadion-text-secondary": currentPalette.light.textSecondary,
    "--acadion-primary": currentPalette.light.primary,
    "--acadion-primary-hover": currentPalette.light.primaryHover,
    "--acadion-primary-tint": currentPalette.light.primaryTint,
    "--acadion-chart-secondary": currentPalette.light.chartSecondary,
    "--acadion-risk-low": currentPalette.light.riskLow,
    "--acadion-risk-low-text": currentPalette.light.riskLowText,
    "--acadion-risk-low-bg": currentPalette.light.riskLowBg,
    "--acadion-risk-low-border": currentPalette.light.riskLowBorder,
    "--acadion-risk-medium": currentPalette.light.riskMedium,
    "--acadion-risk-medium-text": currentPalette.light.riskMediumText,
    "--acadion-risk-medium-bg": currentPalette.light.riskMediumBg,
    "--acadion-risk-medium-border": currentPalette.light.riskMediumBorder,
    "--acadion-risk-high": currentPalette.light.riskHigh,
    "--acadion-risk-high-text": currentPalette.light.riskHighText,
    "--acadion-risk-high-bg": currentPalette.light.riskHighBg,
    "--acadion-risk-high-border": currentPalette.light.riskHighBorder,
  },
  dark: {
    "--mantine-color-body": currentPalette.dark.canvas,
    "--mantine-color-text": currentPalette.dark.text,
    "--mantine-color-dimmed": currentPalette.dark.textSecondary,
    "--mantine-color-default-border": currentPalette.dark.border,
    "--acadion-sidebar-bg": currentPalette.dark.sidebarBg,
    "--acadion-sidebar-text": currentPalette.dark.sidebarText,
    "--acadion-sidebar-text-muted": currentPalette.dark.sidebarTextMuted,
    "--acadion-sidebar-active-bg": currentPalette.dark.sidebarActiveBg,
    "--acadion-sidebar-active-bar": currentPalette.dark.sidebarActiveBar,
    "--acadion-sidebar-border": currentPalette.dark.sidebarBorder,
    "--acadion-canvas": currentPalette.dark.canvas,
    "--acadion-surface": currentPalette.dark.surface,
    "--acadion-surface-subtle": currentPalette.dark.surfaceSubtle,
    "--acadion-border": currentPalette.dark.border,
    "--acadion-text": currentPalette.dark.text,
    "--acadion-text-secondary": currentPalette.dark.textSecondary,
    "--acadion-primary": currentPalette.dark.primary,
    "--acadion-primary-hover": currentPalette.dark.primaryHover,
    "--acadion-primary-tint": currentPalette.dark.primaryTint,
    "--acadion-chart-secondary": currentPalette.dark.chartSecondary,
    "--acadion-risk-low": currentPalette.dark.riskLow,
    "--acadion-risk-low-text": currentPalette.dark.riskLowText,
    "--acadion-risk-low-bg": currentPalette.dark.riskLowBg,
    "--acadion-risk-low-border": currentPalette.dark.riskLowBorder,
    "--acadion-risk-medium": currentPalette.dark.riskMedium,
    "--acadion-risk-medium-text": currentPalette.dark.riskMediumText,
    "--acadion-risk-medium-bg": currentPalette.dark.riskMediumBg,
    "--acadion-risk-medium-border": currentPalette.dark.riskMediumBorder,
    "--acadion-risk-high": currentPalette.dark.riskHigh,
    "--acadion-risk-high-text": currentPalette.dark.riskHighText,
    "--acadion-risk-high-bg": currentPalette.dark.riskHighBg,
    "--acadion-risk-high-border": currentPalette.dark.riskHighBorder,
  },
});
