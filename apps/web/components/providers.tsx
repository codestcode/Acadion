"use client";

import * as React from "react";
import { DirectionProvider, MantineProvider, useDirection } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { acadionCssVariablesResolver, acadionTheme } from "@/theme/acadion-theme";
import {
  apiRequest,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from "@/lib/api";
import { setRiskThresholds } from "@/lib/risk";
import { TRANSLATIONS, type Locale, type TranslationKey } from "@/lib/i18n";
import type { ConfigResponse, ServableModelKey, TokenResponse, User } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

interface UiPrefsContextValue {
  activeModel: ServableModelKey;
  setActiveModel: (m: ServableModelKey) => void;
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  presentationMode: boolean;
  setPresentationMode: (v: boolean) => void;
  maskIds: boolean;
  setMaskIds: (v: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  locale: Locale;
  setLocale: (loc: Locale) => void;
}

const UiPrefsContext = React.createContext<UiPrefsContextValue | null>(null);

const PREFS_KEY = "acadion_ui_prefs_v2";

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside Providers");
  return ctx;
}

export function useUiPrefs(): UiPrefsContextValue {
  const ctx = React.useContext(UiPrefsContext);
  if (!ctx) throw new Error("useUiPrefs must be used inside Providers");
  return ctx;
}

export function useI18n() {
  const { locale, setLocale } = useUiPrefs();
  const isRtl = locale === "ar";
  const t = React.useCallback(
    (key: TranslationKey): string => TRANSLATIONS[locale][key],
    [locale]
  );
  return { locale, setLocale, isRtl, t };
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setAccessToken(null);
    });

    let active = true;
    (async () => {
      apiRequest<ConfigResponse>("/api/v1/config", { auth: false })
        .then((cfg) => setRiskThresholds(cfg.risk_thresholds))
        .catch(() => {
          // Offline fallback thresholds remain active
        });

      const token = await refreshAccessToken();
      if (token && active) {
        try {
          const me = await apiRequest<User>("/api/v1/auth/me");
          if (active) setUser(me);
        } catch {
          setAccessToken(null);
          if (active) setUser(null);
        }
      }
      if (active) setLoading(false);
    })();

    return () => {
      active = false;
      setOnUnauthorized(null);
    };
  }, []);

  const login = React.useCallback(async (email: string, password: string): Promise<User> => {
    const res = await apiRequest<TokenResponse>("/api/v1/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    });
    setAccessToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = React.useCallback(async (): Promise<void> => {
    try {
      await apiRequest("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // Clear local state even if backend is offline
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

function UiPrefsProvider({ children }: { children: React.ReactNode }) {
  const { setDirection } = useDirection();
  const [activeModel, setActiveModel] = React.useState<ServableModelKey>("lightgbm");
  const [demoMode, setDemoMode] = React.useState(true);
  const [presentationMode, setPresentationMode] = React.useState(false);
  const [maskIds, setMaskIds] = React.useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [locale, setLocale] = React.useState<Locale>("en");
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          activeModel: ServableModelKey;
          demoMode: boolean;
          presentationMode: boolean;
          maskIds: boolean;
          sidebarCollapsed: boolean;
          locale: Locale;
        }>;
        if (parsed.activeModel) setActiveModel(parsed.activeModel);
        if (typeof parsed.demoMode === "boolean") setDemoMode(parsed.demoMode);
        if (typeof parsed.presentationMode === "boolean")
          setPresentationMode(parsed.presentationMode);
        if (typeof parsed.maskIds === "boolean") setMaskIds(parsed.maskIds);
        if (typeof parsed.sidebarCollapsed === "boolean")
          setSidebarCollapsed(parsed.sidebarCollapsed);
        if (parsed.locale === "ar" || parsed.locale === "en") setLocale(parsed.locale);
      }
    } catch {
      // Ignore localStorage errors
    }
    setHydrated(true);

    // Sync active model from backend DB so every role inherits the Admin's chosen model
    apiRequest<ConfigResponse>("/api/v1/config", { auth: false })
      .then((cfg) => {
        if (cfg.default_model) {
          setActiveModel(cfg.default_model as ServableModelKey);
        }
      })
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    const dir = locale === "ar" ? "rtl" : "ltr";
    setDirection(dir);
    if (typeof document !== "undefined") {
      document.documentElement.dir = dir;
      document.documentElement.lang = locale;
      document.title =
        locale === "ar"
          ? "ACADION — منصة الإنذار المبكر للإرشاد الأكاديمي"
          : "ACADION — Early-Warning Student Retention Platform";
    }
  }, [locale, setDirection]);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ activeModel, demoMode, presentationMode, maskIds, sidebarCollapsed, locale })
      );
    } catch {
      // Ignore localStorage errors
    }
  }, [activeModel, demoMode, presentationMode, maskIds, sidebarCollapsed, locale, hydrated]);

  return (
    <UiPrefsContext.Provider
      value={{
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
        locale,
        setLocale,
      }}
    >
      {children}
    </UiPrefsContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <DirectionProvider initialDirection="ltr">
      <MantineProvider
        theme={acadionTheme}
        cssVariablesResolver={acadionCssVariablesResolver}
        defaultColorScheme="dark"
      >
        <Notifications position="bottom-right" />
        <QueryClientProvider client={queryClient}>
          <UiPrefsProvider>
            <AuthProvider>{children}</AuthProvider>
          </UiPrefsProvider>
        </QueryClientProvider>
      </MantineProvider>
    </DirectionProvider>
  );
}
