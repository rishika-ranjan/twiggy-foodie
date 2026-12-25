import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  searchRestaurantsForUser,
  getMenuForUser,
  addToCartSafe,
  viewCartForUser,
  previewOrderForUser,
  placeOrderForUser,
  trackOrderForUser,
  cancelOrderForUser,
} from './commerce';

export function createTwiggyMcpServer(userId: string) {
  const server = new McpServer({
    name: 'twiggy-foodie-mcp',
    version: '1.0.0',
  });

  const wrap = async (fn: () => Promise<unknown>) => {
    try {
      const data = await fn();
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Tool execution error';
      return {
        isError: true,
        content: [{ type: 'text' as const, text: JSON.stringify({ error: message }) }],
      };
    }
  };

  // 1. search_restaurants
  server.tool(
    'search_restaurants',
    'Search restaurants and dishes matching user diet, allergens, budget, spice level, and delivery ETA.',
    {
      city: z.string().optional().describe('City name (defaults to user profile city)'),
      cuisine: z.string().optional().describe('Cuisine filter e.g. South Indian, North Indian, Chinese'),
      veg_only: z.boolean().optional().describe('Filter strictly vegetarian dishes'),
      jain_only: z.boolean().optional().describe('Filter strictly Jain-friendly dishes'),
      max_price: z.number().optional().describe('Maximum dish price in INR'),
      min_rating: z.number().optional().describe('Minimum restaurant rating (1-5)'),
      max_eta_mins: z.number().optional().describe('Maximum delivery ETA in minutes'),
      spice_level: z.number().min(1).max(5).optional().describe('Minimum spice level (1-5)'),
      query: z.string().optional().describe('Keyword search across dish or restaurant name'),
    },
    async (args) => wrap(() => searchRestaurantsForUser(userId, args))
  );

  // 2. get_menu
  server.tool(
    'get_menu',
    'Fetch full menu for a specific restaurant ID (e.g. R001) with safety annotations for the current user.',
    {
      restaurant_id: z.string().describe('Restaurant ID such as R001'),
      veg_only: z.boolean().optional(),
      jain_only: z.boolean().optional(),
      max_price: z.number().optional(),
      max_spice: z.number().min(1).max(5).optional(),
    },
    async ({ restaurant_id, ...filters }) => wrap(() => getMenuForUser(userId, restaurant_id, filters))
  );

  // 3. add_to_cart
  server.tool(
    'add_to_cart',
    'Add a dish (e.g. D0001) to the user cart. Enforces diet, allergen, and open-restaurant guardrails.',
    {
      dish_id: z.string().describe('Dish ID such as D0001'),
      quantity: z.number().int().min(1).default(1).describe('Quantity to add'),
    },
    async ({ dish_id, quantity }) => wrap(() => addToCartSafe(userId, dish_id, quantity))
  );

  // 4. view_cart
  server.tool(
    'view_cart',
    'View current items, quantities, subtotal, and budget status in the user cart.',
    {},
    async () => wrap(() => viewCartForUser(userId))
  );

  // 5. preview_order
  server.tool(
    'preview_order',
    'Generate an order summary and a single-use expiring confirmation_id required before calling place_order.',
    {},
    async () => wrap(() => previewOrderForUser(userId))
  );

  // 6. place_order
  server.tool(
    'place_order',
    'Place the final order using a valid, unexpired confirmation_id obtained from preview_order.',
    {
      confirmation_id: z.string().describe('Confirmation ID returned by preview_order'),
      confirm_high_value: z
        .boolean()
        .optional()
        .describe('Must be true if total exceeds ₹2,000 and user explicitly confirmed again'),
    },
    async ({ confirmation_id, confirm_high_value }) =>
      wrap(() => placeOrderForUser(userId, confirmation_id, Boolean(confirm_high_value)))
  );

  // 7. track_order
  server.tool(
    'track_order',
    'Track live order lifecycle status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
    {
      order_id: z.string().describe('Order UUID returned by place_order'),
    },
    async ({ order_id }) => wrap(() => trackOrderForUser(userId, order_id))
  );

  // 8. cancel_order
  server.tool(
    'cancel_order',
    'Cancel an active order if it has not yet entered PREPARING or OUT_FOR_DELIVERY.',
    {
      order_id: z.string().describe('Order UUID to cancel'),
    },
    async ({ order_id }) => wrap(() => cancelOrderForUser(userId, order_id))
  );

  return server;
}
