import { z } from "zod";
import type { TokenResponse } from "@/types/api";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = null;
let inflightRefresh: Promise<string | null> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      credentials: "include",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(408, "REQUEST_TIMEOUT", "The API request timed out. Please retry.");
    }
    throw new ApiError(
      0,
      "BACKEND_UNREACHABLE",
      "Cannot reach the ACADION API server. Check your connection or backend status."
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshAccessToken(): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
      });
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = (await res.json()) as TokenResponse;
      accessToken = data.access_token;
      return data.access_token;
    } catch {
      accessToken = null;
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

interface RequestOptions<T> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
  timeoutMs?: number;
  schema?: z.ZodType<T>;
}

export async function apiRequest<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const {
    method = "GET",
    body,
    formData,
    auth = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    schema,
  } = options;

  const effectiveFormData = formData ?? (body instanceof FormData ? body : undefined);
  const effectiveJsonBody = body instanceof FormData ? undefined : body;

  const makeHeaders = (token: string | null): HeadersInit => {
    const h: Record<string, string> = {};
    if (!effectiveFormData && effectiveJsonBody !== undefined) {
      h["Content-Type"] = "application/json";
    }
    if (auth && token) {
      h["Authorization"] = `Bearer ${token}`;
    }
    return h;
  };

  const url = `${API_BASE_URL}${path}`;
  const buildInit = (token: string | null): RequestInit => ({
    method,
    headers: makeHeaders(token),
    body: effectiveFormData ?? (effectiveJsonBody !== undefined ? JSON.stringify(effectiveJsonBody) : undefined),
  });

  let res = await fetchWithTimeout(url, buildInit(accessToken), timeoutMs);

  // Automatic silent refresh once on 401 for authenticated endpoints
  if (res.status === 401 && auth && !path.startsWith("/api/v1/auth/")) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await fetchWithTimeout(url, buildInit(newToken), timeoutMs);
    } else if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = `Request failed (${res.status})`;
    let details: unknown = null;
    try {
      const errBody = (await res.json()) as {
        code?: string;
        message?: string;
        details?: unknown;
      };
      if (errBody.code) code = errBody.code;
      if (errBody.message) message = errBody.message;
      if (errBody.details !== undefined) details = errBody.details;
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(res.status, code, message, details);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const json: unknown = await res.json();
  if (schema) {
    return schema.parse(json);
  }
  return json as T;
}

export async function apiDownloadFile(path: string, filename: string): Promise<void> {
  const url = `${API_BASE_URL}${path}`;
  const buildHeaders = (token: string | null): Record<string, string> =>
    token ? { Authorization: `Bearer ${token}` } : {};

  let res = await fetchWithTimeout(url, { method: "GET", headers: buildHeaders(accessToken) });
  if (res.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await fetchWithTimeout(url, { method: "GET", headers: buildHeaders(newToken) });
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, "DOWNLOAD_FAILED", `Failed to download ${filename}.`);
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objUrl);
}

export async function apiDownloadCsv(path: string, filename: string): Promise<void> {
  return apiDownloadFile(path, filename);
}
