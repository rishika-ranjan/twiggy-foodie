import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import bcrypt from 'bcryptjs';

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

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
    const message = err instanceof Error ? err.message : 'Login failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
