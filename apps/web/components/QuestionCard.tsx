import Link from "next/link";
import { formatCountdown, URGENCY_NAMES } from "../lib/api";
import {
  colors,
  countdownColor,
  displayTopic,
  displayVenue,
  placeholderPalette,
  tabularNums,
  venueLetter,
} from "../lib/ui";
import { PointsChip } from "./PointsChip";
import { StatusBadge } from "./StatusBadge";

export type QuestionCardData = {
  id: string;
  askerId: string;
  venue?: string;
  topic?: string;
  urgency: string;
  pointsPrice: number;
  status: string;
  expiresAt: string | null;
  remaining: number;
  effectivelyExpired: boolean;
  /** Inferred: expired with no answers → refunded */
  refunded?: boolean;
  /** Optional answer photo when available */
  coverPhotoUrl?: string | null;
};

export function QuestionCard({
  question,
  userId,
  showId,
}: {
  question: QuestionCardData;
  userId: string;
  showId?: boolean;
}) {
  const isOwn = question.askerId === userId;
  const canAnswer =
    question.status === "open" && !question.effectivelyExpired && !isOwn;

  const badgeStatus = question.refunded
    ? "refunded"
    : question.effectivelyExpired
      ? "expired"
      : question.status;

  const cdColor = countdownColor(
    question.remaining,
    question.effectivelyExpired,
  );

  const seed = `${question.venue ?? ""}|${question.topic ?? ""}|${question.id}`;
  const [c1, c2] = placeholderPalette(seed);
  const letter = venueLetter(question.venue, question.topic);
  const title = displayTopic(question.topic);
  const place = displayVenue(question.venue);

  return (
    <li style={{ listStyle: "none" }}>
      <Link
        href={`/questions/${question.id}`}
        style={{
          display: "block",
          textDecoration: "none",
          color: "inherit",
          borderRadius: 16,
          overflow: "hidden",
          background: colors.panel,
          border: `1px solid ${colors.borderSoft}`,
          boxShadow: colors.shadowSoft,
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "4 / 3",
            background: question.coverPhotoUrl
              ? colors.panelAlt
              : `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`,
            overflow: "hidden",
          }}
        >
          {question.coverPhotoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={question.coverPhotoUrl}
              alt=""
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
            />
          ) : (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "rgba(255,255,255,0.92)",
                fontSize: 56,
                fontWeight: 800,
                letterSpacing: "-0.04em",
                textShadow: "0 2px 12px rgba(0,0,0,0.18)",
              }}
            >
              {letter}
            </div>
          )}
          <div
            style={{
              position: "absolute",
              top: 10,
              left: 10,
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            <StatusBadge status={badgeStatus} />
          </div>
        </div>

        <div style={{ padding: "12px 14px 14px" }}>
          <div
            style={{
              fontSize: 15,
              fontWeight: 600,
              lineHeight: 1.35,
              color: colors.text,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {title}
          </div>
          {place && (
            <div
              style={{
                marginTop: 4,
                fontSize: 13,
                color: colors.textMuted,
                lineHeight: 1.4,
              }}
            >
              {place}
            </div>
          )}
          <div
            style={{
              marginTop: 8,
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            <span
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: colors.text,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {question.pointsPrice} 點
            </span>
            <span style={{ fontSize: 12, color: colors.textDim }}>懸賞</span>
            <span style={{ fontSize: 12, color: colors.textDim }}>·</span>
            <span style={{ fontSize: 12, color: colors.textMuted }}>
              {URGENCY_NAMES[question.urgency] ?? question.urgency}
            </span>
            {isOwn && (
              <span style={{ fontSize: 12, color: colors.textDim }}>（你的提問）</span>
            )}
          </div>
          <div
            style={{
              marginTop: 6,
              fontSize: 13,
              color: colors.textMuted,
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            <span>
              倒數{" "}
              <strong style={{ color: cdColor, ...tabularNums, fontWeight: 600 }}>
                {formatCountdown(question.remaining)}
              </strong>
            </span>
            {canAnswer && (
              <span style={{ color: colors.action, fontWeight: 600 }}>現場回答</span>
            )}
            {question.effectivelyExpired && (
              <span style={{ color: colors.amber }}>已過期（免費）</span>
            )}
          </div>
          {showId !== false && (
            <div style={{ fontSize: 11, color: colors.textDim, marginTop: 6 }}>
              {question.id}
            </div>
          )}
        </div>
      </Link>
      {question.status === "answered" && (
        <div style={{ padding: "0 4px", marginTop: 6 }}>
          <Link href="/confirm" style={{ color: colors.textMuted, fontSize: 13 }}>
            去確認佇列 →
          </Link>
        </div>
      )}
    </li>
  );
}

/** Compact points row when not using the chip. */
export function QuestionPriceLine({ points }: { points: number }) {
  return <PointsChip points={points} label="懸賞" size="sm" />;
}
