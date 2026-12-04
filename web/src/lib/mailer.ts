/**
 * Email Delivery Helper (Zero extra npm dependencies)
 * Uses Resend HTTP API when RESEND_API_KEY is configured in environment variables.
 */

export interface PasswordResetEmailParams {
  to: string;
  recipientName: string;
  resetUrl: string;
  expiresMinutes: number;
}

export interface MailSendResult {
  delivered: boolean;
  provider: "resend" | "none";
  error?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildResetEmailHtml({
  recipientName,
  resetUrl,
  expiresMinutes,
}: PasswordResetEmailParams): string {
  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(resetUrl);

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset Kata Sandi — E-Presensi GTK</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 12px 32px rgba(2,44,34,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#022c22 0%,#065f46 55%,#047857 100%);padding:28px 28px 24px;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#fde68a;margin-bottom:6px;">
                Keamanan Akun
              </div>
              <div style="font-size:20px;font-weight:800;line-height:1.25;">
                E-Presensi GTK
              </div>
              <div style="font-size:12px;color:#d1fae5;margin-top:4px;">
                Permintaan Atur Ulang Kata Sandi
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">
                Assalamu&rsquo;alaikum <strong>${safeName}</strong>,
              </p>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
                Kami menerima permintaan untuk mengatur ulang kata sandi akun E-Presensi GTK Anda. Klik tombol di bawah ini untuk membuat kata sandi baru:
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 22px;">
                <tr>
                  <td align="center" style="border-radius:12px;background-color:#065f46;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">
                      Atur Ulang Kata Sandi
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#64748b;">
                Tautan ini hanya berlaku selama <strong>${expiresMinutes} menit</strong> dan hanya dapat digunakan satu kali. Jika Anda tidak merasa meminta reset kata sandi, abaikan email ini.
              </p>
              <div style="margin-top:16px;padding:12px;border-radius:10px;background-color:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:#64748b;word-break:break-all;">
                Atau salin tautan berikut ke browser Anda:<br />
                <a href="${safeUrl}" style="color:#047857;text-decoration:underline;">${safeUrl}</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#94a3b8;">
              E-Presensi GTK &bull; Created by Developer Vikar Maulana Arrisyad, A.Md.T
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendPasswordResetEmail(
  params: PasswordResetEmailParams
): Promise<MailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim() || "E-Presensi GTK <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      delivered: false,
      provider: "none",
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: "Atur Ulang Kata Sandi — E-Presensi GTK",
        html: buildResetEmailHtml(params),
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      console.error("[Mailer] Resend API error:", response.status, errorBody);
      return {
        delivered: false,
        provider: "resend",
        error: "Gagal mengirim email melalui layanan mail.",
      };
    }

    return {
      delivered: true,
      provider: "resend",
    };
  } catch (err: unknown) {
    console.error("[Mailer] Network error sending reset email:", err);
    return {
      delivered: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Gagal menghubungi server email.",
    };
  }
}
