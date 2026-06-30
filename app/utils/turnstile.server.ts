interface TurnstileVerifyResult {
  success: boolean;
  "error-codes"?: string[];
  challenge_ts?: string;
  hostname?: string;
}

export interface TurnstileResult {
  success: boolean;
  /** siteverify error-codes, e.g. "timeout-or-duplicate", "invalid-input-response". */
  codes: string[];
}

export async function verifyTurnstileToken(
  token: string,
  secret: string,
  ip?: string
): Promise<TurnstileResult> {
  const formData = new FormData();
  formData.append("secret", secret);
  formData.append("response", token);
  if (ip) formData.append("remoteip", ip);

  const url = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

  try {
    const result = await fetch(url, { body: formData, method: "POST" });
    const outcome = await result.json<TurnstileVerifyResult>();
    const codes = outcome["error-codes"] ?? [];
    if (!outcome.success) {
      // Visible via `wrangler pages deployment tail` — tells us whether the
      // intermittent failures are token reuse/expiry vs. something else.
      console.warn("turnstile verify failed:", codes.join(","));
    }
    return { success: outcome.success, codes };
  } catch (e) {
    console.error("Turnstile verification error:", e);
    return { success: false, codes: ["internal-error"] };
  }
}
