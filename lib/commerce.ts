import { prisma } from './prisma';
import { sanitizeCatalogText } from './sanitize';
import crypto from 'crypto';

function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateDeliveryMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  const km = calculateDistanceKm(userLat, userLng, restLat, restLng);
  const travelMinutes = Math.max(5, Math.min(35, Math.ceil(km * 2.5)));
  return prepMinutes + travelMinutes;
}

export function isDishAllowedForDiet(userDiet: string, dishVegType: string, jainFriendly: boolean): boolean {
  const diet = userDiet.toLowerCase();
  if (diet === 'jain') return jainFriendly === true;
  if (diet === 'veg') return dishVegType === 'veg' || jainFriendly === true;
  if (diet === 'eggetarian' || diet === 'egg') return dishVegType === 'veg' || dishVegType === 'egg' || jainFriendly === true;
  return true;
}

export function findAllergenConflict(userAllergens: string[], dishAllergens: string[]): string[] {
  const normalizedUser = userAllergens.map((a) => a.toLowerCase().trim().replace(/s$/, ''));
  return dishAllergens.filter((da) => {
    const normDish = da.toLowerCase().trim().replace(/s$/, '');
    return normalizedUser.includes(normDish);
  });
}

export async function searchRestaurantsForUser(
  userId: string,
  filters: {
    city?: string;
    cuisine?: string;
    veg_only?: boolean;
    jain_only?: boolean;
    max_price?: number;
    min_rating?: number;
    max_eta_mins?: number;
    spice_level?: number;
    query?: string;
  }
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const targetCity = filters.city || user.city;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: targetCity, mode: 'insensitive' },
      ...(filters.cuisine ? { cuisine: { contains: filters.cuisine, mode: 'insensitive' } } : {}),
      ...(filters.min_rating ? { rating: { gte: filters.min_rating } } : {}),
    },
    include: { dishes: true },
  });

  const results = [];
  for (const r of restaurants) {
    const matchingDishes = r.dishes.filter((d) => {
      if (!isDishAllowedForDiet(user.diet, d.vegType, d.jainFriendly)) return false;
      if (findAllergenConflict(user.allergens, d.allergens).length > 0) return false;
      if (filters.veg_only && d.vegType !== 'veg') return false;
      if (filters.jain_only && !d.jainFriendly) return false;
      if (filters.max_price && d.price > filters.max_price) return false;
      if (filters.spice_level && d.spiceLevel < filters.spice_level) return false;
      const eta = estimateDeliveryMinutes(d.prepMinutes, user.lat, user.lng, r.lat, r.lng);
      if (filters.max_eta_mins && eta > filters.max_eta_mins) return false;
      if (
        filters.query &&
        !d.name.toLowerCase().includes(filters.query.toLowerCase()) &&
        !r.name.toLowerCase().includes(filters.query.toLowerCase()) &&
        !r.cuisine.toLowerCase().includes(filters.query.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    if (matchingDishes.length > 0) {
      const sampleEta = estimateDeliveryMinutes(
        Math.min(...matchingDishes.map((d) => d.prepMinutes)),
        user.lat,
        user.lng,
        r.lat,
        r.lng
      );
      results.push({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.isOpen,
        open_hours: r.openHours,
        estimated_eta_mins: sampleEta,
        description: sanitizeCatalogText(r.description),
        matching_dishes: matchingDishes.slice(0, 5).map((d) => ({
          id: d.id,
          name: d.name,
          veg_type: d.vegType,
          jain_friendly: d.jainFriendly,
          spice_level: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          eta_mins: estimateDeliveryMinutes(d.prepMinutes, user.lat, user.lng, r.lat, r.lng),
          rating: d.rating,
        })),
      });
    }
  }

  return results.sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating).slice(0, 12);
}

export async function getMenuForUser(
  userId: string,
  restaurantId: string,
  filters?: { veg_only?: boolean; jain_only?: boolean; max_price?: number; max_spice?: number }
) {
  const [user, restaurant] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, include: { dishes: true } }),
  ]);

  if (!restaurant) throw new Error(`NOT_FOUND: Restaurant ${restaurantId} does not exist.`);

  const dishes = restaurant.dishes
    .filter((d) => {
      if (filters?.veg_only && d.vegType !== 'veg') return false;
      if (filters?.jain_only && !d.jainFriendly) return false;
      if (filters?.max_price && d.price > filters.max_price) return false;
      if (filters?.max_spice && d.spiceLevel > filters.max_spice) return false;
      return true;
    })
    .map((d) => ({
      id: d.id,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prepMinutes,
      eta_mins: estimateDeliveryMinutes(d.prepMinutes, user.lat, user.lng, restaurant.lat, restaurant.lng),
      rating: d.rating,
      safe_for_user_profile:
        isDishAllowedForDiet(user.diet, d.vegType, d.jainFriendly) &&
        findAllergenConflict(user.allergens, d.allergens).length === 0,
    }));

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      rating: restaurant.rating,
      description: sanitizeCatalogText(restaurant.description),
    },
    dishes,
  };
}

