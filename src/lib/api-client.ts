/**
 * Typed, centralized HTTP client for the NGELP API.
 *
 * Responsibilities (SRS 6.8, 11.2):
 * - attaches the bearer access token from the session store,
 * - generates and propagates `X-Correlation-ID`,
 * - attaches an `Idempotency-Key` for retryable state-changing commands,
 * - normalizes the backend's RFC 9457 error body into a typed `ApiClientError`,
 * - surfaces expired sessions and denied permissions distinctly so the UI can react,
 * - never leaks confidential detail into error text shown to the user.
 */

import { config } from "@/config/runtime";

export interface ApiFieldError {
  field: string;
  message: string;
  code?: string;
}

export type ApiErrorCode =
  | "VALIDATION_FAILED"
  | "MALFORMED_REQUEST"
  | "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "UNAUTHENTICATED"
  | "INVALID_TOKEN"
  | "FORBIDDEN"
  | "CROSS_TENANT_ACCESS_DENIED"
  | "OBJECT_ACCESS_DENIED"
  | "SEPARATION_OF_DUTIES_VIOLATION"
  | "STEP_UP_AUTHENTICATION_REQUIRED"
  | "NOT_FOUND"
  | "GUARANTEE_NOT_FOUND"
  | "INVALID_STATE_TRANSITION"
  | "DUPLICATE_REFERENCE"
  | "ISSUER_AUTHORITY_REQUIRED"
  | "CONCURRENT_MODIFICATION"
  | "INTEGRATION_OUTCOME_UNKNOWN"
  | "INTEGRATION_UNAVAILABLE"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  type?: string;
  code?: string;
  title?: string;
  detail?: string;
  status?: number;
  path?: string;
  correlationId?: string;
  timestamp?: string;
  fieldErrors?: ApiFieldError[];
}

/** Normalized error raised for every non-2xx API response. */
export class ApiClientError extends Error {
  readonly code: ApiErrorCode | "NETWORK_ERROR" | "UNKNOWN";
  readonly status: number;
  readonly correlationId?: string;
  readonly fieldErrors: ApiFieldError[];
  readonly retryable: boolean;

  constructor(init: {
    code: ApiErrorCode | "NETWORK_ERROR" | "UNKNOWN";
    message: string;
    status: number;
    correlationId?: string;
    fieldErrors?: ApiFieldError[];
  }) {
    super(init.message);
    this.name = "ApiClientError";
    this.code = init.code;
    this.status = init.status;
    this.correlationId = init.correlationId;
    this.fieldErrors = init.fieldErrors ?? [];
    this.retryable =
      init.status === 0 ||
      init.status === 408 ||
      init.status === 429 ||
      init.status === 502 ||
      init.status === 503 ||
      init.status === 504;
  }

  /** True when the session has expired or was never valid. */
  get isUnauthenticated(): boolean {
    return this.status === 401;
  }

  /** True when the caller is authenticated but not permitted. */
  get isForbidden(): boolean {
    return this.status === 403;
  }

  /** Human-readable summary suitable for a toast. */
  get displayMessage(): string {
    if (this.fieldErrors.length > 0) {
      return this.fieldErrors.map((error) => `${error.field}: ${error.message}`).join("; ");
    }
    return this.message;
  }
}

export type TokenProvider = () => string | null;
export type UnauthorizedHandler = () => void;

