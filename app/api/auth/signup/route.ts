import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { prisma } from '@/lib/server/prisma';
import { CITY_COORDS } from '@/lib/server/auth';
import { emailVerificationConfigured, isValidEmail, isValidUsername, issueEmailChallenge, normalizeEmail, normalizeUsername, VerificationError } from '@/lib/server/email-verification';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = normalizeEmail(body.email);
    const username = normalizeUsername(body.username);
    const password = typeof body.password === 'string' ? body.password : '';
    const city = typeof body.city === 'string' && CITY_COORDS[body.city] ? body.city : 'Bengaluru';
    const address = typeof body.address === 'string' && body.address.trim() ? body.address.trim() : `${city} Central`;
    const diet = ['veg', 'jain', 'eggetarian', 'nonveg'].includes(body.diet) ? body.diet : 'veg';
    const allergens = Array.isArray(body.allergens) ? body.allergens.filter((item: unknown): item is string => typeof item === 'string') : [];
    const defaultBudget = Number.isFinite(body.defaultBudget) && body.defaultBudget > 0 ? Math.round(body.defaultBudget) : 500;

    if (!isValidUsername(username)) return NextResponse.json({ error: 'Username must be 3–24 letters, numbers, or underscores.' }, { status: 400 });
    if (!isValidEmail(email)) return NextResponse.json({ error: 'Enter a real email address for verification.' }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 });
    const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });
    if (existing) return NextResponse.json({ error: existing.email === email ? 'Account already exists — please click Sign In.' : 'Username is already taken.' }, { status: 409 });

    const passwordHash = await bcrypt.hash(password, 10);
    if (emailVerificationConfigured()) {
      const challenge = await issueEmailChallenge(email, 'signup', { username, passwordHash, city, address, diet, allergens, defaultBudget });
      return NextResponse.json({ verificationRequired: true, ...challenge });
    }

    // Keep local sign-up usable until a Resend sender is configured.
    const coords = CITY_COORDS[city];
    const user = await prisma.user.create({
      data: { email, username, passwordHash, apiToken: `twg_${crypto.randomBytes(24).toString('hex')}`, city, address, lat: coords.lat, lng: coords.lng, diet, allergens, defaultBudget },
    });
    return NextResponse.json({ token: user.apiToken, user: { id: user.id, email: user.email, username: user.username }, verificationAvailable: false });
  } catch (error) {
    if (error instanceof VerificationError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Sign-up failed', error);
    return NextResponse.json({ error: 'Could not create your account.' }, { status: 500 });
  }
}
