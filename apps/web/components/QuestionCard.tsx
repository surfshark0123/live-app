import Link from "next/link";
import { formatCountdown, URGENCY_NAMES } from "../lib/api";
import { colors, countdownColor, tabularNums } from "../lib/ui";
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

  return (
    <li
      style={{
        listStyle: "none",
        padding: "12px 14px",
        borderRadius: 12,
        border: `1px solid ${colors.border}`,
        background: colors.panel,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
        }}
      >
        <StatusBadge status={badgeStatus} />
        <PointsChip
          points={question.pointsPrice}
          label="懸賞"
          size="sm"
        />
        <span style={{ fontSize: 13, color: colors.textDim }}>
          {URGENCY_NAMES[question.urgency] ?? question.urgency}
        </span>
        {isOwn && (
          <span style={{ fontSize: 13, color: colors.textDim }}>
            （你的提問）
          </span>
        )}
      </div>
      {(question.topic || question.venue) && (
        <div style={{ marginTop: 8, fontSize: 15, fontWeight: 600, lineHeight: 1.45 }}>
          {question.topic && question.topic !== "crowd_level"
            ? question.topic
            : "現場情況"}
          {question.venue && (
            <div style={{ marginTop: 4, fontSize: 13, fontWeight: 400, color: colors.textMuted }}>
              {question.venue === "hk_disneyland" ? "香港迪士尼樂園（演示）" : question.venue}
            </div>
          )}
        </div>
      )}
      {showId !== false && (
        <div style={{ fontSize: 12, color: colors.textDim, marginTop: 6 }}>
          {question.id}
        </div>
      )}
      <div style={{ marginTop: 8, fontSize: 14 }}>
        倒數：{" "}
        <strong style={{ color: cdColor, ...tabularNums }}>
          {formatCountdown(question.remaining)}
        </strong>
      </div>
      <div
        style={{
          marginTop: 10,
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <Link
          href={`/questions/${question.id}`}
          style={{ color: colors.link, fontSize: 14 }}
        >
          查看詳情
        </Link>
        {canAnswer && (
          <Link
            href={`/questions/${question.id}/answer`}
            style={{ color: colors.link, fontSize: 14, fontWeight: 600 }}
          >
            現場回答
          </Link>
        )}
        {question.effectivelyExpired && (
          <span style={{ color: colors.amber, fontSize: 13 }}>
            已過期（免費）
          </span>
        )}
        {isOwn && question.status === "open" && !question.effectivelyExpired && (
          <span style={{ color: colors.textDim, fontSize: 13 }}>不可自答</span>
        )}
        {question.status === "answered" && (
          <Link href="/confirm" style={{ color: colors.link, fontSize: 14 }}>
            去確認佇列
          </Link>
        )}
      </div>
    </li>
  );
}
