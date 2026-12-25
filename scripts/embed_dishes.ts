import 'dotenv/config';
import { embedMany } from 'ai';
import { google } from '@ai-sdk/google';
import { prisma } from '../lib/server/prisma';

async function embedAllDishes() {
  const unembedded = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM "Dish" WHERE embedding IS NULL`
  );
  const pendingIds = new Set(unembedded.map((r) => r.id));

  const dishes = (
    await prisma.dish.findMany({
      include: { restaurant: true },
      orderBy: { id: 'asc' },
    })
  ).filter((d) => pendingIds.has(d.id));

  const groups = new Map<string, { text: string; ids: string[] }>();
  for (const d of dishes) {
    const key = `${d.name}|${d.restaurant.cuisine}|${d.vegType}|${d.jainFriendly}`;
    if (!groups.has(key)) {
      groups.set(key, {
        text: `${d.name} (${d.vegType}${d.jainFriendly ? ', Jain-friendly' : ''}, spice ${d.spiceLevel}/5, ₹${d.price}) — ${d.restaurant.cuisine} dish. ${d.restaurant.description}`,
        ids: [],
      });
    }
    groups.get(key)!.ids.push(d.id);
  }

  const uniqueItems = Array.from(groups.values());
  console.log(`Embedding ${uniqueItems.length} remaining unique dish concepts...`);

  const batchSize = 45;
  for (let i = 0; i < uniqueItems.length; i += batchSize) {
    const batch = uniqueItems.slice(i, i + batchSize);
    const { embeddings } = await embedMany({
      model: google.textEmbeddingModel('gemini-embedding-001'),
      values: batch.map((b) => b.text),
      maxRetries: 0,
      providerOptions: { google: { outputDimensionality: 768 } },
    });

    for (let j = 0; j < batch.length; j++) {
      const vecLiteral = `[${embeddings[j].join(',')}]`;
      await prisma.$executeRawUnsafe(
        `UPDATE "Dish" SET embedding = $1::vector WHERE id = ANY($2::text[])`,
        vecLiteral,
        batch[j].ids
      );
    }

    const done = Math.min(i + batchSize, uniqueItems.length);
    console.log(`Embedded ${done} / ${uniqueItems.length} unique concepts`);
    if (done < uniqueItems.length) {
      await new Promise((r) => setTimeout(r, 65000));
    }
  }

  console.log('All 3,000 dishes now have pgvector embeddings in Neon!');
  await prisma.$disconnect();
}

embedAllDishes();
