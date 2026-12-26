import { NextResponse } from 'next/server';
import { verifyEmailChallenge, VerificationError } from '@/lib/server/email-verification';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!challengeId) return NextResponse.json({ error: 'Verification request is missing. Start again.' }, { status: 400 });
    return NextResponse.json(await verifyEmailChallenge(challengeId, code));
  } catch (error) {
    if (error instanceof VerificationError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Email verification failed', error);
    return NextResponse.json({ error: 'Could not verify this code. Please start again.' }, { status: 500 });
  }
}
