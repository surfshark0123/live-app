import type { PointsConfig, Urgency } from "@onsite/shared";

const DEFAULTS = {
  urgencyPrices: {
    low: 10,
    normal: 20,
    high: 40,
    critical: 80,
  } as Record<Urgency, number>,
  answerRewardRatio: 0.6,
  confirmReward: 5,
  confirmationThreshold: 1,
} as const;

/** Boss 2026-12-02 暫定起步值，可依數據調整。 */
export const IAP_PACKS = [
  { hkd: 8, points: 40 },
  { hkd: 38, points: 200 },
  { hkd: 88, points: 480 },
] as const;

export const REWARD_DEFAULTS = {
  welcomePoints: 40,
  adRewardPoints: 5,
  adRewardDailyCap: 6,
  trustDefault: 100,
  trustFalsePenalty: 20,
  trustAnswerMinScore: 60,
} as const;

function envInt(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function envFloat(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Load points config (env overrides defaults). */
export function getPointsConfig(): PointsConfig {
  return {
    urgencyPrices: {
      low: envInt("POINTS_URGENCY_LOW", DEFAULTS.urgencyPrices.low),
      normal: envInt("POINTS_URGENCY_NORMAL", DEFAULTS.urgencyPrices.normal),
      high: envInt("POINTS_URGENCY_HIGH", DEFAULTS.urgencyPrices.high),
      critical: envInt(
        "POINTS_URGENCY_CRITICAL",
        DEFAULTS.urgencyPrices.critical,
      ),
    },
    answerRewardRatio: envFloat(
      "POINTS_ANSWER_REWARD_RATIO",
      DEFAULTS.answerRewardRatio,
    ),
    confirmReward: envInt("POINTS_CONFIRM_REWARD", DEFAULTS.confirmReward),
    confirmationThreshold: envInt(
      "POINTS_CONFIRMATION_THRESHOLD",
      DEFAULTS.confirmationThreshold,
    ),
  };
}

export function getRewardConfig() {
  return {
    welcomePoints: envInt("POINTS_WELCOME", REWARD_DEFAULTS.welcomePoints),
    adRewardPoints: envInt("POINTS_AD_REWARD", REWARD_DEFAULTS.adRewardPoints),
    adRewardDailyCap: envInt(
      "POINTS_AD_DAILY_CAP",
      REWARD_DEFAULTS.adRewardDailyCap,
    ),
    trustDefault: envInt("TRUST_SCORE_DEFAULT", REWARD_DEFAULTS.trustDefault),
    trustFalsePenalty: envInt(
      "TRUST_FALSE_PENALTY",
      REWARD_DEFAULTS.trustFalsePenalty,
    ),
    trustAnswerMinScore: envInt(
      "TRUST_ANSWER_MIN_SCORE",
      REWARD_DEFAULTS.trustAnswerMinScore,
    ),
    iapPacks: IAP_PACKS,
  };
}

export function priceForUrgency(urgency: Urgency, config?: PointsConfig): number {
  const c = config ?? getPointsConfig();
  return c.urgencyPrices[urgency];
}

export function answerRewardForPrice(
  pointsPrice: number,
  config?: PointsConfig,
): number {
  const c = config ?? getPointsConfig();
  return Math.floor(pointsPrice * c.answerRewardRatio);
}

export function canAnswerWithTrust(
  trustScore: number,
  min = getRewardConfig().trustAnswerMinScore,
): boolean {
  return trustScore >= min;
}

export { DEFAULTS as POINTS_DEFAULTS };

const DEFAULT_QUESTION_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Question public-sea TTL. Prefer QUESTION_TTL_MS; else QUESTION_TTL_HOURS (default 1).
 */
export function getQuestionTtlMs(): number {
  const msRaw = process.env.QUESTION_TTL_MS;
  if (msRaw !== undefined && msRaw !== "") {
    const n = Number(msRaw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const hours = envFloat("QUESTION_TTL_HOURS", 1);
  if (Number.isFinite(hours) && hours > 0) {
    return Math.floor(hours * 60 * 60 * 1000);
  }
  return DEFAULT_QUESTION_TTL_MS;
}

export { DEFAULT_QUESTION_TTL_MS };
