import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { dishes, groupFeasts, invoices, orders, restaurants } from '../src/db/schema.ts';
import {
  buildRestaurantImageAssignment,
  normalizeRestaurantNameForCuisine,
  resolveDishImageForDb,
} from '../src/server/catalogNormalization.ts';

async function main() {
  const allRestaurants = await db.select().from(restaurants);
  const imageAssignments = buildRestaurantImageAssignment(allRestaurants);

  let renamedCount = 0;
  let restUpdated = 0;
  const restCuisineById = new Map<string, string>();
  const restNameById = new Map<string, string>();

  for (const rest of allRestaurants) {
    const normalizedName = normalizeRestaurantNameForCuisine(rest.id, rest.name, rest.cuisine);
    const img = imageAssignments.get(rest.id)!;
    if (normalizedName !== rest.name) renamedCount++;

    await db
      .update(restaurants)
      .set({
        name: normalizedName,
        imageId: img.imageId,
        imageUrl: img.imageUrl,
      })
      .where(eq(restaurants.id, rest.id));

    restUpdated++;
    restCuisineById.set(rest.id, rest.cuisine);
    restNameById.set(rest.id, normalizedName);
  }

  // Keep existing historical order/invoice/group restaurant names synced cleanly
  for (const [restId, normalizedName] of restNameById.entries()) {
    await db
      .update(orders)
      .set({ restaurantName: normalizedName })
      .where(eq(orders.restaurantId, restId));
    await db
      .update(invoices)
      .set({ restaurantName: normalizedName })
      .where(eq(invoices.restaurantId, restId));
    await db
      .update(groupFeasts)
      .set({ restaurantName: normalizedName })
      .where(eq(groupFeasts.restaurantId, restId));
  }

  const allDishes = await db.select().from(dishes);
  let dishUpdated = 0;
  for (const dish of allDishes) {
    const cuisine = restCuisineById.get(dish.restaurantId);
    const asset = resolveDishImageForDb(dish.name, cuisine);
    await db
      .update(dishes)
      .set({
        imageId: asset.imageId,
        imageUrl: asset.imageUrl,
      })
      .where(eq(dishes.id, dish.id));
    dishUpdated++;
  }

  console.log(
    JSON.stringify(
      {
        restaurantsProcessed: restUpdated,
        restaurantsRenamedToMatchCuisine: renamedCount,
        dishesBackfilledWithImages: dishUpdated,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
