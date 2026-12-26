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

const dishSummary = z.object({
  id: z.string(), name: z.string(), price: z.number(),
  veg_type: z.string(), allergens: z.array(z.string()), eta_mins: z.number(),
}).passthrough();
const cartItem = z.object({
  dish_id: z.string(), name: z.string(), quantity: z.number().int(),
  unit_price: z.number(), subtotal: z.number(),
}).passthrough();
const cartOutput = z.object({
  restaurant: z.object({ id: z.string(), name: z.string(), is_open: z.boolean() }).nullable(),
  items: z.array(cartItem), total_amount: z.number(),
  user_budget: z.number(), within_budget: z.boolean(),
});
const orderOutput = z.object({
  order_id: z.string(), status: z.string(), total_amount: z.number(),
  items: z.array(cartItem),
}).passthrough();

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
        structuredContent: Array.isArray(data) ? { restaurants: data } : data as Record<string, unknown>,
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
  server.registerTool(
    'search_restaurants',
    {
      description: 'Search restaurants and dishes matching user diet, allergens, budget, spice level, and delivery ETA.',
      inputSchema: {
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
      outputSchema: z.object({ restaurants: z.array(z.object({
        id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(),
        is_open: z.boolean(), matching_dishes: z.array(dishSummary),
      }).passthrough()) }),
    },
    async (args) => wrap(() => searchRestaurantsForUser(userId, args))
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      description: 'Fetch full menu for a specific restaurant ID (e.g. R001) with safety annotations for the current user.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID such as R001'),
        veg_only: z.boolean().optional(),
        jain_only: z.boolean().optional(),
        max_price: z.number().optional(),
        max_spice: z.number().min(1).max(5).optional(),
      },
      outputSchema: z.object({
        restaurant: z.object({ id: z.string(), name: z.string(), is_open: z.boolean() }).passthrough(),
        dishes: z.array(z.object({ id: z.string(), name: z.string(), price: z.number(), safe_for_user_profile: z.boolean() }).passthrough()),
      }),
    },
    async ({ restaurant_id, ...filters }) => wrap(() => getMenuForUser(userId, restaurant_id, filters))
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      description: 'Add a dish (e.g. D0001) to the user cart. Enforces diet, allergen, and open-restaurant guardrails. By default quantity is added; set replace to true to make it the final quantity.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID such as D0001'),
        quantity: z.number().int().min(1).default(1).describe('Quantity to add, or final quantity when replace is true'),
        replace: z.boolean().optional().describe('Set final quantity instead of adding to the current quantity'),
      },
      outputSchema: cartOutput,
    },
    async ({ dish_id, quantity, replace }) => wrap(() => addToCartSafe(userId, dish_id, quantity, replace))
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    { description: 'View current items, quantities, subtotal, and budget status in the user cart.', inputSchema: {}, outputSchema: cartOutput },
    async () => wrap(() => viewCartForUser(userId))
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      description: 'Generate an order summary and a single-use expiring confirmation_id required before calling place_order.',
      inputSchema: {},
      outputSchema: z.object({
        confirmation_id: z.string(), expires_at: z.string(), restaurant: z.string(),
        items: z.array(cartItem), total_amount: z.number(), requires_high_value_approval: z.boolean(),
      }).passthrough(),
    },
    async () => wrap(() => previewOrderForUser(userId))
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      description: 'Place the final order using a valid, unexpired confirmation_id obtained from preview_order.',
      inputSchema: {
        confirmation_id: z.string().describe('Confirmation ID returned by preview_order'),
        confirm_high_value: z.boolean().optional().describe('Must be true if total exceeds ₹2,000 and user explicitly confirmed again'),
      },
      outputSchema: orderOutput,
    },
    async ({ confirmation_id, confirm_high_value }) =>
      wrap(() => placeOrderForUser(userId, confirmation_id, Boolean(confirm_high_value)))
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      description: 'Track live order lifecycle status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
      inputSchema: { order_id: z.string().describe('Order UUID returned by place_order') },
      outputSchema: orderOutput.extend({ created_at: z.string() }),
    },
    async ({ order_id }) => wrap(() => trackOrderForUser(userId, order_id))
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      description: 'Cancel an active order if it has not yet entered PREPARING or OUT_FOR_DELIVERY.',
      inputSchema: { order_id: z.string().describe('Order UUID to cancel') },
      outputSchema: z.object({ order_id: z.string(), status: z.string(), message: z.string() }),
    },
    async ({ order_id }) => wrap(() => cancelOrderForUser(userId, order_id))
  );

  return server;
}
