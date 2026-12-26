export function emailVerificationConfigured() {
  return Boolean(process.env.SMTP_USER || process.env.SMTP_PASSWORD || (process.env.RESEND_API_KEY && process.env.VERIFICATION_EMAIL_FROM));
}
