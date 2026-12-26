import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { prisma } from '../lib/server/prisma';
import { createGenieMcpClient } from '../lib/server/genie-mcp-client';

type Restaurant = {
  id: string;
  is_open: boolean;
  matching_dishes: { id: string }[];
};
type Menu = { dishes: { id: string; safe_for_user_profile: boolean }[] };
type Cart = { items: { dish_id: string; quantity: number }[]; total_amount: number };
type Preview = { confirmation_id: string; total_amount: number };
type Order = { order_id: string; status: string };

async function main() {
  const user = await prisma.user.create({
    data: {
      email: `mcp_test_${crypto.randomUUID()}@twiggy.test`,
      apiToken: `twg_test_${crypto.randomBytes(16).toString('hex')}`,
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      defaultBudget: 500,
    },
  });
  let mcp: Awaited<ReturnType<typeof createGenieMcpClient>> | undefined;

  try {
    mcp = await createGenieMcpClient(user.id);
    const listed = await mcp.listTools();
    assert.equal(listed.tools.length, 8);
    assert.ok(listed.tools.every((item) => item.inputSchema && item.outputSchema), 'Every MCP tool needs input and output schemas');
    const restaurants = await mcp.call('search_restaurants', { max_price: 300, veg_only: true }) as Restaurant[];
    const restaurant = restaurants.find((item) => item.is_open && item.matching_dishes.length > 0);
    assert.ok(restaurant, 'search_restaurants should find an open restaurant');

    const menu = await mcp.call('get_menu', { restaurant_id: restaurant.id }) as Menu;
    const dish = menu.dishes.find((item) => item.id === restaurant.matching_dishes[0].id && item.safe_for_user_profile);
    assert.ok(dish, 'get_menu should include a safe dish from search_restaurants');

    const added = await mcp.call('add_to_cart', { dish_id: dish.id, quantity: 1 }) as Cart;
    assert.equal(added.items[0]?.dish_id, dish.id);
    const incremented = await mcp.call('add_to_cart', { dish_id: dish.id, quantity: 1 }) as Cart;
    assert.equal(incremented.items[0]?.quantity, 2, 'Existing add_to_cart calls must still increment');
    const replaced = await mcp.call('add_to_cart', { dish_id: dish.id, quantity: 2, replace: true }) as Cart;
    assert.equal(replaced.items[0]?.quantity, 2, 'replace must set the final quantity');
    const cart = await mcp.call('view_cart') as Cart;
    assert.equal(cart.total_amount, replaced.total_amount);

    const preview = await mcp.call('preview_order') as Preview;
    assert.ok(preview.confirmation_id);
    assert.equal(preview.total_amount, cart.total_amount);
    await assert.rejects(() => mcp!.call('place_order', { confirmation_id: 'invalid' }), /GUARDRAIL_INVALID_CONFIRMATION/);

    // The temporary test user's preview is treated as already shown on a prior turn.
    await prisma.orderConfirmation.update({ where: { id: preview.confirmation_id }, data: { createdAt: new Date(Date.now() - 3000) } });
    const placed = await mcp.call('place_order', { confirmation_id: preview.confirmation_id }) as Order;
    assert.equal(placed.status, 'PLACED');
    const tracked = await mcp.call('track_order', { order_id: placed.order_id }) as Order;
    assert.equal(tracked.order_id, placed.order_id);
    const cancelled = await mcp.call('cancel_order', { order_id: placed.order_id }) as Order;
    assert.equal(cancelled.status, 'CANCELLED');

    console.log('PASS: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order');
    console.log('PASS: all MCP output schemas, additive cart behavior, and absolute quantity edits');
    console.log('PASS: place_order rejects an invalid confirmation');
  } finally {
    await mcp?.close();
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
