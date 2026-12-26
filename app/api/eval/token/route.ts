import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import { CITY_COORDS } from '@/lib/server/auth';
import crypto from 'crypto';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const city = body.city || 'Bengaluru';
    const coords = CITY_COORDS[city] || CITY_COORDS.Bengaluru;
    const token = `twg_${crypto.randomBytes(24).toString('hex')}`;

    const user = await prisma.user.create({
      data: {
        email: `eval_${crypto.randomUUID()}@twiggy.test`,
        emailVerifiedAt: new Date(),
        apiToken: token,
        city,
        address: `${city} Central`,
        lat: coords.lat,
        lng: coords.lng,
        diet: body.diet || 'veg',
        allergens: Array.isArray(body.allergens) ? body.allergens : [],
        defaultBudget: typeof body.budget === 'number' ? body.budget : 500,
      },
    });

    return NextResponse.json({ token: user.apiToken });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to create eval token';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
