import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import { CITY_COORDS } from '@/lib/server/auth';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { email, password, city = 'Bengaluru', address, diet = 'veg', allergens = [], defaultBudget = 500 } = body;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: 'Account already exists — please click Sign In.' }, { status: 409 });
    }

    const coords = CITY_COORDS[city] || CITY_COORDS.Bengaluru;
    const passwordHash = await bcrypt.hash(password, 10);
    const apiToken = `twg_${crypto.randomBytes(24).toString('hex')}`;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        apiToken,
        city,
        address: address || `${city} Central`,
        lat: coords.lat,
        lng: coords.lng,
        diet,
        allergens: Array.isArray(allergens) ? allergens : [],
        defaultBudget: Number(defaultBudget) || 500,
      },
    });

    return NextResponse.json({
      token: user.apiToken,
      user: {
        id: user.id,
        email: user.email,
        city: user.city,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        defaultBudget: user.defaultBudget,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Signup failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
