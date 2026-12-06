import { Hono } from "hono";
import { cors } from "hono/cors";
import { getPointsConfig, getRewardConfig, getQuestionTtlMs } from "@onsite/config";
import { usersRoutes } from "./routes/users.js";
import { questionsRoutes } from "./routes/questions.js";
import { answersRoutes } from "./routes/answers.js";
import { ledgerRoutes } from "./routes/ledger.js";
import { authRoutes } from "./routes/auth.js";

const app = new Hono();

function allowedOrigin(origin: string | undefined): string {
  const fallback = process.env.PUBLIC_WEB_ORIGIN || "http://localhost:3000";
  if (!origin) return fallback;
  const extra = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin) || origin === fallback) return origin;
  const suffixes = [
    ".trycloudflare.com",
    ".github.io",
    ".fly.dev",
    ".fly.io",
    ".vercel.app",
    ".onrender.com",
    ".workers.dev",
    ".pages.dev",
  ];
  if (
    origin === "http://localhost:3000" ||
    origin === "http://127.0.0.1:3000" ||
    suffixes.some((s) => origin.endsWith(s))
  ) {
    return origin;
  }
  return fallback;
}

app.use(
  "*",
  cors({
    origin: (origin) => allowedOrigin(origin),
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-User-Id"],
    credentials: true,
  }),
);

app.get("/health", (c) =>
  c.json({
    ok: true,
    service: "live-api",
    product: "Live",
    stage: "S10",
    version: process.env.LIVE_VERSION || "dev",
    ts: new Date().toISOString(),
  }),
);

app.get("/v1/config/points", (c) => {
  const config = getPointsConfig();
  const rewards = getRewardConfig();
  return c.json({
    ...config,
    welcomePoints: rewards.welcomePoints,
    adRewardPoints: rewards.adRewardPoints,
    adRewardDailyCap: rewards.adRewardDailyCap,
    trustDefault: rewards.trustDefault,
    trustFalsePenalty: rewards.trustFalsePenalty,
    trustAnswerMinScore: rewards.trustAnswerMinScore,
    iapPacks: rewards.iapPacks,
    questionTtlMs: getQuestionTtlMs(),
    purchasesEnabled: false,
    adRewardIsDemo: true,
    note: "起步數字由 Boss 於 2026-12-02 暫定，可依數據調整。公開行銷頁不把本表當正式售價。內購本輪尚未接金流。",
  });
});

app.route("/v1", authRoutes);
app.route("/v1", usersRoutes);
app.route("/v1", questionsRoutes);
app.route("/v1", answersRoutes);
app.route("/v1", ledgerRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));

export { app };
