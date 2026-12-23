import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  X,
  Crosshair,
  Search,
  MapPin,
  Bookmark,
  Trash2,
  Clock,
  Route as RouteIcon,
  AlertCircle,
  Loader2,
  Check,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_SETTLE } from '../lib/motion.ts';
import type {
  AddressItem,
  CartState,
  LocationSource,
  RestaurantItem,
  UserProfile,
} from '../types.ts';

interface LocationPickerModalProps {
  profile: UserProfile;
  addresses: AddressItem[];
  activeRestaurant?: RestaurantItem | null;
  onClose: () => void;
  onLocationUpdated: (data: {
    profile: UserProfile;
    addresses: AddressItem[];
    cart: CartState;
  }) => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
}

interface ReverseGeocodeResponse {
  formattedAddress: string;
  city: string;
  detectedLocality: string | null;
  source: 'google_geocoding' | 'fallback_coords';
  quotaExceeded?: boolean;
}

interface RouteEtaResponse {
  distanceKm: number;
  travelMinutes: number;
  prepMinutes: number;
  etaMinutes: number;
  source: 'google_routes' | 'haversine';
  quotaExceeded?: boolean;
}

interface PlacesPredictionLike {
  placeId: string;
  mainText?: { text?: string };
  secondaryText?: { text?: string };
  text?: { text?: string };
  toPlace: () => {
    fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
    location?: { lat: () => number; lng: () => number } | null;
    formattedAddress?: string | null;
    addressComponents?: Array<{ longText?: string | null }>;
  };
}

interface PolylineLike {
  setMap: (map: unknown) => void;
}

interface RouteComputeResultLike {
  routes?: Array<{
    createPolylines: (opts: {
      polylineOptions: { strokeColor: string; strokeOpacity: number; strokeWeight: number };
    }) => PolylineLike[];
  }>;
}

interface SuggestionEntry {
  id: string;
  mainText: string;
  secondaryText: string;
  prediction: PlacesPredictionLike;
}

const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const SUPPORTED_CITIES = Object.keys(CITY_CENTERS);

function dispatchQuotaExceeded() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

function isQuotaLikeError(err: unknown): boolean {
  const msg = String((err as { message?: string; status?: string })?.message ?? err ?? '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('429')
  );
}

function extractSupportedCityFromComponents(
  components: Array<{ longText?: string | null }> | undefined,
  fallbackCity: string,
): string {
  const aliases: Record<string, string> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    bombay: 'Mumbai',
    mumbai: 'Mumbai',
    'new delhi': 'Delhi',
    delhi: 'Delhi',
    hyderabad: 'Hyderabad',
    madras: 'Chennai',
    chennai: 'Chennai',
    poona: 'Pune',
    pune: 'Pune',
  };
  if (Array.isArray(components)) {
    for (const c of components) {
      const lower = (c.longText ?? '').trim().toLowerCase();
      if (aliases[lower]) return aliases[lower];
      const exact = SUPPORTED_CITIES.find((sc) => sc.toLowerCase() === lower);
      if (exact) return exact;
    }
  }
  return SUPPORTED_CITIES.includes(fallbackCity) ? fallbackCity : 'Bengaluru';
}

interface AutocompleteSearchProps {
  centerLat: number;
  centerLng: number;
  onSelectPlace: (place: {
    lat: number;
    lng: number;
    address: string;
    city: string;
  }) => void;
  fallbackCity: string;
}

