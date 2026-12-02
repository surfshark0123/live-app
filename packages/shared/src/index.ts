/** Shared domain types for Live（現場資訊市集；舊稱 Nowi）。 */

export type Urgency = "low" | "normal" | "high" | "critical";

/** Free-text location in Hong Kong (legacy demo value: hk_disneyland). */
export type Venue = string;

/** Request body / question text (legacy demo value: crowd_level). */
export type Topic = string;

export type CrowdLevel = "low" | "medium" | "high" | "very_high";

export type QuestionStatus = "open" | "answered" | "closed" | "expired";

export type AnswerStatus =
  | "pending_verification"
  | "pending_confirmation"
  | "confirmed"
  | "rejected";

/** v1 direction: mobile camera only (anti-cheat TBD). */
export type CaptureClient = "mobile_camera";

export type CaptureDevice = "mobile";

export type CapturedAtSource = "exif" | "client" | "server_receive";

export type ConfirmationVerdict = "agree";

export type LedgerReason =
  | "ask_question"
  | "answer_reward"
  | "confirm_reward"
  | "question_expire_refund"
  | "purchase"
  | "ad_reward"
  | "welcome"
  | "adjust";

export interface PointsConfig {
  urgencyPrices: Record<Urgency, number>;
  answerRewardRatio: number;
  confirmReward: number;
  confirmationThreshold: number;
}

export interface UserDto {
  id: string;
  displayName: string;
  pointsBalance: number;
  trustScore: number;
  canAnswer: boolean;
  createdAt: string;
}

export interface QuestionDto {
  id: string;
  askerId: string;
  venue: Venue;
  topic: Topic;
  urgency: Urgency;
  pointsPrice: number;
  status: QuestionStatus;
  createdAt: string;
  expiresAt: string | null;
  /** Milliseconds until expiresAt; 0 if expired/missing. Set by API on read. */
  msRemaining?: number;
}

export interface AnswerDto {
  id: string;
  questionId: string;
  responderId: string;
  crowdLevel: CrowdLevel;
  note: string | null;
  status: AnswerStatus;
  /** 路人臉模糊是否已套用 */
  faceBlurApplied: boolean;
  /** v1: mobile_camera only */
  captureClient: CaptureClient;
  createdAt: string;
  confirmedAt: string | null;
  /** Question asker (for confirm exclusion UI); set by API on read. */
  questionAskerId?: string;
}

/** Photo + lat/lng + captured_at verification payload (Answer 1:1). */
export interface VerificationPayloadDto {
  answerId: string;
  photoUrl: string;
  photoOriginalUrl: string | null;
  photoContentType: string;
  latitude: number;
  longitude: number;
  locationAccuracyM: number | null;
  capturedAt: string;
  capturedAtSource: CapturedAtSource;
  captureDevice: CaptureDevice;
  clientReportedAt: string;
  serverReceivedAt: string;
}

export interface ConfirmationDto {
  id: string;
  answerId: string;
  confirmerId: string;
  verdict: ConfirmationVerdict;
  createdAt: string;
}

export interface PointsLedgerDto {
  id: string;
  userId: string;
  delta: number;
  reason: LedgerReason;
  refType: string | null;
  refId: string | null;
  /** Prevents duplicate awards */
  idempotencyKey: string;
  createdAt: string;
}
