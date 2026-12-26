import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { prisma } from '../lib/server/prisma';
import { getUserFromRequest } from '../lib/server/auth';
import { POST as signUp } from '../app/api/auth/signup/route';
import { POST as signIn } from '../app/api/auth/login/route';
import { POST as verify } from '../app/api/auth/verify/route';
import { POST as resend } from '../app/api/auth/resend/route';

const originalFetch = globalThis.fetch;
const originalCreateTransport = nodemailer.createTransport;
const originalKey = process.env.RESEND_API_KEY;
const originalSender = process.env.VERIFICATION_EMAIL_FROM;
const originalSmtpUser = process.env.SMTP_USER;
const originalSmtpPassword = process.env.SMTP_PASSWORD;
const sentCodes: string[] = [];
const createdUserIds: string[] = [];
const testEmails: string[] = [];
let rejectTestRecipient = false;

async function call(route: (request: Request) => Promise<Response>, body: Record<string, unknown>) {
  const response = await route(new Request('http://localhost/api/auth/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
}

async function main() {
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASSWORD;
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.VERIFICATION_EMAIL_FROM = 'Twiggy Genie <verify@example.test>';
  globalThis.fetch = async (input, init) => {
    if (String(input) !== 'https://api.resend.com/emails') return originalFetch(input, init);
    if (rejectTestRecipient) return Response.json({ message: 'You can only send testing emails to your own email address (owner@example.test).' }, { status: 403 });
    const body = JSON.parse(String(init?.body)) as { text: string };
    const code = body.text.match(/code is (\d{6})/)?.[1];
    assert.ok(code, 'Email must contain the generated code');
    sentCodes.push(code);
    return Response.json({ id: crypto.randomUUID() });
  };

  try {
    const suffix = crypto.randomBytes(6).toString('hex');
    const email = `verify_${suffix}@example.test`;
    const username = `user_${suffix}`;
    testEmails.push(email);

    const signup = await call(signUp, { username, email, password: 'secure-password-123', city: 'Bengaluru', diet: 'veg' });
    assert.equal(signup.status, 200);
    assert.equal(signup.data.verificationRequired, true);
    assert.equal(await prisma.user.findUnique({ where: { email } }), null, 'Account must not exist before email verification');
    const signupCode = sentCodes.at(-1)!;
    const wrongCode = signupCode === '000000' ? '000001' : '000000';
    assert.equal((await call(verify, { challengeId: signup.data.challengeId, code: wrongCode })).status, 400);
    const signedUp = await call(verify, { challengeId: signup.data.challengeId, code: signupCode });
    assert.equal(signedUp.status, 200);
    assert.ok(signedUp.data.token);
    createdUserIds.push(signedUp.data.user.id);
    assert.equal((await call(verify, { challengeId: signup.data.challengeId, code: signupCode })).status, 400, 'Code must be single-use');

    const login = await call(signIn, { identifier: username, password: 'secure-password-123' });
    assert.equal(login.status, 200);
    assert.equal(login.data.verificationRequired, true);
    assert.equal((await call(resend, { challengeId: login.data.challengeId })).status, 429, 'Resend must respect the cooldown');
    const signedIn = await call(verify, { challengeId: login.data.challengeId, code: sentCodes.at(-1)! });
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.data.token, signedUp.data.token);

    const legacyName = `legacy_${suffix}`;
    const legacyEmail = `${legacyName}@twiggy.app`;
    const replacementEmail = `legacy_${suffix}@example.test`;
    testEmails.push(legacyEmail, replacementEmail);
    const legacy = await prisma.user.create({ data: { email: legacyEmail, passwordHash: await bcrypt.hash('legacy-password-123', 10), apiToken: `twg_test_${suffix}` } });
    createdUserIds.push(legacy.id);
    assert.equal((await call(signIn, { identifier: legacyName, password: 'legacy-password-123' })).data.requiresEmail, true);
    const legacyLogin = await call(signIn, { identifier: legacyName, password: 'legacy-password-123', verificationEmail: replacementEmail });
    assert.equal(legacyLogin.data.verificationRequired, true);
    const migrated = await call(verify, { challengeId: legacyLogin.data.challengeId, code: sentCodes.at(-1)! });
    assert.equal(migrated.status, 200);
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: legacy.id } });
    assert.equal(updated.email, replacementEmail);
    assert.equal(updated.username, legacyName);

    rejectTestRecipient = true;
    const blockedEmail = `blocked_${suffix}@example.test`;
    testEmails.push(blockedEmail);
    const blocked = await call(signUp, { username: `blocked_${suffix}`, email: blockedEmail, password: 'secure-password-123' });
    assert.equal(blocked.status, 502);
    assert.match(blocked.data.error, /Resend account email/);
    rejectTestRecipient = false;

    let smtpCode = '';
    nodemailer.createTransport = (options) => {
      assert.equal(options.host, 'smtp.gmail.com');
      assert.equal(options.port, 465);
      assert.equal(options.auth.user, 'sender@example.test');
      assert.equal(options.auth.pass, 'abcdefghijklmnop');
      return { sendMail: async (message) => {
        assert.equal(message.from, 'Twiggy Genie <sender@example.test>');
        smtpCode = message.text.match(/code is (\d{6})/)?.[1] ?? '';
        assert.ok(smtpCode);
        return { messageId: crypto.randomUUID() };
      } };
    };
    process.env.SMTP_USER = 'sender@example.test';
    process.env.SMTP_PASSWORD = 'abcd efgh ijkl mnop';
    const smtpEmail = `smtp_${suffix}@example.test`;
    testEmails.push(smtpEmail);
    const smtpSignup = await call(signUp, { username: `smtp_${suffix}`, email: smtpEmail, password: 'secure-password-123' });
    assert.equal(smtpSignup.data.verificationRequired, true);
    const smtpVerified = await call(verify, { challengeId: smtpSignup.data.challengeId, code: smtpCode });
    assert.equal(smtpVerified.status, 200);
    createdUserIds.push(smtpVerified.data.user.id);
    nodemailer.createTransport = originalCreateTransport;

    delete process.env.RESEND_API_KEY;
    delete process.env.VERIFICATION_EMAIL_FROM;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    const localEmail = `local_${suffix}@example.test`;
    const localUsername = `local_${suffix}`;
    testEmails.push(localEmail);
    const localSignup = await call(signUp, { username: localUsername, email: localEmail, password: 'local-password-123' });
    assert.equal(localSignup.data.verificationAvailable, false);
    createdUserIds.push(localSignup.data.user.id);
    const localLogin = await call(signIn, { identifier: localUsername, password: 'local-password-123' });
    assert.equal(localLogin.data.token, localSignup.data.token);
    const savedTokenRequest = new Request('http://localhost/api/profile', { headers: { Authorization: `Bearer ${localSignup.data.token}` } });
    assert.ok(await getUserFromRequest(savedTokenRequest));

    nodemailer.createTransport = () => ({ sendMail: async (message) => {
      smtpCode = message.text.match(/code is (\d{6})/)?.[1] ?? '';
      assert.equal(message.to, localEmail);
      return { messageId: crypto.randomUUID() };
    } });
    process.env.SMTP_USER = 'sender@example.test';
    process.env.SMTP_PASSWORD = 'abcdefghijklmnop';
    assert.equal(await getUserFromRequest(savedTokenRequest), null, 'A saved token must not bypass newly enabled email verification');
    const localOtpLogin = await call(signIn, { identifier: localUsername, password: 'local-password-123' });
    assert.equal(localOtpLogin.data.verificationRequired, true);
    assert.equal((await call(verify, { challengeId: localOtpLogin.data.challengeId, code: smtpCode })).status, 200);
    assert.ok(await getUserFromRequest(savedTokenRequest), 'The saved token works after its email is verified');

    console.log('PASS: sign-up creates an account only after email code verification');
    console.log('PASS: sign-in requires a fresh code, rejects replay, and limits resends');
    console.log('PASS: legacy username-only account can attach and verify a real email');
    console.log('PASS: Resend test sender rejection explains the recipient restriction');
    console.log('PASS: SMTP sends a code to the account email and accepts spaced App Passwords');
    console.log('PASS: existing password flow remains available without Resend configuration');
    console.log('PASS: saved sessions require OTP when email verification is enabled');
  } finally {
    globalThis.fetch = originalFetch;
    nodemailer.createTransport = originalCreateTransport;
    if (originalKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = originalKey;
    if (originalSender === undefined) delete process.env.VERIFICATION_EMAIL_FROM; else process.env.VERIFICATION_EMAIL_FROM = originalSender;
    if (originalSmtpUser === undefined) delete process.env.SMTP_USER; else process.env.SMTP_USER = originalSmtpUser;
    if (originalSmtpPassword === undefined) delete process.env.SMTP_PASSWORD; else process.env.SMTP_PASSWORD = originalSmtpPassword;
    await prisma.emailChallenge.deleteMany({ where: { email: { in: testEmails } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
