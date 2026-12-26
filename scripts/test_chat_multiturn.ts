import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { prisma } from '../lib/server/prisma';
import { addToCartSafe, viewCartForUser } from '../lib/server/commerce';
import { POST as chat } from '../app/api/chat/route';

async function send(token: string, text: string, replyLanguage: 'english' | 'hinglish', withContext = true, contextText = 'I added your food to the cart. Would you like to place the order?') {
  const messages = withContext
    ? [{ role: 'assistant', content: contextText }, { role: 'user', content: text }]
    : [{ role: 'user', content: text }];
  const response = await chat(new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyLanguage, messages }),
  }));
  assert.equal(response.status, 200);
  return (await response.text()).split(/\r?\n\r?\n/).flatMap((packet) => {
    const line = packet.split(/\r?\n/).find((part) => part.startsWith('data: '));
    return line ? [JSON.parse(line.slice(6)) as { type: string; text?: string; toolName?: string; error?: string }] : [];
  });
}

async function main() {
  const user = await prisma.user.create({
    data: {
      email: `chat_quantity_${crypto.randomUUID()}@twiggy.test`,
      emailVerifiedAt: new Date(),
      apiToken: `twg_test_${crypto.randomBytes(16).toString('hex')}`,
      city: 'Bengaluru', diet: 'veg', allergens: ['peanut'],
    },
  });
  try {
    const dish = await prisma.dish.findFirstOrThrow({
      where: { vegType: 'veg', price: { lt: 300 }, restaurant: { city: 'Bengaluru', isOpen: true }, NOT: { allergens: { has: 'peanut' } } },
    });
    await addToCartSafe(user.id, dish.id, 1);
    const changed = await send(user.apiToken, 'make it two', 'hinglish');
    assert.ok(!changed.some((event) => event.type === 'error'), 'Quantity edit should not return an error');
    assert.deepEqual(changed.filter((event) => event.type === 'tool-call').map((event) => event.toolName), ['view_cart', 'add_to_cart', 'preview_order']);
    assert.equal((await viewCartForUser(user.id)).items[0].quantity, 2, 'Make it two must result in two total portions');
    assert.match(changed.find((event) => event.type === 'text')?.text || '', /quantity 2.*Total/i);

    await send(user.apiToken, 'make it one', 'english');
    assert.equal((await viewCartForUser(user.id)).items[0].quantity, 1, 'Absolute quantity edits must also reduce the cart');

    const noContext = await send(user.apiToken, 'make it two', 'english', false);
    assert.equal(noContext.filter((event) => event.type === 'tool-call').length, 0);
    assert.equal((await viewCartForUser(user.id)).items[0].quantity, 1, 'A context-free follow-up must not change the cart');

    const secondPreview = await send(user.apiToken, 'make it two', 'hinglish');
    const previewText = secondPreview.find((event) => event.type === 'text')?.text || '';
    const confirmed = await send(user.apiToken, 'haan', 'hinglish', true, previewText);
    assert.deepEqual(confirmed.filter((event) => event.type === 'tool-call').map((event) => event.toolName), ['view_cart', 'place_order']);
    const orders = await prisma.order.findMany({ where: { userId: user.id } });
    assert.equal(orders.length, 1);
    assert.equal((JSON.parse(orders[0].itemsJson) as { quantity: number }[])[0].quantity, 2);
    assert.equal((await viewCartForUser(user.id)).items.length, 0);
    console.log('PASS: Hinglish quantity edit, MCP trace, absolute decrease, context-free clarification, and confirmed order');
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
