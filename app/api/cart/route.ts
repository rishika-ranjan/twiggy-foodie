import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/auth';
import { addToCartSafe, viewCartForUser } from '@/lib/server/commerce';
import { prisma } from '@/lib/server/prisma';

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const cart = await viewCartForUser(user.id);
    return NextResponse.json(cart);
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const { dishId, quantity = 1 } = await req.json();
    const cart = await addToCartSafe(user.id, dishId, quantity);
    return NextResponse.json(cart);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Cart update failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser(req);
    await prisma.cartItem.deleteMany({ where: { userId: user.id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
