import { PrismaClient } from '@prisma/client';

const createClient = () =>
  new PrismaClient().$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          for (let attempt = 1; attempt <= 4; attempt++) {
            try {
              return await query(args);
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : String(e);
              if (
                attempt < 4 &&
                (msg.includes('P1001') ||
                  msg.includes("Can't reach database server") ||
                  msg.includes('Connection terminated'))
              ) {
                await new Promise((r) => setTimeout(r, 1500 * attempt));
                continue;
              }
              throw e;
            }
          }
        },
      },
    },
  });

type ExtendedPrisma = ReturnType<typeof createClient>;
const globalForPrisma = globalThis as unknown as { prisma?: ExtendedPrisma };
export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
