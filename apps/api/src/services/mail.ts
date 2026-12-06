/**
 * Transactional email via Resend HTTP API.
 * Requires RESEND_API_KEY (+ optional EMAIL_FROM). Never logs message bodies with OTP codes.
 */

export type SendMailResult =
  | { ok: true; id?: string; provider: "resend" }
  | { ok: false; reason: "not_configured" | "send_failed"; detail?: string };

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function mailFromAddress(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    "Live <onboarding@resend.dev>"
  );
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SendMailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: "not_configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: mailFromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html ?? undefined,
      }),
    });
    if (!res.ok) {
      // Do not include response body in logs if it might echo content; keep status only.
      console.error("mail send failed", { status: res.status });
      return { ok: false, reason: "send_failed", detail: `http_${res.status}` };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: data.id, provider: "resend" };
  } catch (e) {
    console.error("mail send error", e instanceof Error ? e.name : "unknown");
    return { ok: false, reason: "send_failed", detail: "network" };
  }
}

export async function sendOtpEmail(to: string, code: string): Promise<SendMailResult> {
  const subject = "Live 電郵驗證碼";
  const text =
    `你的 Live 驗證碼是：${code}\n\n` +
    `此驗證碼約 10 分鐘內有效。若不是你本人操作，請忽略此信。\n` +
    `— Live`;
  const html =
    `<p>你的 Live 驗證碼是：</p>` +
    `<p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>` +
    `<p>此驗證碼約 10 分鐘內有效。若不是你本人操作，請忽略此信。</p>` +
    `<p>— Live</p>`;
  return sendEmail({ to, subject, text, html });
}
