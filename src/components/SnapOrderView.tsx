import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Upload,
  Sparkles,
  Star,
  Clock,
  MapPin,
  Flame,
  Plus,
  ShieldAlert,
  RotateCcw,
  Heart,
  Check,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { getDishImageUrl } from '../lib/foodImages.ts';
import { EASE_SETTLE, SPRING_SNAPPY } from '../lib/motion.ts';
import { FoodImage } from './FoodImage.tsx';
import type { CartState, SnapRecognitionResult, UserProfile } from '../types.ts';

interface SnapOrderViewProps {
  profile: UserProfile;
  savedDishIds?: string[];
  onToggleWishlistDish?: (dishId: string) => Promise<void>;
  onCartUpdated: (cart: CartState) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

type MatchSort = 'match' | 'price' | 'rating' | 'eta';

async function fileToOptimizedBase64(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  const fallbackMime = allowed.includes(file.type) ? file.type : 'image/jpeg';

  // Read original data URL
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Compress large camera photos cleanly on a canvas so uploads stay well below 4 MB
  if (file.size <= 2.4 * 1024 * 1024 && allowed.includes(file.type)) {
    const base64 = dataUrl.split(',')[1] || '';
    return { base64, mimeType: fallbackMime, previewUrl: dataUrl };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Browser canvas unavailable for image resizing.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.84);
      resolve({
        base64: jpegUrl.split(',')[1] || '',
        mimeType: 'image/jpeg',
        previewUrl: jpegUrl,
      });
    };
    img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
    img.src = dataUrl;
  });
}

