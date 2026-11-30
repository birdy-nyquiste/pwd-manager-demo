import "server-only";
import { Resend } from "resend";

/**
 * Send a sign-in code. Without RESEND_API_KEY and EMAIL_FROM the code is
 * printed to the server log when running on a local machine, and never on Vercel.
 */
export async function sendCodeEmail(email: string, code: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    if (!process.env.VERCEL) {
      console.info(`[dev] sign-in code for ${email}: ${code}`);
      return;
    }
    console.error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM");
    return;
  }
  const resend = new Resend(key);
  const { error } = await resend.emails.send({
    from,
    to: email,
    subject: `${code} is your Account Vault code · 账户保险库验证码`,
    text: [
      `Your sign-in code is ${code}. It expires in 10 minutes.`,
      `你的登录验证码是 ${code}，10 分钟内有效。`,
      "",
      "If you didn't ask for this, you can ignore this email. Nobody can open your vault without your phrase.",
      "如果这不是你本人的操作，请忽略此邮件。没有你的短语，任何人都无法打开你的保险库。",
    ].join("\n"),
  });
  if (error) console.error("Resend failed", error.name);
}
