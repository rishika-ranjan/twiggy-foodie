import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/auth';
import { prisma } from '@/lib/server/prisma';
import { trackOrderForUser } from '@/lib/server/commerce';

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const orders = await prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const tracked = await Promise.all(orders.map((o) => trackOrderForUser(user.id, o.id)));
    return NextResponse.json({ orders: tracked });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}