export interface ApiClientOptions {
  baseUrl?: string;
  getToken?: TokenProvider;
  onUnauthorized?: UnauthorizedHandler;
  fetchImpl?: typeof fetch;
  /** Send every request without an Authorization header (public verification only). */
  anonymous?: boolean;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  /** Supply for retryable state-changing commands (SRS 11.6). */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Skip the Authorization header (public verification only). */
  anonymous?: boolean;
  headers?: Record<string, string>;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function newCorrelationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `corr-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildQuery(query: RequestOptions["query"]): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.append(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

/**
 * Thin, dependency-free API client. One instance per application; the token provider is supplied
 * by the session store so this module has no React dependency and stays testable.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly getToken: TokenProvider;
  private readonly onUnauthorized: UnauthorizedHandler;
  private readonly fetchImpl: typeof fetch;
  private readonly anonymousByDefault: boolean;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? config.apiBaseUrl).replace(/\/+$/, "");
    this.getToken = options.getToken ?? (() => null);
    this.onUnauthorized = options.onUnauthorized ?? (() => undefined);
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.anonymousByDefault = options.anonymous === true;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method ?? "GET";
    const correlationId = newCorrelationId();
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Correlation-ID": correlationId,
      ...options.headers,
    };
    if (options.body !== undefined) {
      headers["Content-Type"] = isFormData ? "multipart/form-data" : "application/json";
    }
    if (!options.anonymous && !this.anonymousByDefault) {
      const token = this.getToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    const url = `${this.baseUrl}${path}${buildQuery(options.query)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    if (options.signal) {
      options.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }

    let response: Response;
    const body: BodyInit | undefined =
      options.body === undefined || isFormData ? (options.body as BodyInit | undefined) : JSON.stringify(options.body);
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        credentials: "include",
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      clearTimeout(timeout);
      const aborted = error instanceof DOMException && error.name === "AbortError";
      throw new ApiClientError({
        code: "NETWORK_ERROR",
        status: 0,
        message: aborted
          ? "The request timed out. Please retry."
          : "The NGELP service could not be reached. Please retry.",
      });
    } finally {
      clearTimeout(timeout);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const correlationIdFromResponse = response.headers.get("X-Correlation-ID") ?? correlationId;
    const payload = await parseBody(response);

    if (!response.ok) {
      const error = toApiClientError(payload, response.status, correlationIdFromResponse);
      if (error.isUnauthenticated) {
        this.onUnauthorized();
      }
      throw error;
    }

    return payload as T;
  }

  get<T>(path: string, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: "GET" });
  }

  async getAvatar(userId: string): Promise<{ blob: Blob; mimeType: string } | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/v1/auth/avatar/${encodeURIComponent(userId)}`, {
        method: "GET",
        headers: {
          Accept: "image/*",
          ...(this.getToken() ? { Authorization: `Bearer ${this.getToken()}` } : {}),
        },
        credentials: "include",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) return null;
      const blob = await response.blob();
      return { blob, mimeType: blob.type || "image/png" };
    } finally {
      clearTimeout(timeout);
    }
  }

  post<T>(path: string, body?: unknown, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: "POST", body });
  }

  put<T>(path: string, body?: unknown, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: "PUT", body });
  }

  patch<T>(path: string, body?: unknown, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: "PATCH", body });
  }

  delete<T>(path: string, options: Omit<RequestOptions, "method" | "body"> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: "DELETE" });
  }
}

async function parseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("Content-Type") ?? "";
  const text = await response.text();
  if (!text) return undefined;
  if (contentType.includes("application/json") || contentType.includes("problem+json")) {
    try {
      return JSON.parse(text);
    } catch {
      return { detail: text.slice(0, 500) };
    }
  }
  return { detail: text.slice(0, 500) };
}

function toApiClientError(
  payload: unknown,
  status: number,
  correlationId: string,
): ApiClientError {
  const body = (payload ?? {}) as ApiErrorBody;
  return new ApiClientError({
    code: (body.code as ApiErrorCode) ?? codeFromStatus(status),
    message: body.detail ?? body.title ?? `Request failed with status ${status}`,
    status,
    correlationId: body.correlationId ?? correlationId,
    fieldErrors: body.fieldErrors ?? [],
  });
}

function codeFromStatus(status: number): ApiErrorCode | "UNKNOWN" {
  if (status === 401) return "UNAUTHENTICATED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "INVALID_STATE_TRANSITION";
  if (status === 429) return "RATE_LIMITED";
  if (status === 503) return "SERVICE_UNAVAILABLE";
  if (status >= 500) return "INTERNAL_ERROR";
  return "UNKNOWN";
}

/** Generates an idempotency key for a retryable command. */
export function newIdempotencyKey(prefix = "ngelp"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}