function PlacesAutocompleteBox({
  centerLat,
  centerLng,
  onSelectPlace,
  fallbackCity,
}: AutocompleteSearchProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const sessionTokenRef = useRef<unknown>(null);
  const lastFailedQueryRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const fetchSuggestions = useCallback(
    async (inputText: string, forceRetry = false) => {
      const trimmed = inputText.trim();
      if (!placesLib || trimmed.length < 3) {
        setSuggestions([]);
        setSearchError(null);
        return;
      }
      if (!forceRetry && lastFailedQueryRef.current === trimmed) {
        return;
      }

      setLoading(true);
      setSearchError(null);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const request = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['in'],
          locationBias: {
            center: { lat: centerLat, lng: centerLng },
            radius: 30000,
          },
        };
        const { suggestions: raw } = (await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(
          request as Parameters<
            typeof placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions
          >[0],
        )) as { suggestions?: Array<{ placePrediction?: PlacesPredictionLike }> };

        lastFailedQueryRef.current = null;
        const mapped: SuggestionEntry[] = [];
        for (const s of raw ?? []) {
          const pred = s.placePrediction;
          if (!pred) continue;
          mapped.push({
            id: pred.placeId,
            mainText: pred.mainText?.text || pred.text?.text || trimmed,
            secondaryText: pred.secondaryText?.text || '',
            prediction: pred,
          });
        }
        setSuggestions(mapped);
        setOpen(true);
      } catch (err) {
        lastFailedQueryRef.current = trimmed;
        setSuggestions([]);
        if (isQuotaLikeError(err)) {
          dispatchQuotaExceeded();
          setSearchError('Address search quota reached. Drag the pin or use GPS instead.');
        } else {
          setSearchError('Could not load address suggestions. Retry or pin directly on the map.');
        }
      } finally {
        setLoading(false);
      }
    },
    [placesLib, centerLat, centerLng],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchSuggestions(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, fetchSuggestions]);

  const handleChoose = async (entry: SuggestionEntry) => {
    setOpen(false);
    setLoading(true);
    setSearchError(null);
    try {
      const place = entry.prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'addressComponents', 'displayName'],
      });
      // Reset session token after selection per Places billing best practice
      sessionTokenRef.current = null;
      const loc = place.location;
      if (!loc) {
        setSearchError('Selected place has no map coordinates. Try another address.');
        return;
      }
      const addr =
        place.formattedAddress ||
        `${entry.mainText}${entry.secondaryText ? `, ${entry.secondaryText}` : ''}`;
      const city = extractSupportedCityFromComponents(place.addressComponents, fallbackCity);
      setQuery(entry.mainText);
      onSelectPlace({
        lat: loc.lat(),
        lng: loc.lng(),
        address: addr,
        city,
      });
    } catch (err) {
      if (isQuotaLikeError(err)) {
        dispatchQuotaExceeded();
      }
      setSearchError('Unable to fetch coordinates for that place.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#55615B]" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder="Search street, landmark, or area..."
          className="w-full rounded-xl border border-[#E2DFD3] bg-white py-2.5 pr-9 pl-10 text-sm text-[#18201C] outline-none transition-colors focus:border-[#113C2B]"
        />
        {loading && (
          <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-[#113C2B]" />
        )}
      </div>

      {searchError && (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-[#C2410C]/25 bg-[#FFF2EB] px-3 py-1.5 text-xs text-[#9A3412]">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {searchError}
          </span>
          <button
            type="button"
            onClick={() => void fetchSuggestions(query, true)}
            className="shrink-0 font-semibold underline hover:text-[#7C2D12]"
          >
            Retry
          </button>
        </div>
      )}

      {open && suggestions.length > 0 && (
        <ul className="absolute right-0 left-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-2xl border border-[#E2DFD3] bg-white p-1.5 shadow-xl">
          {suggestions.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => void handleChoose(entry)}
                className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#F6F4ED]"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#113C2B]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#18201C]">{entry.mainText}</p>
                  {entry.secondaryText && (
                    <p className="truncate text-xs text-[#55615B]">{entry.secondaryText}</p>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface RouteOverlayProps {
  originKey: string;
  destKey: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
}

function DeliveryRoutePolyline({
  originKey,
  destKey,
  originLat,
  originLng,
  destLat,
  destLng,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<PolylineLike[]>([]);
  const lastFailedRouteRef = useRef<string | null>(null);

  useEffect(() => {
    // Cleanup previous polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const routeCtor = (
      routesLib as unknown as {
        Route?: {
          computeRoutes: (opts: {
            origin: { lat: number; lng: number };
            destination: { lat: number; lng: number };
            travelMode: string;
            fields: string[];
          }) => Promise<RouteComputeResultLike>;
        };
      } | null
    )?.Route;

    if (!map || !routeCtor) return;

    const routeKey = `${originKey}->${destKey}`;
    if (lastFailedRouteRef.current === routeKey) return;

    let cancelled = false;
    void routeCtor
      .computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'TWO_WHEELER',
        fields: ['path', 'distanceMeters', 'durationMillis'],
      })
      .then((res: RouteComputeResultLike) => {
        if (cancelled) return;
        const primaryRoute = res.routes?.[0];
        if (!primaryRoute) return;
        lastFailedRouteRef.current = null;

        const created = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#113C2B',
            strokeOpacity: 0.85,
            strokeWeight: 4,
          },
        });
        created.forEach((p: PolylineLike) => p.setMap(map));
        polylinesRef.current = created;

        const LatLngBoundsCtor = (
          window as unknown as {
            google?: {
              maps?: {
                LatLngBounds?: new () => {
                  extend: (pos: { lat: number; lng: number }) => void;
                };
              };
            };
          }
        ).google?.maps?.LatLngBounds;
        if (LatLngBoundsCtor) {
          const bounds = new LatLngBoundsCtor();
          bounds.extend({ lat: originLat, lng: originLng });
          bounds.extend({ lat: destLat, lng: destLng });
          (
            map as unknown as {
              fitBounds?: (
                b: unknown,
                padding?: { top: number; right: number; bottom: number; left: number },
              ) => void;
            }
          ).fitBounds?.(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
        }
      })
      .catch((err: unknown) => {
        lastFailedRouteRef.current = routeKey;
        if (isQuotaLikeError(err)) {
          dispatchQuotaExceeded();
        }
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, originKey, destKey, originLat, originLng, destLat, destLng]);

  return null;
}

function MapPanController({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const coordKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, coordKey, lat, lng]);
  return null;
}

export function LocationPickerModal({
  profile,
  addresses,
  activeRestaurant,
  onClose,
  onLocationUpdated,
  onNotify,
}: LocationPickerModalProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
  const initialLat = profile.defaultLat || CITY_CENTERS[profile.city]?.lat || 12.9716;
  const initialLng = profile.defaultLng || CITY_CENTERS[profile.city]?.lng || 77.5946;

  const [lat, setLat] = useState(initialLat);
  const [lng, setLng] = useState(initialLng);
  const [addressLine, setAddressLine] = useState(profile.defaultAddressText);
  const [city, setCity] = useState(profile.city || 'Bengaluru');
  const [source, setSource] = useState<LocationSource>(profile.locationSource ?? 'map');
  const [saveLabel, setSaveLabel] = useState('');
  const [localAddresses, setLocalAddresses] = useState<AddressItem[]>(addresses);

  const [locatingGps, setLocatingGps] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [etaPreview, setEtaPreview] = useState<RouteEtaResponse | null>(null);
  const [etaLoading, setEtaLoading] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  useEffect(() => {
    setLocalAddresses(addresses);
  }, [addresses]);

  const reverseGeocode = useCallback(
    async (nextLat: number, nextLng: number, nextSource: LocationSource) => {
      setGeocoding(true);
      try {
        const res = await apiFetch<ReverseGeocodeResponse>('/api/location/reverse-geocode', {
          method: 'POST',
          body: JSON.stringify({ lat: nextLat, lng: nextLng }),
        });
        setAddressLine(res.formattedAddress);
        setCity(res.city);
        setSource(nextSource);
        if (res.quotaExceeded) {
          dispatchQuotaExceeded();
          setLocationHint('Using approximate pin address while map lookup quota resets.');
        } else {
          setLocationHint(
            res.source === 'google_geocoding'
              ? null
              : 'Pinned by coordinates. You can edit the address line before saving.',
          );
        }
      } catch {
        setAddressLine(`Pinned location (${nextLat.toFixed(5)}, ${nextLng.toFixed(5)})`);
        setSource(nextSource);
      } finally {
        setGeocoding(false);
      }
    },
    [],
  );

  // Server-side route ETA whenever delivery coordinates change and an active restaurant exists
  const restLat = activeRestaurant?.lat;
  const restLng = activeRestaurant?.lng;
  const routeKey =
    typeof restLat === 'number' && typeof restLng === 'number'
      ? `${restLat.toFixed(4)},${restLng.toFixed(4)}->${lat.toFixed(4)},${lng.toFixed(4)}`
      : '';

  useEffect(() => {
    if (!routeKey || typeof restLat !== 'number' || typeof restLng !== 'number') {
      setEtaPreview(null);
      return;
    }
    let cancelled = false;
    setEtaLoading(true);
    apiFetch<RouteEtaResponse>('/api/location/route-eta', {
      method: 'POST',
      body: JSON.stringify({
        prepMinutes: 18,
        originLat: restLat,
        originLng: restLng,
        destLat: lat,
        destLng: lng,
      }),
    })
      .then((res) => {
        if (cancelled) return;
        setEtaPreview(res);
        if (res.quotaExceeded) dispatchQuotaExceeded();
      })
      .catch(() => {
        if (!cancelled) setEtaPreview(null);
      })
      .finally(() => {
        if (!cancelled) setEtaLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [routeKey, restLat, restLng, lat, lng]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      onNotify('Geolocation is not supported by your browser.', 'error');
      return;
    }
    setLocatingGps(true);
    setLocationHint(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setLat(nextLat);
        setLng(nextLng);
        setLocatingGps(false);
        void reverseGeocode(nextLat, nextLng, 'gps');
      },
      (err) => {
        setLocatingGps(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Search an address or drag the map pin.'
            : 'Could not detect GPS location. Search manually or pick a saved address.';
        setLocationHint(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  };

  const handleConfirmLocation = async () => {
    if (addressLine.trim().length < 3) {
      onNotify('Please enter or select a valid delivery address.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{
        profile: UserProfile;
        addresses: AddressItem[];
        cart: CartState;
      }>('/api/location/select', {
        method: 'POST',
        body: JSON.stringify({
          addressLine: addressLine.trim(),
          city,
          lat,
          lng,
          source,
          saveLabel: saveLabel.trim() || undefined,
        }),
      });
      onLocationUpdated(res);
      onNotify(
        saveLabel.trim()
          ? `Saved "${saveLabel.trim()}" and updated delivery location.`
          : `Delivery location updated to ${res.profile.city}.`,
      );
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save location.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePickSaved = async (addr: AddressItem) => {
    setSaving(true);
    try {
      const res = await apiFetch<{
        profile: UserProfile;
        addresses: AddressItem[];
        cart: CartState;
      }>(`/api/addresses/${addr.id}/default`, { method: 'PATCH' });
      onLocationUpdated(res);
      onNotify(`Switched delivery address to ${addr.label}.`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to switch address.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (id: number) => {
    try {
      await apiFetch(`/api/addresses/${id}`, { method: 'DELETE' });
      setLocalAddresses((prev) => prev.filter((a) => a.id !== id));
      onNotify('Saved address removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete address.', 'error');
    }
  };

  const mapContent = (
    <div className="space-y-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          {apiKey ? (
            <PlacesAutocompleteBox
              centerLat={lat}
              centerLng={lng}
              fallbackCity={city}
              onSelectPlace={(p) => {
                setLat(p.lat);
                setLng(p.lng);
                setAddressLine(p.address);
                setCity(p.city);
                setSource('manual');
                setLocationHint(null);
              }}
            />
          ) : (
            <input
              type="text"
              value={addressLine}
              onChange={(e) => {
                setAddressLine(e.target.value);
                setSource('manual');
              }}
              placeholder="Enter delivery address..."
              className="w-full rounded-xl border border-[#E2DFD3] bg-white px-4 py-2.5 text-sm outline-none focus:border-[#113C2B]"
            />
          )}
        </div>

        <button
          type="button"
          disabled={locatingGps}
          onClick={handleUseGps}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#113C2B]/20 bg-[#E7F0EA] px-4 py-2.5 text-xs font-semibold text-[#113C2B] transition-colors hover:bg-[#D5E6DB] disabled:opacity-60"
        >
          {locatingGps ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" />
          )}
          Use current GPS
        </button>
      </div>

      {/* Explicit height container prevents 0x0 Google Map collapse */}
      {apiKey ? (
        <div className="relative h-[340px] w-full overflow-hidden rounded-2xl border border-[#E2DFD3] bg-[#EFECE2]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={{ lat: initialLat, lng: initialLng }}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            className="h-full w-full"
            onClick={(evt) => {
              const clicked = evt.detail.latLng;
              if (!clicked) return;
              setLat(clicked.lat);
              setLng(clicked.lng);
              void reverseGeocode(clicked.lat, clicked.lng, 'map');
            }}
          >
            <MapPanController lat={lat} lng={lng} />
            <AdvancedMarker
              position={{ lat, lng }}
              draggable
              title="Delivery drop-off pin (drag to adjust)"
              onDragEnd={(evt) => {
                if (!evt.latLng) return;
                const nextLat = evt.latLng.lat();
                const nextLng = evt.latLng.lng();
                setLat(nextLat);
                setLng(nextLng);
                void reverseGeocode(nextLat, nextLng, 'map');
              }}
            >
              <Pin background="#113C2B" borderColor="#84CC16" glyphColor="#84CC16" />
            </AdvancedMarker>

            {typeof restLat === 'number' && typeof restLng === 'number' && (
              <>
                <AdvancedMarker
                  position={{ lat: restLat, lng: restLng }}
                  title={activeRestaurant?.name ?? 'Restaurant'}
                >
                  <Pin background="#C2410C" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                </AdvancedMarker>
                <DeliveryRoutePolyline
                  originKey={`${restLat.toFixed(4)},${restLng.toFixed(4)}`}
                  destKey={`${lat.toFixed(4)},${lng.toFixed(4)}`}
                  originLat={restLat}
                  originLng={restLng}
                  destLat={lat}
                  destLng={lng}
                />
              </>
            )}
          </GoogleMap>

          <div className="pointer-events-none absolute top-3 left-3 rounded-full border border-[#E2DFD3] bg-white/92 px-3 py-1 text-[11px] font-medium text-[#113C2B] shadow-sm backdrop-blur-sm">
            Click map or drag pin to refine drop-off
          </div>

          {geocoding && (
            <div className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#0B2A1E]/90 px-3 py-1 text-[11px] font-medium text-white shadow-sm">
              <Loader2 className="h-3 w-3 animate-spin text-[#84CC16]" />
              Looking up address...
            </div>
          )}
        </div>
      ) : (
        <div className="flex h-40 flex-col items-center justify-center rounded-2xl border border-dashed border-[#E2DFD3] bg-[#EFECE2]/60 px-6 text-center">
          <MapPin className="h-6 w-6 text-[#113C2B]" />
          <p className="mt-2 text-sm font-medium text-[#18201C]">Interactive map key unavailable</p>
          <p className="mt-1 text-xs text-[#55615B]">
            Use GPS detection, edit your address below, or pick a saved location.
          </p>
        </div>
      )}

      {locationHint && (
        <p className="rounded-xl border border-[#C2410C]/20 bg-[#FFF2EB] px-3 py-2 text-xs text-[#9A3412]">
          {locationHint}
        </p>
      )}

      {/* Active Restaurant Route ETA Summary */}
      {activeRestaurant && (etaLoading || etaPreview) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#113C2B]/15 bg-[#E7F0EA] px-4 py-3 text-xs text-[#113C2B]">
          <div className="flex items-center gap-2">
            <RouteIcon className="h-4 w-4 shrink-0" />
            <span>
              From <strong>{activeRestaurant.name}</strong>
              {etaPreview
                ? ` · ${etaPreview.distanceKm} km (${etaPreview.source === 'google_routes' ? 'traffic-aware route' : 'estimated distance'})`
                : ''}
            </span>
          </div>
          {etaLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            etaPreview && (
              <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums">
                <Clock className="h-3.5 w-3.5" />
                ~{etaPreview.etaMinutes} min ETA
              </span>
            )
          )}
        </div>
      )}

      {/* Address confirmation fields */}
      <div className="grid gap-3 rounded-2xl border border-[#E2DFD3] bg-white p-4 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label className="mb-1 block text-[11px] font-medium text-[#55615B]">
            Delivery address line
          </label>
          <input
            type="text"
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2 text-sm text-[#18201C] outline-none focus:border-[#113C2B] focus:bg-white"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="mb-1 block text-[11px] font-medium text-[#55615B]">Service city</label>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2 text-sm text-[#18201C] outline-none focus:border-[#113C2B]"
          >
            {SUPPORTED_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-7">
          <label className="mb-1 block text-[11px] font-medium text-[#55615B]">
            Save to addresses as (optional)
          </label>
          <input
            type="text"
            value={saveLabel}
            onChange={(e) => setSaveLabel(e.target.value)}
            placeholder="e.g. Home, Office, Gym"
            className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3 py-2 text-xs text-[#18201C] outline-none focus:border-[#113C2B] focus:bg-white"
          />
        </div>
        <div className="flex items-end sm:col-span-5">
          <button
            type="button"
            disabled={saving || geocoding}
            onClick={() => void handleConfirmLocation()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 text-[#84CC16]" />}
            Confirm location
          </button>
        </div>
        <p className="font-mono text-[11px] text-[#55615B] tabular-nums sm:col-span-12">
          Coordinates: {lat.toFixed(5)}, {lng.toFixed(5)} · Source: {source}
        </p>
      </div>

      {/* Saved Addresses */}
      {localAddresses.length > 0 && (
        <div className="rounded-2xl border border-[#E2DFD3] bg-white p-4">
          <p className="mb-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#113C2B]">
            <Bookmark className="h-3.5 w-3.5" />
            Saved delivery addresses
          </p>
          <div className="divide-y divide-[#E2DFD3]">
            {localAddresses.map((addr) => (
              <div key={addr.id} className="flex items-center justify-between gap-3 py-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handlePickSaved(addr)}
                  className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                >
                  <p className="text-sm font-semibold text-[#18201C]">
                    {addr.label}{' '}
                    {addr.isDefault && (
                      <span className="text-xs font-normal text-[#113C2B]">· Active</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-[#55615B]">
                    {addr.addressLine}, {addr.city}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSaved(addr.id)}
                  aria-label={`Delete ${addr.label}`}
                  className="rounded-full p-1.5 text-[#55615B] transition-colors hover:bg-[#FFF2EB] hover:text-[#C2410C]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0B2A1E]/55 px-4 py-6 backdrop-blur-[3px]"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ duration: 0.22, ease: EASE_SETTLE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-3xl border border-[#E2DFD3] bg-[#F6F4ED] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2DFD3] bg-white px-6 py-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#113C2B]">
              Delivery location
            </h2>
            <p className="mt-0.5 text-xs text-[#55615B]">
              Search an address, detect GPS, or pin your exact drop-off for accurate ETAs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location picker"
            className="rounded-full p-2 text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#113C2B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {apiKey ? (
            <APIProvider
              apiKey={apiKey}
              language="en"
              region="IN"
              libraries={['marker', 'places', 'routes']}
            >
              {mapContent}
            </APIProvider>
          ) : (
            mapContent
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