export function SnapOrderView({
  profile,
  savedDishIds = [],
  onToggleWishlistDish,
  onCartUpdated,
  onNotify,
}: SnapOrderViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [note, setNote] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<SnapRecognitionResult | null>(null);
  const [sortBy, setSortBy] = useState<MatchSort>('match');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please select a JPEG, PNG, or WebP food photo.', 'error');
      return;
    }
    try {
      const prepared = await fileToOptimizedBase64(file);
      setPreviewUrl(prepared.previewUrl);
      setImageBase64(prepared.base64);
      setMimeType(prepared.mimeType);
      setResult(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to process image.', 'error');
    }
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFile(e.target.files?.[0]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    void handleFile(e.dataTransfer.files?.[0]);
  };

  const handleAnalyze = async () => {
    if (!imageBase64) {
      onNotify('Upload a food photo first.', 'error');
      return;
    }
    setAnalyzing(true);
    try {
      const data = await apiFetch<SnapRecognitionResult>('/api/snap/analyze', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64,
          mimeType,
          note: note.trim() || undefined,
        }),
      });
      setResult(data);
      onNotify(`Identified "${data.identified.dishName}" with ${data.matches.length} nearby matches.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to analyze food photo.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddMatch = async (dishId: string, dishName: string) => {
    setAddingId(dishId);
    try {
      const cart = await apiFetch<CartState>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ dishId, quantity: 1, keepOtherRestaurantCarts: true }),
      });
      onCartUpdated(cart);
      setJustAddedId(dishId);
      setTimeout(() => {
        setJustAddedId((prev) => (prev === dishId ? null : prev));
      }, 1400);
      onNotify(`Added ${dishName} to your bag.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Blocked by safety guardrail.', 'error');
    } finally {
      setAddingId(null);
    }
  };

  const reset = () => {
    setPreviewUrl(null);
    setImageBase64('');
    setResult(null);
    setNote('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const sortedMatches = result
    ? [...result.matches].sort((a, b) => {
        if (sortBy === 'price') return a.price - b.price;
        if (sortBy === 'rating') return b.dishRating - a.dishRating || b.restaurantRating - a.restaurantRating;
        if (sortBy === 'eta') return a.etaMinutes - b.etaMinutes;
        return b.matchScore - a.matchScore;
      })
    : [];

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-medium tracking-wider text-[#113C2B] uppercase">
            Vision Dish Match
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-[#113C2B]">
            Snap &amp; Order
          </h1>
          <p className="mt-1 text-sm text-[#55615B]">
            Upload any dish photo. Genie identifies it and compares matching kitchens near {profile.city}.
          </p>
        </div>
        {previewUrl && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 self-start rounded-full border border-[#E2DFD3] bg-white px-4 py-2 text-xs font-medium text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#113C2B]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New photo
          </button>
        )}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Upload & controls */}
        <div className="lg:col-span-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`group relative flex min-h-[300px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed p-6 text-center transition-all ${
              dragActive
                ? 'border-[#113C2B] bg-[#E8EFE9]'
                : 'border-[#D5D1C3] bg-white hover:border-[#113C2B]/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onInputChange}
              className="hidden"
            />
            {previewUrl ? (
              <div className="relative h-full w-full">
                <img
                  src={previewUrl}
                  alt="Uploaded dish preview"
                  className="max-h-[320px] w-full rounded-2xl object-cover"
                />
                <span className="absolute right-3 bottom-3 rounded-full bg-[#0B2A1E]/85 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                  Click to replace
                </span>
              </div>
            ) : (
              <div className="space-y-3 py-8">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#113C2B] text-[#84CC16] transition-transform duration-200 group-hover:scale-105">
                  <Camera className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-[#18201C]">
                    Drop a food photo here
                  </p>
                  <p className="mt-1 text-xs text-[#55615B]">
                    JPEG, PNG, or WebP up to 4 MB · or click to browse / take a photo
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-[#F6F4ED] px-4 py-1.5 text-xs font-medium text-[#113C2B]">
                  <Upload className="h-3.5 w-3.5" />
                  Choose photograph
                </span>
              </div>
            )}
          </div>

          <div className="mt-4 rounded-2xl border border-[#E2DFD3] bg-white p-4">
            <label className="block text-xs font-semibold text-[#18201C]">
              Optional hint (spice, style, or craving)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder="e.g., extra spicy Hyderabadi style, veg only..."
              className="mt-2 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-[#113C2B] focus:bg-white"
            />
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              disabled={!imageBase64 || analyzing}
              onClick={() => void handleAnalyze()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-[#84CC16]" />
              {analyzing ? 'Identifying dish & comparing menus...' : 'Identify Dish & Compare Nearby'}
            </motion.button>
          </div>
        </div>

        {/* Recognition result & nearby comparison */}
        <div className="lg:col-span-7">
          {!result && !analyzing && (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-3xl border border-[#E2DFD3] bg-white p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFECE2] text-[#113C2B]">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="font-display mt-4 text-xl font-semibold text-[#18201C]">
                Spot a dish, order it locally
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[#55615B]">
                Upload a screenshot or restaurant photo. Twiggy Genie reads the dish, checks dietary
                safety against your <strong className="capitalize text-[#113C2B]">{profile.diet}</strong>{' '}
                profile, and ranks matching kitchens by price, rating, and ETA.
              </p>
            </div>
          )}

          {analyzing && (
            <div className="space-y-4">
              <div className="h-40 animate-pulse rounded-3xl border border-[#E2DFD3] bg-[#EFECE2]" />
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-24 animate-pulse rounded-2xl border border-[#E2DFD3] bg-white"
                />
              ))}
            </div>
          )}

          {result && !analyzing && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_SETTLE }}
              className="space-y-5"
            >
              {/* Identified dish card */}
              <div className="overflow-hidden rounded-3xl bg-[#0B2A1E] p-6 text-white shadow-lg">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <FoodImage
                      src={getDishImageUrl(
                        result.identified.dishName,
                        result.identified.dietGuess,
                        result.identified.cuisineGuess,
                        result.identified.imageUrl,
                      )}
                      alt={result.identified.dishName}
                      fallbackCategory={result.identified.cuisineGuess}
                      dishName={result.identified.dishName}
                      eager
                      className="h-16 w-16 shrink-0 rounded-2xl border border-white/20 object-cover"
                    />
                    <div>
                      <p className="font-mono text-xs text-[#84CC16] uppercase tracking-wider">
                        {result.identified.cuisineGuess} · {result.identified.category}
                      </p>
                      <h2 className="font-display mt-1 text-2xl font-semibold">
                        {result.identified.dishName}
                      </h2>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-xs text-[#C6D5CC]">Confidence</p>
                    <p className="text-xl font-semibold text-[#84CC16]">
                      {Math.round(result.identified.confidence * 100)}%
                    </p>
                  </div>
                </div>
                {result.identified.description && (
                  <p className="mt-3 text-sm text-[#DDE7E1]">{result.identified.description}</p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs text-[#C6D5CC]">
                  <span className="capitalize">Diet guess: {result.identified.dietGuess}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Flame className="h-3.5 w-3.5 text-[#84CC16]" />
                    Spice {result.identified.spiceEstimate}/5
                  </span>
                  {result.identified.searchKeywords.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        Keywords: {result.identified.searchKeywords.slice(0, 5).join(', ')}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Sort controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-[#18201C] tabular-nums">
                  {sortedMatches.length} comparable dishes from live kitchens
                </p>
                <div className="flex items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-white p-1">
                  {(
                    [
                      ['match', 'Best match'],
                      ['price', 'Price'],
                      ['rating', 'Rating'],
                      ['eta', 'Fastest'],
                    ] as Array<[MatchSort, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSortBy(id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        sortBy === id
                          ? 'bg-[#113C2B] text-white'
                          : 'text-[#55615B] hover:text-[#113C2B]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {sortedMatches.length === 0 ? (
                <div className="rounded-2xl border border-[#E2DFD3] bg-white p-8 text-center">
                  <p className="font-display text-lg font-semibold text-[#18201C]">
                    No close menu matches found
                  </p>
                  <p className="mt-1 text-sm text-[#55615B]">
                    Try adding a short dish keyword hint and analyzing again.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sortedMatches.map((m) => (
                    <motion.div
                      key={m.dishId}
                      layout
                      transition={SPRING_SNAPPY}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E2DFD3] bg-white p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <FoodImage
                          src={getDishImageUrl(m.dishName, m.vegType, m.cuisine, m.imageUrl)}
                          alt={m.dishName}
                          fallbackCategory={m.cuisine}
                          dishName={m.dishName}
                          className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-sm"
                        />
                        <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full ${
                              m.vegType === 'veg'
                                ? 'bg-[#113C2B]'
                                : m.vegType === 'egg'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#C2410C]'
                            }`}
                          />
                          <h3 className="text-sm font-semibold text-[#18201C]">{m.dishName}</h3>
                          <span className="font-mono text-[11px] font-medium text-[#113C2B] tabular-nums">
                            {m.matchScore}% match
                          </span>
                          {!m.restaurantIsOpen && (
                            <span className="font-mono text-[11px] font-semibold text-[#C2410C]">
                              Closed
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#55615B]">
                          {m.restaurantName} · {m.cuisine} · {m.restaurantCity}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-[#55615B] tabular-nums">
                          <span className="font-semibold text-[#18201C]">₹{m.price}</span>
                          <span className="inline-flex items-center gap-0.5 text-[#113C2B]">
                            <Star className="h-3 w-3 fill-[#113C2B] text-[#113C2B]" />
                            {m.dishRating.toFixed(1)}
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-3 w-3" />
                            {m.etaMinutes} min
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="h-3 w-3" />
                            {m.distanceKm} km
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-[#C2410C]" />
                            {m.spiceLevel}/5
                          </span>
                        </div>
                        {!m.safeForUser && m.blockedReason && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs text-[#9A3412]">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>{m.blockedReason}</span>
                          </p>
                        )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {onToggleWishlistDish && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.85 }}
                            onClick={() => void onToggleWishlistDish(m.dishId)}
                            aria-label={
                              savedDishIds.includes(m.dishId)
                                ? `Remove ${m.dishName} from wishlist`
                                : `Save ${m.dishName} to wishlist`
                            }
                            className="rounded-full border border-[#E2DFD3] bg-[#F6F4ED] p-2 transition-colors hover:bg-[#FFF2EB]"
                          >
                            <Heart
                              className={`h-3.5 w-3.5 ${
                                savedDishIds.includes(m.dishId)
                                  ? 'fill-[#C2410C] text-[#C2410C]'
                                  : 'text-[#55615B]'
                              }`}
                            />
                          </motion.button>
                        )}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          disabled={addingId === m.dishId || !m.restaurantIsOpen || !m.safeForUser}
                          onClick={() => void handleAddMatch(m.dishId, m.dishName)}
                          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                            justAddedId === m.dishId
                              ? 'bg-[#84CC16] text-[#0B2A1E]'
                              : m.restaurantIsOpen && m.safeForUser
                                ? 'bg-[#113C2B] text-white hover:bg-[#1B543D]'
                                : 'cursor-not-allowed border border-[#E2DFD3] bg-[#F6F4ED] text-[#8C9590]'
                          }`}
                        >
                          {justAddedId === m.dishId ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Added
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              {addingId === m.dishId ? 'Adding...' : m.restaurantIsOpen ? 'Add' : 'Closed'}
                            </>
                          )}
                        </motion.button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
