import { prisma } from './prisma';
import { emailVerificationConfigured } from './email-config';

export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export async function getUserFromRequest(req: Request) {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const user = await prisma.user.findUnique({
    where: { apiToken: token },
  });
  if (user && emailVerificationConfigured() && !user.emailVerifiedAt) return null;
  return user;
}

export async function requireUser(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    throw new Error('UNAUTHORIZED: Valid Bearer token is required.');
  }
  return user;
}