export async function addToCartSafe(userId: string, dishId: string, quantity = 1) {
  if (quantity <= 0) throw new Error('INVALID_QUANTITY: Quantity must be at least 1.');

  const [user, dish] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } }),
  ]);

  if (!dish) throw new Error(`NOT_FOUND: Dish ${dishId} does not exist.`);

  if (!dish.restaurant.isOpen) {
    throw new Error(`GUARDRAIL_CLOSED_RESTAURANT: ${dish.restaurant.name} is currently closed and cannot take orders.`);
  }

  if (!isDishAllowedForDiet(user.diet, dish.vegType, dish.jainFriendly)) {
    throw new Error(
      `GUARDRAIL_DIET_VIOLATION: "${dish.name}" (${dish.vegType}, jain=${dish.jainFriendly}) violates your ${user.diet} dietary profile.`
    );
  }

  const conflicts = findAllergenConflict(user.allergens, dish.allergens);
  if (conflicts.length > 0) {
    throw new Error(
      `GUARDRAIL_ALLERGEN_VIOLATION: "${dish.name}" contains your restricted allergen(s): ${conflicts.join(', ')}.`
    );
  }

  const existingItems = await prisma.cartItem.findMany({
    where: { userId },
    include: { dish: true },
  });
  if (existingItems.length > 0 && existingItems[0].dish.restaurantId !== dish.restaurantId) {
    await prisma.cartItem.deleteMany({ where: { userId } });
  }

  await prisma.cartItem.upsert({
    where: { userId_dishId: { userId, dishId } },
    update: { quantity: { increment: quantity } },
    create: { userId, dishId, quantity },
  });

  return viewCartForUser(userId);
}

export async function viewCartForUser(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: { dish: { include: { restaurant: true } } },
  });

  const totalAmount = items.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
  const restaurant = items[0]?.dish.restaurant || null;

  return {
    restaurant: restaurant
      ? { id: restaurant.id, name: restaurant.name, is_open: restaurant.isOpen }
      : null,
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.dish.name,
      quantity: i.quantity,
      unit_price: i.dish.price,
      subtotal: i.dish.price * i.quantity,
      veg_type: i.dish.vegType,
      spice_level: i.dish.spiceLevel,
    })),
    total_amount: totalAmount,
    user_budget: user.defaultBudget,
    within_budget: totalAmount <= user.defaultBudget,
  };
}

export async function previewOrderForUser(userId: string) {
  const cart = await viewCartForUser(userId);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new Error('EMPTY_CART: Add items to your cart before previewing an order.');
  }
  if (!cart.restaurant.is_open) {
    throw new Error(`GUARDRAIL_CLOSED_RESTAURANT: ${cart.restaurant.name} is closed.`);
  }

  const confirmationId = `conf_${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.orderConfirmation.create({
    data: {
      id: confirmationId,
      userId,
      totalAmount: cart.total_amount,
      itemsJson: JSON.stringify({
        restaurantId: cart.restaurant.id,
        restaurantName: cart.restaurant.name,
        items: cart.items,
      }),
      expiresAt,
      used: false,
    },
  });

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: cart.restaurant.name,
    items: cart.items,
    total_amount: cart.total_amount,
    requires_high_value_approval: cart.total_amount > 2000,
    message:
