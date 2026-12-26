import { NextResponse } from 'next/server';
import { prisma } from '@/lib/server/prisma';
import { CITY_COORDS, requireUser } from '@/lib/server/auth';

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    return NextResponse.json({
      id: user.id,
      email: user.email,
      username: user.username,
      apiToken: user.apiToken,
      city: user.city,
      address: user.address,
      diet: user.diet,
      allergens: user.allergens,
      defaultBudget: user.defaultBudget,
    });
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json();
    const city = body.city || user.city;
    const coords = CITY_COORDS[city] || { lat: user.lat, lng: user.lng };

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        city,
        address: body.address ?? user.address,
        lat: coords.lat,
        lng: coords.lng,
        diet: body.diet ?? user.diet,
        allergens: Array.isArray(body.allergens) ? body.allergens : user.allergens,
        defaultBudget: body.defaultBudget !== undefined ? Number(body.defaultBudget) : user.defaultBudget,
      },
    });

    return NextResponse.json({
      id: updated.id,
      email: updated.email,
      username: updated.username,
      apiToken: updated.apiToken,
      city: updated.city,
      address: updated.address,
      diet: updated.diet,
      allergens: updated.allergens,
      defaultBudget: updated.defaultBudget,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Profile update failed';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
