import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { addresses, userProfiles, users, type DietType } from './schema.ts';

export const CITY_COORDINATES: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: '100 Feet Road, Indiranagar, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, address: 'Linking Road, Bandra West, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, address: 'Inner Circle, Connaught Place, Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: 'Road No. 36, Jubilee Hills, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, address: 'Khader Nawaz Khan Road, Nungambakkam, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, address: 'Lane 7, Koregaon Park, Pune' },
};

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const cleaned = city.trim().toLowerCase();
  const match = Object.keys(CITY_COORDINATES).find((c) => c.toLowerCase() === cleaned);
  if (match) return match;
  if (cleaned === 'bangalore') return 'Bengaluru';
  if (cleaned === 'bombay') return 'Mumbai';
  if (cleaned === 'new delhi') return 'Delhi';
  if (cleaned === 'madras') return 'Chennai';
  return 'Bengaluru';
}

export async function getOrCreateFirebaseUser(uid: string, email: string, name?: string) {
  try {
    const normalizedEmail = email.toLowerCase();
    const [existingByEmail] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    let userRecord = existingByEmail;

    if (!userRecord) {
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          name: name?.trim() || normalizedEmail.split('@')[0] || 'Guest',
          authProvider: 'firebase',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            updatedAt: new Date(),
          },
        })
        .returning();
      userRecord = inserted[0];
    } else if (userRecord.uid !== uid) {
      const updated = await db
        .update(users)
        .set({
          uid,
          name: userRecord.name || name?.trim() || normalizedEmail.split('@')[0],
          updatedAt: new Date(),
        })
        .where(eq(users.id, userRecord.id))
        .returning();
      userRecord = updated[0];
    }

    await ensureUserProfile(userRecord.id);
    return userRecord;
  } catch (error) {
    console.error('Failed to upsert Firebase user:', error);
    throw new Error('Database error while syncing user account.', { cause: error });
  }
}

export async function ensureUserProfile(
  userId: number,
  defaults?: {
    city?: string;
    diet?: DietType;
    allergens?: string[];
    defaultBudget?: number | null;
    defaultAddressText?: string;
    defaultLat?: number;
    defaultLng?: number;
  },
) {
  try {
    const [existing] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    if (existing) return existing;

    const city = normalizeCity(defaults?.city);
    const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES['Bengaluru'];

    const [created] = await db
      .insert(userProfiles)
      .values({
        userId,
        city,
        diet: defaults?.diet ?? 'veg',
        allergens: (defaults?.allergens ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean),
        defaultBudget: defaults?.defaultBudget ?? null,
        defaultAddressText: defaults?.defaultAddressText ?? coords.address,
        defaultLat: defaults?.defaultLat ?? coords.lat,
        defaultLng: defaults?.defaultLng ?? coords.lng,
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      await db.insert(addresses).values({
        userId,
        label: 'Home',
        addressLine: created.defaultAddressText,
        city: created.city,
        lat: created.defaultLat,
        lng: created.defaultLng,
        isDefault: true,
      });
      return created;
    }

    const [refetched] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return refetched;
  } catch (error) {
    console.error('Failed to ensure user profile:', error);
    throw new Error('Database error while loading profile.', { cause: error });
  }
}

export async function getUserWithProfileById(userId: number) {
  try {
    const [user] = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        name: users.name,
        authProvider: users.authProvider,
        isEval: users.isEval,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) return null;

    const profile = await ensureUserProfile(user.id);
    const savedAddresses = await db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, user.id));

    return { user, profile, addresses: savedAddresses };
  } catch (error) {
    console.error('Failed to fetch user with profile:', error);
    throw new Error('Database error while loading user account.', { cause: error });
  }
}
