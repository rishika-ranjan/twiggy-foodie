import { NextResponse } from 'next/server';
import { resendEmailChallenge, VerificationError } from '@/lib/server/email-verification';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    if (!challengeId) return NextResponse.json({ error: 'Verification request is missing. Start again.' }, { status: 400 });
    return NextResponse.json({ verificationRequired: true, ...await resendEmailChallenge(challengeId) });
  } catch (error) {
    if (error instanceof VerificationError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Resending verification code failed', error);
    return NextResponse.json({ error: 'Could not resend the code. Please try again.' }, { status: 500 });
  }
}
