/**
 * Drizzle schema for Live（現場資訊市集） (S0 field hooks).
 * Local: SQLite. Deploy: Postgres (swap dialect / column types as needed).
 */
import { sqliteTable, text, integer, real, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  pointsBalance: integer("points_balance").notNull().default(0),
  /** 真實性評分；虛假回答會扣分。預設 100。 */
  trustScore: integer("trust_score").notNull().default(100),
  /** anonymous = 舊裝置身分；member = 已註冊會員 */
  accountKind: text("account_kind").notNull().default("anonymous"),
  email: text("email"),
  passwordHash: text("password_hash"),
  avatarUrl: text("avatar_url"),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

/** OAuth / password identities linked to a user. */
export const authIdentities = sqliteTable(
  "auth_identities",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    provider: text("provider").notNull(), // password | google | apple | facebook
    providerUserId: text("provider_user_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => ({
    providerUid: uniqueIndex("auth_identities_provider_uid").on(
      t.provider,
      t.providerUserId,
    ),
  }),
);

/** Server-side sessions (httpOnly cookie stores raw token; DB stores hash). */
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  userAgent: text("user_agent"),
});

export const questions = sqliteTable("questions", {
  id: text("id").primaryKey(),
  askerId: text("asker_id")
    .notNull()
    .references(() => users.id),
  venue: text("venue").notNull(), // free-text HK location; legacy: hk_disneyland
  topic: text("topic").notNull(), // request text; legacy: crowd_level
  urgency: text("urgency").notNull(), // low|normal|high|critical
  pointsPrice: integer("points_price").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at"),
});

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  questionId: text("question_id")
    .notNull()
    .references(() => questions.id),
  responderId: text("responder_id")
    .notNull()
    .references(() => users.id),
  crowdLevel: text("crowd_level").notNull(),
  note: text("note"),
  status: text("status").notNull().default("pending_verification"),
  /** 路人臉模糊是否已套用 */
  faceBlurApplied: integer("face_blur_applied", { mode: "boolean" })
    .notNull()
    .default(false),
  /** v1: mobile_camera only */
  captureClient: text("capture_client").notNull().default("mobile_camera"),
  createdAt: text("created_at").notNull(),
  confirmedAt: text("confirmed_at"),
});

/** Answer 1:1 — photo + lat/lng + captured_at */
export const verificationPayloads = sqliteTable("verification_payloads", {
  answerId: text("answer_id")
    .primaryKey()
    .references(() => answers.id),
  photoUrl: text("photo_url").notNull(),
  photoOriginalUrl: text("photo_original_url"),
  photoContentType: text("photo_content_type").notNull(),
  latitude: real("latitude").notNull(),
  longitude: real("longitude").notNull(),
  locationAccuracyM: real("location_accuracy_m"),
  capturedAt: text("captured_at").notNull(),
  capturedAtSource: text("captured_at_source").notNull(),
  captureDevice: text("capture_device").notNull().default("mobile"),
  clientReportedAt: text("client_reported_at").notNull(),
  serverReceivedAt: text("server_received_at").notNull(),
});

export const confirmations = sqliteTable("confirmations", {
  id: text("id").primaryKey(),
  answerId: text("answer_id")
    .notNull()
    .references(() => answers.id),
  confirmerId: text("confirmer_id")
    .notNull()
    .references(() => users.id),
  verdict: text("verdict").notNull().default("agree"),
  createdAt: text("created_at").notNull(),
});

export const pointsLedger = sqliteTable("points_ledger", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  refType: text("ref_type"),
  refId: text("ref_id"),
  /** Prevents duplicate awards */
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: text("created_at").notNull(),
});

/** 虛假回答舉報。達門檻後扣回答者評分並影響日後作答。 */
export const answerReports = sqliteTable("answer_reports", {
  id: text("id").primaryKey(),
  answerId: text("answer_id")
    .notNull()
    .references(() => answers.id),
  reporterId: text("reporter_id")
    .notNull()
    .references(() => users.id),
  verdict: text("verdict").notNull().default("false"),
  createdAt: text("created_at").notNull(),
});

/** Email OTP challenges (hashed codes only). */
export const emailOtps = sqliteTable("email_otps", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  consumedAt: text("consumed_at"),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastSentAt: text("last_sent_at").notNull(),
});

