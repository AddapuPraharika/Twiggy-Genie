import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Star,
  ThumbsUp,
  ThumbsDown,
  Flag,
  Sparkles,
  ShieldCheck,
  Camera,
  MessageSquare,
  Filter,
  CheckCircle2,
  Clock,
  ChevronDown,
  Award,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { getRestaurantImageUrl } from '../lib/foodImages.ts';
import { FoodImage } from './FoodImage.tsx';
import type {
  CustomerReview,
  OrderRecord,
  RestaurantItem,
  ReviewIntelligenceSummary,
  UserAccount,
} from '../types.ts';
import { WriteReviewModal } from './WriteReviewModal.tsx';

interface RestaurantReviewsModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurant: RestaurantItem;
  initialDishId?: string;
  initialDishName?: string;
  user: UserAccount | null;
  orders: OrderRecord[];
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

export function RestaurantReviewsModal({
  isOpen,
  onClose,
  restaurant,
  initialDishId,
  initialDishName,
  user,
  orders,
  onNotify,
}: RestaurantReviewsModalProps) {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [summary, setSummary] = useState<ReviewIntelligenceSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'newest' | 'highest_rated' | 'lowest_rated'>('newest');
  const [writeModalOpen, setWriteModalOpen] = useState<boolean>(false);
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState<string>('');

  // Find eligible completed orders for this restaurant
  const eligibleOrders = orders.filter(
    (o) => o.restaurantId === restaurant.id && o.status !== 'CANCELLED',
  );

  const fetchReviews = async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams();
      queryParams.set('restaurantId', restaurant.id);
      if (initialDishId) queryParams.set('dishId', initialDishId);
      if (starFilter) queryParams.set('starRating', String(starFilter));
      if (sortBy) queryParams.set('sortBy', sortBy);

      const [revRes, sumRes] = await Promise.all([
        apiFetch<{ reviews: CustomerReview[] }>(`/api/reviews?${queryParams.toString()}`),
        apiFetch<ReviewIntelligenceSummary>(`/api/reviews/restaurant/${restaurant.id}/summary`),
      ]);

      setReviews(revRes.reviews);
      setSummary(sumRes);
    } catch (err) {
      console.warn('Failed to load reviews:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchReviews();
    }
  }, [isOpen, restaurant.id, initialDishId, starFilter, sortBy]);

  const handleVote = async (reviewId: number, voteType: 'helpful' | 'not_helpful') => {
    if (!user) {
      onNotify('Please sign in to vote on reviews.', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ userVote: 'helpful' | 'not_helpful' | null }>(
        `/api/reviews/${reviewId}/vote`,
        {
          method: 'POST',
          body: JSON.stringify({ voteType }),
        },
      );

      setReviews((prev) =>
        prev.map((r) => {
          if (r.id !== reviewId) return r;
          const oldVote = r.userVote;
          let hCount = r.helpfulCount;
          let nhCount = r.notHelpfulCount;

          if (oldVote === 'helpful') hCount = Math.max(0, hCount - 1);
          if (oldVote === 'not_helpful') nhCount = Math.max(0, nhCount - 1);

          if (res.userVote === 'helpful') hCount += 1;
          if (res.userVote === 'not_helpful') nhCount += 1;

          return { ...r, userVote: res.userVote, helpfulCount: hCount, notHelpfulCount: nhCount };
        }),
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Vote failed.', 'error');
    }
  };

  const handleReport = async (reviewId: number) => {
    if (!reportReason.trim()) {
      onNotify('Please provide a reason for reporting.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/reviews/${reviewId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason.trim() }),
      });
      onNotify('Review has been reported to moderators.', 'ok');
      setReportingId(null);
      setReportReason('');
      setReviews((prev) =>
        prev.map((r) => (r.id === reviewId ? { ...r, isReported: true } : r)),
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Report failed.', 'error');
    }
  };

  if (!isOpen) return null;

  const totalReviews = summary?.totalReviews ?? reviews.length;
  const avgRating = summary?.averageRating ?? restaurant.rating;
  const breakdown = summary?.ratingBreakdown ?? { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-[#0B2A1E]/80 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 16 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#E2DFD3] bg-[#FDFBF7] shadow-2xl"
        >
          {/* Header Banner */}
          <div className="relative border-b border-[#E2DFD3] bg-white p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <FoodImage
                  src={getRestaurantImageUrl(
                    restaurant.id,
                    restaurant.cuisine,
                    restaurant.imageUrl,
                  )}
                  alt={restaurant.name}
                  fallbackCategory={restaurant.cuisine}
                  eager
                  className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-sm"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl font-bold tracking-tight text-[#145C3D] sm:text-2xl">
                      {restaurant.name}
                    </h2>
                    <span className="rounded-full bg-[#145C3D]/10 px-2 py-0.5 text-[10px] font-semibold text-[#145C3D]">
                      {restaurant.cuisine}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#55615B]">
                    {restaurant.city} · {restaurant.openHours} · Verified Customer Dining Feed
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      onNotify('Please sign in to write a review.', 'error');
                      return;
                    }
                    if (eligibleOrders.length === 0) {
                      onNotify(
                        'Verified buyer rule: Order from this restaurant first to submit an authentic review!',
                        'error',
                      );
                      return;
                    }
                    setWriteModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#145C3D] px-4 py-2 text-xs font-bold text-[#A8D96C] transition-colors hover:bg-[#0D3825]"
                >
                  <Star className="h-3.5 w-3.5 fill-[#FF914D] text-[#FF914D]" />
                  <span>Write a Review</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-[#E2DFD3] bg-white p-2 text-[#55615B] hover:bg-[#EFECE2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {/* Top Score & Distribution Overview */}
            <div className="grid gap-5 md:grid-cols-12">
              {/* Average Rating Score Box */}
              <div className="flex flex-col items-center justify-center rounded-3xl border border-[#E2DFD3] bg-white p-5 text-center md:col-span-4">
                <span className="font-display text-5xl font-extrabold tracking-tight text-[#145C3D]">
                  {avgRating.toFixed(1)}
                </span>
                <div className="mt-2 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`h-4 w-4 ${
                        s <= Math.round(avgRating)
                          ? 'fill-[#FF914D] text-[#FF914D]'
                          : 'text-[#E2DFD3]'
                      }`}
                    />
                  ))}
                </div>
                <span className="mt-1 text-xs text-[#55615B]">
                  Based on {totalReviews} verified dining review{totalReviews === 1 ? '' : 's'}
                </span>
                {summary && (
                  <div className="mt-3 flex items-center gap-3 border-t border-[#F2EFE8] pt-2 text-[11px] font-mono">
                    <span className="text-[#145C3D]">
                      Food: <strong className="font-bold">{summary.foodRatingAverage.toFixed(1)}★</strong>
                    </span>
                    <span className="text-[#55615B]">·</span>
                    <span className="text-[#145C3D]">
                      Delivery: <strong className="font-bold">{summary.deliveryRatingAverage.toFixed(1)}★</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* 5-Star Distribution Bars */}
              <div className="flex flex-col justify-center rounded-3xl border border-[#E2DFD3] bg-white p-5 md:col-span-8">
                <span className="text-xs font-semibold text-[#18201C] mb-2">Rating Distribution</span>
                <div className="space-y-1.5">
                  {([5, 4, 3, 2, 1] as const).map((star) => {
                    const count = breakdown[star] || 0;
                    const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                    return (
                      <div
                        key={star}
                        onClick={() => setStarFilter((prev) => (prev === star ? null : star))}
                        className={`group flex items-center gap-2.5 text-xs cursor-pointer rounded-lg px-1.5 py-0.5 transition-colors ${
                          starFilter === star ? 'bg-[#145C3D]/10 font-bold' : 'hover:bg-[#F6F4ED]'
                        }`}
                      >
                        <span className="w-7 font-mono font-semibold text-[#55615B]">{star}★</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE2]">
                          <div
                            className="h-full rounded-full bg-[#FF914D] transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono text-[11px] text-[#55615B]">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* AI Review Intelligence Dashboard Card */}
            {summary && (
              <div className="relative overflow-hidden rounded-3xl border border-[#A8D96C]/40 bg-gradient-to-br from-[#145C3D]/8 via-white to-[#FF914D]/8 p-5 sm:p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD3] pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#145C3D] text-[#A8D96C]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-bold text-[#145C3D]">
                        Genie AI Review Intelligence
                      </h3>
                      <p className="text-[11px] text-[#55615B]">
                        Synthesized from {totalReviews} genuine customer reviews &amp; order data
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#145C3D] px-3 py-1 font-mono text-xs font-bold text-[#A8D96C]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#FF914D]" />
                    {summary.sentimentPercentage}% {summary.sentimentLabel} Sentiment
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-[#18201C] sm:text-sm">
                  {summary.summary}
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {/* Most Appreciated */}
                  <div className="rounded-2xl border border-[#E2DFD3] bg-white/90 p-3.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#145C3D]">
                      ✓ Most Appreciated Qualities
                    </span>
                    <ul className="mt-2 space-y-1 text-xs text-[#33403A]">
                      {summary.mostAppreciated.map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="text-[#FF914D]">•</span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Food Quality & Delivery Insights */}
                  <div className="rounded-2xl border border-[#E2DFD3] bg-white/90 p-3.5 space-y-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#145C3D]">
                        🍲 Food Quality Insight
                      </span>
                      <p className="mt-1 text-xs text-[#33403A]">{summary.foodQualityInsights}</p>
                    </div>
                    <div className="border-t border-[#F2EFE8] pt-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#145C3D]">
                        🛵 Delivery Experience
                      </span>
                      <p className="mt-1 text-xs text-[#33403A]">{summary.deliveryInsights}</p>
                    </div>
                  </div>
                </div>

                {summary.recommendedDishes.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 text-xs">
                    <span className="font-semibold text-[#145C3D]">Highly Recommended Dishes:</span>
                    {summary.recommendedDishes.map((dish) => (
                      <span
                        key={dish}
                        className="rounded-full bg-[#145C3D]/10 px-2.5 py-0.5 font-medium text-[#145C3D]"
                      >
                        {dish}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Filter and Sort Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DFD3] pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStarFilter(null)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    starFilter === null
                      ? 'bg-[#145C3D] text-[#A8D96C]'
                      : 'border border-[#E2DFD3] bg-white text-[#55615B] hover:bg-[#EFECE2]'
                  }`}
                >
                  All Stars ({totalReviews})
                </button>
                {[5, 4, 3, 2, 1].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStarFilter(s)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      starFilter === s
                        ? 'bg-[#145C3D] text-[#A8D96C]'
                        : 'border border-[#E2DFD3] bg-white text-[#55615B] hover:bg-[#EFECE2]'
                    }`}
                  >
                    {s}★ ({breakdown[s as 1 | 2 | 3 | 4 | 5]})
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#55615B]">Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="rounded-full border border-[#E2DFD3] bg-white px-3 py-1 font-medium text-[#18201C] outline-none"
                >
                  <option value="newest">Newest First</option>
                  <option value="highest_rated">Highest Rated</option>
                  <option value="lowest_rated">Lowest Rated</option>
                </select>
              </div>
            </div>

            {/* Reviews Feed */}
            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-32 animate-pulse rounded-2xl bg-[#EFECE2]" />
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="rounded-3xl border border-[#E2DFD3] bg-white p-12 text-center">
                <MessageSquare className="mx-auto h-10 w-10 text-[#145C3D]/30" />
                <h3 className="font-display mt-3 text-lg font-bold text-[#18201C]">
                  No reviews match this filter
                </h3>
                <p className="mx-auto mt-1 max-w-sm text-xs text-[#55615B]">
                  Be the first to share your thoughts on this dish or restaurant.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-3xl border border-[#E2DFD3] bg-white p-5 transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-[#18201C]">
                            {rev.userName}
                          </span>
                          {rev.verifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#145C3D]/10 px-2 py-0.5 text-[10px] font-semibold text-[#145C3D]">
                              <ShieldCheck className="h-3 w-3 text-[#145C3D]" />
                              Verified Order
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-[#55615B]">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`h-3.5 w-3.5 ${
                                  s <= rev.rating
                                    ? 'fill-[#FF914D] text-[#FF914D]'
                                    : 'text-[#E2DFD3]'
                                }`}
                              />
                            ))}
                          </div>
                          <span>·</span>
                          <span>{new Date(rev.createdAt).toLocaleDateString()}</span>
                          {rev.dishName && (
                            <>
                              <span>·</span>
                              <span className="font-medium text-[#145C3D]">{rev.dishName}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Sub-ratings */}
                      <div className="text-right text-[11px] font-mono text-[#55615B] hidden sm:block">
                        <span>Food: {rev.foodRating}★</span> · <span>Delivery: {rev.deliveryRating}★</span>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#18201C] sm:text-sm">
                      {rev.reviewText}
                    </p>

                    {/* Customer Photo */}
                    {rev.imageUrl && (
                      <div className="mt-3">
                        <FoodImage
                          src={rev.imageUrl}
                          alt="Customer food photograph"
                          fallbackCategory={restaurant.cuisine}
                          dishName={rev.dishName ?? undefined}
                          onClick={() => setExpandedImage(rev.imageUrl)}
                          className="h-28 w-44 cursor-pointer rounded-2xl object-cover transition-transform hover:scale-105"
                        />
                      </div>
                    )}

                    {/* Owner Response */}
                    {rev.ownerResponse && (
                      <div className="mt-3.5 rounded-2xl border border-[#145C3D]/15 bg-[#F4F9F6] p-3 text-xs">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#145C3D]">
                          <span>Response from {restaurant.name}</span>
                          {rev.ownerResponseAt && (
                            <span className="font-normal text-[#55615B]">
                              {new Date(rev.ownerResponseAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[#33403A]">{rev.ownerResponse}</p>
                      </div>
                    )}

                    {/* Footer Actions: Helpful / Not Helpful / Report */}
                    <div className="mt-4 flex items-center justify-between border-t border-[#F2EFE8] pt-3 text-xs text-[#55615B]">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleVote(rev.id, 'helpful')}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${
                            rev.userVote === 'helpful'
                              ? 'bg-[#145C3D]/10 font-bold text-[#145C3D]'
                              : 'hover:bg-[#F6F4ED]'
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          <span>Helpful ({rev.helpfulCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleVote(rev.id, 'not_helpful')}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${
                            rev.userVote === 'not_helpful'
                              ? 'bg-[#FF914D]/15 font-bold text-[#EA580C]'
                              : 'hover:bg-[#F6F4ED]'
                          }`}
                        >
                          <ThumbsDown className="h-3.5 w-3.5" />
                          <span>Not helpful ({rev.notHelpfulCount})</span>
                        </button>
                      </div>

                      {reportingId === rev.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Reason..."
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            className="rounded-lg border border-[#E2DFD3] px-2 py-0.5 text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReport(rev.id)}
                            className="rounded-md bg-[#C2410C] px-2 py-0.5 text-xs font-semibold text-white"
                          >
                            Send
                          </button>
                          <button
                            type="button"
                            onClick={() => setReportingId(null)}
                            className="text-xs text-[#55615B]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : rev.isReported ? (
                        <span className="text-[11px] text-[#C2410C]">Reported</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReportingId(rev.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#8C9590] hover:text-[#C2410C]"
                        >
                          <Flag className="h-3 w-3" />
                          <span>Report</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* Expanded Photo Lightbox */}
      {expandedImage && (
        <div
          onClick={() => setExpandedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-3xl">
            <img src={expandedImage} alt="Expanded food" className="max-h-[85vh] object-contain" />
            <button
              type="button"
              onClick={() => setExpandedImage(null)}
              className="absolute top-3 right-3 rounded-full bg-black/60 p-2 text-white hover:bg-black"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Write Review Modal */}
      <WriteReviewModal
        isOpen={writeModalOpen}
        onClose={() => setWriteModalOpen(false)}
        eligibleOrders={eligibleOrders}
        preselectedRestaurantId={restaurant.id}
        preselectedRestaurantName={restaurant.name}
        preselectedDishId={initialDishId}
        preselectedDishName={initialDishName}
        onReviewSubmitted={(newRev) => {
          setReviews((prev) => [newRev, ...prev]);
          void fetchReviews();
        }}
        onNotify={onNotify}
      />
    </AnimatePresence>
  );
}
