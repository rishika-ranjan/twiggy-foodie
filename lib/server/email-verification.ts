import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { prisma } from './prisma';
import { CITY_COORDS } from './auth';
import { emailVerificationConfigured } from './email-config';

export { emailVerificationConfigured } from './email-config';

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_WAIT_MS = 60 * 1000;
const HOURLY_LIMIT = 6;
const MAX_ATTEMPTS = 5;

type SignupPayload = {
  username: string;
  passwordHash: string;
  city: string;
  address: string;
  diet: string;
  allergens: string[];
  defaultBudget: number;
};
type LoginPayload = { userId: string; replacementEmail?: string; username?: string };

export class VerificationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function normalizeEmail(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function normalizeUsername(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith('@twiggy.app');
}

export function isValidUsername(username: string) {
  return /^[a-z0-9_]{3,24}$/.test(username);
}

export function isLegacyEmail(email: string) {
  return email.endsWith('@twiggy.app');
}

function maskedEmail(email: string) {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, Math.min(local.length - 2, 6)))}@${domain}`;
}

async function deliverCode(email: string, code: string, challengeId: string) {
  if (process.env.SMTP_USER || process.env.SMTP_PASSWORD) {
    const user = process.env.SMTP_USER?.trim() ?? '';
    const password = process.env.SMTP_PASSWORD?.replace(/\s/g, '') ?? '';
    if (!isValidEmail(user)) throw new VerificationError('Set SMTP_USER to your full Gmail address, such as name@gmail.com.', 503);
    if (!password) throw new VerificationError('Set SMTP_PASSWORD to a Google App Password.', 503);

    const port = Number(process.env.SMTP_PORT || '465');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new VerificationError('SMTP_PORT must be a valid port number.', 503);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user, pass: password },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
    });
    try {
      await transport.sendMail({
        from: `Twiggy Genie <${user}>`,
        to: email,
        subject: 'Your Twiggy Genie verification code',
        text: `Your Twiggy Genie verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      const reason = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown';
      console.error('SMTP verification email failed', reason);
      throw new VerificationError('Could not send the verification email. Check the Gmail address and Google App Password in .env.', 502);
    }
    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.VERIFICATION_EMAIL_FROM;
  if (!apiKey || !from) throw new VerificationError('Email verification is not configured.', 503);

  let response: Response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': challengeId,
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Your Twiggy Genie verification code',
        text: `Your Twiggy Genie verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new VerificationError('Could not reach the email service. Please try again.', 502);
  }
  if (!response.ok) {
    const responseText = await response.text();
    let providerMessage = '';
    try {
      providerMessage = (JSON.parse(responseText) as { message?: string }).message ?? '';
    } catch {
      // Keep the public error generic if Resend returns an unexpected response.
    }
    console.error('Resend verification email failed', response.status);
    if (response.status === 403 && providerMessage.includes('only send testing emails to your own email address')) {
      throw new VerificationError('Resend test emails can only go to your Resend account email. Use that email for your Twiggy account, or verify a domain in Resend.', 502);
    }
    throw new VerificationError('Could not send the verification email. Check the sender configuration.', 502);
  }
}

export async function issueEmailChallenge(email: string, purpose: 'signup' | 'login', payload: SignupPayload | LoginPayload) {
  if (!emailVerificationConfigured()) throw new VerificationError('Email verification is not configured.', 503);
  const now = Date.now();
  const recent = await prisma.emailChallenge.findFirst({ where: { email, purpose, createdAt: { gte: new Date(now - RESEND_WAIT_MS) } } });
  if (recent) throw new VerificationError('Please wait one minute before requesting another code.', 429);
  const hourlyCount = await prisma.emailChallenge.count({ where: { email, createdAt: { gte: new Date(now - 60 * 60 * 1000) } } });
  if (hourlyCount >= HOURLY_LIMIT) throw new VerificationError('Too many codes requested. Try again later.', 429);

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  const challenge = await prisma.emailChallenge.create({
    data: {
      email,
      purpose,
      codeHash: await bcrypt.hash(code, 10),
      payloadJson: JSON.stringify(payload),
      expiresAt: new Date(now + CODE_LIFETIME_MS),
    },
  });
  try {
    await deliverCode(email, code, challenge.id);
  } catch (error) {
    await prisma.emailChallenge.delete({ where: { id: challenge.id } });
    throw error;
  }
  await prisma.emailChallenge.updateMany({ where: { email, purpose, id: { not: challenge.id }, consumedAt: null }, data: { consumedAt: new Date() } });
  return { challengeId: challenge.id, email: maskedEmail(email), expiresInSeconds: CODE_LIFETIME_MS / 1000 };
}

export async function resendEmailChallenge(challengeId: string) {
  const challenge = await prisma.emailChallenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.consumedAt) throw new VerificationError('This verification request is no longer valid. Start again.');
  if (challenge.purpose !== 'signup' && challenge.purpose !== 'login') throw new VerificationError('Invalid verification request.');
  return issueEmailChallenge(challenge.email, challenge.purpose, JSON.parse(challenge.payloadJson) as SignupPayload | LoginPayload);
}

export async function verifyEmailChallenge(challengeId: string, code: string) {
  if (!/^\d{6}$/.test(code)) throw new VerificationError('Enter the six-digit code from your email.');
  const challenge = await prisma.emailChallenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.consumedAt || challenge.expiresAt <= new Date()) throw new VerificationError('This code has expired. Request a new one.');
  if (challenge.attempts >= MAX_ATTEMPTS) throw new VerificationError('Too many incorrect attempts. Request a new code.', 429);
  if (!(await bcrypt.compare(code, challenge.codeHash))) {
    await prisma.emailChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
    throw new VerificationError('Incorrect code. Please try again.');
  }

  return prisma.$transaction(async (tx) => {
    const consumed = await tx.emailChallenge.updateMany({ where: { id: challenge.id, consumedAt: null, attempts: { lt: MAX_ATTEMPTS }, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw new VerificationError('This code has already been used.');

    if (challenge.purpose === 'signup') {
      const payload = JSON.parse(challenge.payloadJson) as SignupPayload;
      const coords = CITY_COORDS[payload.city] || CITY_COORDS.Bengaluru;
      const user = await tx.user.create({
        data: {
          email: challenge.email,
          username: payload.username,
          emailVerifiedAt: new Date(),
          passwordHash: payload.passwordHash,
          apiToken: `twg_${crypto.randomBytes(24).toString('hex')}`,
          city: payload.city,
          address: payload.address,
          lat: coords.lat,
          lng: coords.lng,
          diet: payload.diet,
          allergens: payload.allergens,
          defaultBudget: payload.defaultBudget,
        },
      });
      return { token: user.apiToken, user: { id: user.id, email: user.email, username: user.username } };
    }

    if (challenge.purpose === 'login') {
      const payload = JSON.parse(challenge.payloadJson) as LoginPayload;
      const user = await tx.user.update({
        where: { id: payload.userId },
        data: {
          email: payload.replacementEmail || undefined,
          username: payload.username || undefined,
          emailVerifiedAt: new Date(),
        },
      });
      return { token: user.apiToken, user: { id: user.id, email: user.email, username: user.username } };
    }
    throw new VerificationError('Invalid verification request.');
  });
}
