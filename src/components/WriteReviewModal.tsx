import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Star,
  Camera,
  Upload,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { CustomerReview, OrderRecord } from '../types.ts';

interface WriteReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  eligibleOrders: OrderRecord[];
  preselectedOrderId?: string;
  preselectedRestaurantId?: string;
  preselectedRestaurantName?: string;
  preselectedDishId?: string;
  preselectedDishName?: string;
  onReviewSubmitted: (review: CustomerReview) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

export function WriteReviewModal({
  isOpen,
  onClose,
  eligibleOrders,
  preselectedOrderId,
  preselectedRestaurantId,
  preselectedRestaurantName,
  preselectedDishId,
  preselectedDishName,
  onReviewSubmitted,
  onNotify,
}: WriteReviewModalProps) {
  const [selectedOrderId, setSelectedOrderId] = useState<string>(preselectedOrderId || (eligibleOrders[0]?.id ?? ''));
  const [selectedDishId, setSelectedDishId] = useState<string>(preselectedDishId || '');
  const [rating, setRating] = useState<number>(5);
  const [foodRating, setFoodRating] = useState<number>(5);
  const [deliveryRating, setDeliveryRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState<string>('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Active selected order
  const activeOrder = eligibleOrders.find((o) => o.id === selectedOrderId) || eligibleOrders[0];
  const targetRestaurantId = preselectedRestaurantId || activeOrder?.restaurantId || '';
  const targetRestaurantName = preselectedRestaurantName || activeOrder?.restaurantName || 'Restaurant';

  const handleImageFile = (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onNotify('Photo size must be under 4MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId) {
      onNotify('Please select an eligible completed order to review.', 'error');
      return;
    }
    if (reviewText.trim().length < 5) {
      onNotify('Please write at least a few words describing your dining experience.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        orderId: selectedOrderId,
        restaurantId: targetRestaurantId,
        dishId: selectedDishId || undefined,
        rating,
        foodRating,
        deliveryRating,
        reviewText: reviewText.trim(),
        imageUrl: imagePreview || undefined,
      };

      const result = await apiFetch<CustomerReview>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      onReviewSubmitted(result);
      onNotify('Your verified dining review has been posted!', 'ok');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to post review.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-[#0B2A1E]/75 backdrop-blur-sm"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#E2DFD3] bg-[#FDFBF7] p-6 shadow-2xl sm:p-7"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#E2DFD3] pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#145C3D]/10 px-3 py-1 text-xs font-semibold text-[#145C3D]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#145C3D]" />
                <span>Verified Buyer Review</span>
              </div>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#145C3D]">
                Rate &amp; Review
              </h2>
              <p className="mt-0.5 text-xs text-[#55615B]">
                {targetRestaurantName} {preselectedDishName ? `· ${preselectedDishName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#E2DFD3] bg-white p-2 text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#145C3D]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* Order Selection if multiple eligible orders */}
            {eligibleOrders.length > 1 && !preselectedOrderId && (
              <div>
                <label className="block text-xs font-semibold text-[#18201C] mb-1.5">
                  Select Completed Order
                </label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => {
                    setSelectedOrderId(e.target.value);
                    setSelectedDishId('');
                  }}
                  className="w-full rounded-2xl border border-[#E2DFD3] bg-white px-3.5 py-2.5 text-xs font-medium text-[#18201C] outline-none focus:border-[#145C3D]"
                >
                  {eligibleOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.restaurantName} · Order #{o.id.slice(0, 10)} (₹{o.total})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Dish selector for this order */}
            {activeOrder && activeOrder.items.length > 0 && !preselectedDishId && (
              <div>
                <label className="block text-xs font-semibold text-[#18201C] mb-1.5">
                  Review Specific Dish (Optional)
                </label>
                <select
                  value={selectedDishId}
                  onChange={(e) => setSelectedDishId(e.target.value)}
                  className="w-full rounded-2xl border border-[#E2DFD3] bg-white px-3.5 py-2.5 text-xs font-medium text-[#18201C] outline-none focus:border-[#145C3D]"
                >
                  <option value="">Overall Restaurant &amp; Order</option>
                  {activeOrder.items.map((i) => (
                    <option key={i.dishId} value={i.dishId}>
                      {i.name} (₹{i.unitPrice})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Star Ratings Grid */}
            <div className="rounded-2xl border border-[#E2DFD3] bg-white p-4 space-y-4">
              {/* Overall Rating */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#18201C]">Overall Experience</span>
                  <span className="font-mono font-bold text-[#FF914D]">{rating} / 5 Stars</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className="p-1 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`h-7 w-7 transition-colors ${
                          star <= rating
                            ? 'fill-[#FF914D] text-[#FF914D]'
                            : 'text-[#E2DFD3] hover:text-[#FF914D]/40'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Food Quality Rating */}
              <div className="border-t border-[#F2EFE8] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#55615B]">Food Taste &amp; Freshness</span>
                  <span className="font-mono font-medium text-[#145C3D]">{foodRating} / 5</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFoodRating(star)}
                      className="p-1"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          star <= foodRating
                            ? 'fill-[#145C3D] text-[#145C3D]'
                            : 'text-[#E2DFD3]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Delivery Rating */}
              <div className="border-t border-[#F2EFE8] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#55615B]">Packaging &amp; Delivery Speed</span>
                  <span className="font-mono font-medium text-[#145C3D]">{deliveryRating} / 5</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setDeliveryRating(star)}
                      className="p-1"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          star <= deliveryRating
                            ? 'fill-[#145C3D] text-[#145C3D]'
                            : 'text-[#E2DFD3]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Written Review */}
            <div>
              <label className="block text-xs font-semibold text-[#18201C] mb-1.5">
                Your Review
              </label>
              <textarea
                rows={4}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Describe the aroma, temperature, taste, portions, and how it matched your cravings..."
                className="w-full rounded-2xl border border-[#E2DFD3] bg-white p-3 text-xs leading-relaxed text-[#18201C] outline-none placeholder:text-[#8C9590] focus:border-[#145C3D]"
              />
            </div>

            {/* Photo Upload with Reviews */}
            <div>
              <label className="block text-xs font-semibold text-[#18201C] mb-1.5">
                Add Food Photograph (Optional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageFile(e.target.files?.[0])}
              />
              {imagePreview ? (
                <div className="relative inline-block overflow-hidden rounded-2xl border border-[#E2DFD3]">
                  <img
                    src={imagePreview}
                    alt="Food upload preview"
                    className="h-28 w-44 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImagePreview(null)}
                    className="absolute top-1.5 right-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-black"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#145C3D]/30 bg-white/80 py-3 text-xs font-medium text-[#145C3D] transition-colors hover:bg-[#EFECE2]"
                >
                  <Camera className="h-4 w-4" />
                  <span>Upload dish photo</span>
                </button>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[#E2DFD3] bg-white px-5 py-2.5 text-xs font-semibold text-[#55615B] hover:bg-[#EFECE2]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedOrderId}
                className="inline-flex items-center gap-2 rounded-full bg-[#145C3D] px-6 py-2.5 text-xs font-bold text-[#A8D96C] shadow-md transition-colors hover:bg-[#0D3825] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#FF914D]" />
                <span>{submitting ? 'Submitting...' : 'Post Verified Review'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
