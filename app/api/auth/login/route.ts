import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import bcrypt from 'bcryptjs';
import { emailVerificationConfigured, isLegacyEmail, isValidEmail, isValidUsername, issueEmailChallenge, normalizeEmail, normalizeUsername, VerificationError } from '@/lib/server/email-verification';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const identifier = normalizeEmail(body.identifier || body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!identifier || !password) return NextResponse.json({ error: 'Email or username and password are required.' }, { status: 400 });

    const username = normalizeUsername(identifier);
    const user = identifier.includes('@')
      ? await prisma.user.findUnique({ where: { email: identifier } })
      : await prisma.user.findFirst({ where: { OR: [{ username }, { email: `${username}@twiggy.app` }] } });
    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: 'Invalid email/username or password.' }, { status: 401 });
    }

    if (emailVerificationConfigured()) {
      let destination = user.email;
      let replacementEmail: string | undefined;
      let legacyUsername: string | undefined;
      if (isLegacyEmail(user.email)) {
        destination = normalizeEmail(body.verificationEmail);
        if (!destination) return NextResponse.json({ requiresEmail: true, message: 'Add a real email address to verify your existing account.' });
        if (!isValidEmail(destination)) return NextResponse.json({ error: 'Enter a real email address for verification.' }, { status: 400 });
        const emailOwner = await prisma.user.findUnique({ where: { email: destination } });
        if (emailOwner && emailOwner.id !== user.id) return NextResponse.json({ error: 'That email already belongs to another account.' }, { status: 409 });
        replacementEmail = destination;
        const candidate = normalizeUsername(user.email.split('@')[0]);
        if (!user.username && isValidUsername(candidate)) {
          const owner = await prisma.user.findUnique({ where: { username: candidate } });
          if (!owner || owner.id === user.id) legacyUsername = candidate;
        }
      }
      const challenge = await issueEmailChallenge(destination, 'login', { userId: user.id, replacementEmail, username: legacyUsername });
      return NextResponse.json({ verificationRequired: true, ...challenge });
    }

    // Existing password login remains available until a Resend sender is configured.
    return NextResponse.json({ token: user.apiToken, user: { id: user.id, email: user.email, username: user.username }, verificationAvailable: false });
  } catch (error) {
    if (error instanceof VerificationError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Sign-in failed', error);
    return NextResponse.json({ error: 'Could not sign in.' }, { status: 500 });
  }
}
