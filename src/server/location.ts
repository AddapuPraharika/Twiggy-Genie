import { CITY_COORDINATES } from '../db/users.ts';
import { calculateEta, haversineDistanceKm } from './eta.ts';

const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const routeCache = new Map<string, { distanceKm: number; travelMinutes: number; source: 'google_routes' | 'haversine'; expiresAt: number }>();

function getMapsApiKey(): string {
  return (
    process.env['GOOGLE_MAPS_API_KEY']?.trim() ||
    process.env['VITE_GOOGLE_MAPS_API_KEY']?.trim() ||
    ''
  );
}

export function detectNearestSupportedCity(lat: number, lng: number): string {
  let bestCity = 'Bengaluru';
  let bestDist = Infinity;
  for (const [city, coords] of Object.entries(CITY_COORDINATES)) {
    const d = haversineDistanceKm(lat, lng, coords.lat, coords.lng);
    if (d < bestDist) {
      bestDist = d;
      bestCity = city;
    }
  }
  return bestCity;
}

function extractCityFromComponents(
  components: Array<{ long_name?: string; types?: string[] }> | undefined,
  lat: number,
  lng: number,
): string {
  if (Array.isArray(components)) {
    const supported = Object.keys(CITY_COORDINATES);
    const aliases: Record<string, string> = {
      bangalore: 'Bengaluru',
      bengaluru: 'Bengaluru',
      bombay: 'Mumbai',
      mumbai: 'Mumbai',
      'new delhi': 'Delhi',
      delhi: 'Delhi',
      ncr: 'Delhi',
      hyderabad: 'Hyderabad',
      madras: 'Chennai',
      chennai: 'Chennai',
      poona: 'Pune',
      pune: 'Pune',
    };
    for (const comp of components) {
      const lower = (comp.long_name ?? '').trim().toLowerCase();
      if (aliases[lower]) return aliases[lower];
      const exact = supported.find((c) => c.toLowerCase() === lower);
      if (exact) return exact;
    }
  }
  return detectNearestSupportedCity(lat, lng);
}

export interface ReverseGeocodeResult {
  formattedAddress: string;
  city: string;
  detectedLocality: string | null;
  source: 'google_geocoding' | 'fallback_coords';
  quotaExceeded?: boolean;
}

/**
 * Server-side reverse geocoding proxy using Google Geocoding REST API.
 * Never exposes referrer-blocked CORS calls to the browser and safely falls back
 * to coordinate labeling if the key is restricted/quota-limited.
 */
export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number,
): Promise<ReverseGeocodeResult> {
  const apiKey = getMapsApiKey();
  const fallbackCity = detectNearestSupportedCity(lat, lng);
  const coordLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  if (!apiKey) {
    return {
      formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
      city: fallbackCity,
      detectedLocality: fallbackCity,
      source: 'fallback_coords',
    };
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${lat},${lng}`);
    url.searchParams.set('language', 'en');
    url.searchParams.set('key', apiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timer);

    if (response.status === 429) {
      return {
        formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
        city: fallbackCity,
        detectedLocality: fallbackCity,
        source: 'fallback_coords',
        quotaExceeded: true,
      };
    }

    if (!response.ok) {
      return {
        formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
        city: fallbackCity,
        detectedLocality: fallbackCity,
        source: 'fallback_coords',
      };
    }

    const payload = (await response.json()) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name?: string; types?: string[] }>;
      }>;
    };

    if (payload.status === 'OVER_QUERY_LIMIT') {
      return {
        formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
        city: fallbackCity,
        detectedLocality: fallbackCity,
        source: 'fallback_coords',
        quotaExceeded: true,
      };
    }

    const first = payload.results?.[0];
    if (payload.status !== 'OK' || !first?.formatted_address) {
      return {
        formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
        city: fallbackCity,
        detectedLocality: fallbackCity,
        source: 'fallback_coords',
      };
    }

    const localityComp = first.address_components?.find(
      (c) =>
        c.types?.includes('sublocality_level_1') ||
        c.types?.includes('sublocality') ||
        c.types?.includes('locality'),
    );

    return {
      formattedAddress: first.formatted_address,
      city: extractCityFromComponents(first.address_components, lat, lng),
      detectedLocality: localityComp?.long_name ?? null,
      source: 'google_geocoding',
    };
  } catch {
    return {
      formattedAddress: `Pinned location near ${fallbackCity} (${coordLabel})`,
      city: fallbackCity,
      detectedLocality: fallbackCity,
      source: 'fallback_coords',
    };
  }
}

export interface RouteEtaResult {
  distanceKm: number;
  travelMinutes: number;
  prepMinutes: number;
  etaMinutes: number;
  source: 'google_routes' | 'haversine';
  quotaExceeded?: boolean;
}

/**
 * Server-side route ETA via Google Routes API (v2:computeRoutes) with short-lived
 * cache and deterministic Haversine fallback when quota-limited or unavailable.
 */
export async function computeAccurateDeliveryEta(params: {
  prepMinutes: number;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
}): Promise<RouteEtaResult> {
  const safePrep = Math.max(0, Math.round(params.prepMinutes));
  const cacheKey = [
    params.originLat.toFixed(4),
    params.originLng.toFixed(4),
    params.destLat.toFixed(4),
    params.destLng.toFixed(4),
  ].join(':');

  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      distanceKm: cached.distanceKm,
      travelMinutes: cached.travelMinutes,
      prepMinutes: safePrep,
      etaMinutes: safePrep + cached.travelMinutes,
      source: cached.source,
    };
  }

  const haversine = calculateEta(
    safePrep,
    params.originLat,
    params.originLng,
    params.destLat,
    params.destLng,
  );

  const apiKey = getMapsApiKey();
  if (!apiKey) {
    return { ...haversine, source: 'haversine' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({
        origin: {
          location: { latLng: { latitude: params.originLat, longitude: params.originLng } },
        },
        destination: {
          location: { latLng: { latitude: params.destLat, longitude: params.destLng } },
        },
        travelMode: 'TWO_WHEELER',
        routingPreference: 'TRAFFIC_AWARE',
      }),
    });
    clearTimeout(timer);

    if (response.status === 429) {
      return { ...haversine, source: 'haversine', quotaExceeded: true };
    }
    if (!response.ok) {
      return { ...haversine, source: 'haversine' };
    }

    const payload = (await response.json()) as {
      routes?: Array<{ distanceMeters?: number; duration?: string }>;
    };
    const route = payload.routes?.[0];
    if (!route?.distanceMeters || !route?.duration) {
      return { ...haversine, source: 'haversine' };
    }

    const distanceKm = Math.round((route.distanceMeters / 1000) * 100) / 100;
    const durationSec = Number(route.duration.replace(/s$/i, ''));
    const travelMinutes = Math.max(
      5,
      Math.round((Number.isFinite(durationSec) ? durationSec : 600) / 60 + 4),
    );

    routeCache.set(cacheKey, {
      distanceKm,
      travelMinutes,
      source: 'google_routes',
      expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
    });

    return {
      distanceKm,
      travelMinutes,
      prepMinutes: safePrep,
      etaMinutes: safePrep + travelMinutes,
      source: 'google_routes',
    };
  } catch {
    return { ...haversine, source: 'haversine' };
  }
}
