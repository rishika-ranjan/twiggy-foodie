import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

async function main() {
  const restaurantsPath = path.join(process.cwd(), 'data/twiggy_genie_v1/restaurants.json');
  const dishesPath = path.join(process.cwd(), 'data/twiggy_genie_v1/dishes.json');

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8'));
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  console.log(`Seeding ${restaurants.length} restaurants...`);
  for (const r of restaurants) {
    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
    });
  }

  console.log(`Seeding ${dishes.length} dishes...`);
  for (const d of dishes) {
    await prisma.dish.upsert({
      where: { id: d.id },
      update: {
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens || [],
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      },
      create: {
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens || [],
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      },
    });
  }

  await prisma.user.upsert({
    where: { email: 'demo@twiggy.in' },
    update: {},
    create: {
      email: 'demo@twiggy.in',
      apiToken: 'twg_demo_token_2026',
      address: 'Indiranagar, Bengaluru',
      city: 'Bengaluru',
      lat: 12.9784,
      lng: 77.6408,
      diet: 'veg',
      allergens: ['peanut'],
      defaultBudget: 500,
    },
  });

  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
