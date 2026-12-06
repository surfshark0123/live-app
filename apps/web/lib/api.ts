export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export const DEMO_USERS = [
  { id: "user_ask_a", label: "演示：提問者 A" },
  { id: "user_ans_b", label: "演示：回答者 B" },
  { id: "user_cfm_c", label: "演示：確認者 C" },
] as const;

export type DemoUserId = (typeof DEMO_USERS)[number]["id"];

/** Legacy anonymous device id — used only to link on register. */
const USER_KEY = "live_user_id";
const LEGACY_USER_KEY = "onsite_demo_user";

export function getStoredUserId(): string {
  if (typeof window === "undefined") return "";
  const v =
    window.localStorage.getItem(USER_KEY) ||
    window.localStorage.getItem(LEGACY_USER_KEY);
  return v?.trim() || "";
}

export function setStoredUserId(id: string) {
  window.localStorage.setItem(USER_KEY, id);
  window.localStorage.setItem(LEGACY_USER_KEY, id);
}

export function clearStoredUserId() {
  window.localStorage.removeItem(USER_KEY);
  window.localStorage.removeItem(LEGACY_USER_KEY);
}

/** API error codes → Traditional Chinese (Designer P1). */
export const API_ERROR_ZH: Record<string, string> = {
  cannot_answer_own_question: "這是你的提問，不可自答。",
  cannot_confirm_own_answer:
    "不能確認自己的回答，換一則或請其他人幫忙確認。",
  cannot_confirm_as_asker: "這是你的提問，請讓其他人幫忙確認。",
  question_expired: "此提問已過期（免費可看／不可再答）。",
  insufficient_points: "點數不足，無法送出提問。可到帳本查看餘額。",
  question_not_open: "此提問目前無法回答。",
  already_confirmed: "你已確認過這則回答。",
  answer_not_confirmable: "這則回答目前不可確認。",
  geofence_rejected: "定位須在香港範圍內，請確認位置後再試。",
  unauthorized: "請先註冊或登入會員。",
  user_not_found: "找不到此使用者。",
  not_found: "找不到內容。",
  trust_restricted: "評分過低，暫時不能送出新的 Response。",
  cannot_report_own_answer: "不能把自己的回答標示為虛假。",
  ad_daily_cap: "今日廣告點數已達上限。",
  purchases_not_available: "真實購買尚未開放。",
  photo_too_large: "照片太大，請換一張較小的照片。",
  invalid_display_name: "名稱須為 1 至 24 個字。",
  invalid_email: "電郵格式不正確。",
  invalid_password: "密碼須為 8 至 128 個字元。",
  invalid_credentials: "電郵或密碼不正確。",
  email_taken: "此電郵已註冊，請改為登入。",
  oauth_not_configured: "此社群登入尚未設定。",
  member_required: "此功能僅開放給註冊會員。",
  email_unverified: "請先完成電郵驗證碼確認，才能使用會員功能。",
  invalid_code: "驗證碼不正確。",
  expired: "驗證碼已過期，請重發。",
  too_many_attempts: "嘗試驗證次數過多，請重發驗證碼。",
  cooldown: "請稍候再重發驗證碼。",
  rate_limited: "驗證碼發送次數過多，請稍後再試。",
  no_email: "此帳戶沒有電郵，無法驗證。",
};

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function friendlyApiError(err: unknown): string {
  if (err instanceof ApiError) {
    return API_ERROR_ZH[err.code] ?? err.message;
  }
  if (err instanceof Error) {
    const raw = err.message;
    if (API_ERROR_ZH[raw]) return API_ERROR_ZH[raw];
    for (const [code, zh] of Object.entries(API_ERROR_ZH)) {
      if (raw.includes(code)) return zh;
    }
    return raw;
  }
  return String(err);
}

export async function apiFetch<T>(
  path: string,
  opts: { method?: string; userId?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  // Dev/smoke header fallback only; production relies on httpOnly session cookie.
  const userId = opts.userId ?? getStoredUserId();
  if (userId) headers["X-User-Id"] = userId;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "include",
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
    user?: MeDto;
  };
  if (!res.ok) {
    const code = String(data?.error ?? `http_${res.status}`);
    const zh = API_ERROR_ZH[code];
    const fallback =
      (data && (data.message || data.error)) || `HTTP ${res.status}`;
    throw new ApiError(code, zh ?? String(fallback), res.status);
  }
  return data as T;
}

/** Urgency display names only — prices come from /v1/config/points. */
export const URGENCY_NAMES: Record<string, string> = {
  low: "低",
  normal: "普通",
  high: "高",
  critical: "緊急",
};

/** @deprecated Prefer URGENCY_NAMES + live config prices; kept for transitional reads. */
export const URGENCY_LABELS: Record<string, string> = {
  low: "低",
  normal: "普通",
  high: "高",
  critical: "緊急",
};

export const CROWD_LABELS: Record<string, string> = {
  low: "空曠",
  medium: "適中",
  high: "擁擠",
  very_high: "非常擁擠",
};

export const LEDGER_REASON_ZH: Record<string, string> = {
  ask_question: "發出 Request",
  answer_reward: "Response 通過確認",
  confirm_reward: "確認獎勵",
  question_expire_refund: "過期未獲回答・全額退回",
  welcome: "新身分歡迎點數",
  ad_reward: "觀看廣告（演示）",
  purchase: "購買點數",
  adjust: "調整",
};

export type IapPackDto = { hkd: number; points: number };

export type PointsConfigDto = {
  urgencyPrices: {
    low: number;
    normal: number;
    high: number;
    critical: number;
  };
  answerRewardRatio?: number;
  confirmReward?: number;
  confirmationThreshold?: number;
  welcomePoints?: number;
  adRewardPoints?: number;
  adRewardDailyCap?: number;
  trustAnswerMinScore?: number;
  iapPacks?: IapPackDto[];
  purchasesEnabled?: boolean;
  adRewardIsDemo?: boolean;
  note?: string;
};

export async function fetchPointsConfig(): Promise<PointsConfigDto | null> {
  try {
    return await apiFetch<PointsConfigDto>("/v1/config/points");
  } catch {
    return null;
  }
}

export type MeDto = {
  id: string;
  displayName: string;
  pointsBalance: number;
  trustScore?: number;
  canAnswer?: boolean;
  createdAt?: string;
  accountKind?: string;
  email?: string | null;
  avatarUrl?: string | null;
  emailVerified?: boolean;
  linkedProviders?: string[];
};

export type AuthProvidersDto = {
  password: boolean;
  google: boolean;
  apple: boolean;
  facebook: boolean;
};

export async function fetchAuthProviders(): Promise<AuthProvidersDto> {
  try {
    const data = await apiFetch<{ providers: AuthProvidersDto }>(
      "/v1/auth/providers",
    );
    return data.providers;
  } catch {
    return { password: true, google: false, apple: false, facebook: false };
  }
}

export async function fetchMe(): Promise<MeDto | null> {
  try {
    const data = await apiFetch<{ user?: MeDto } & MeDto>("/v1/auth/me");
    return data.user ?? data;
  } catch {
    try {
      return await apiFetch<MeDto>("/v1/users/me");
    } catch {
      return null;
    }
  }
}

export function loginPath(returnTo?: string): string {
  const r = returnTo && returnTo.startsWith("/") ? returnTo : "/";
  return `/login?returnTo=${encodeURIComponent(r)}`;
}

/** Format ms remaining as H:MM:SS or 「已過期」. */
export function formatCountdown(msRemaining: number | null | undefined): string {
  if (msRemaining == null || msRemaining <= 0) return "已過期";
  const totalSec = Math.floor(msRemaining / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function msUntil(expiresAt: string | null | undefined, now = Date.now()): number {
  if (!expiresAt) return 0;
  const t = Date.parse(expiresAt);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, t - now);
}
