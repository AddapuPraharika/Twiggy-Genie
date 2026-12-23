import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Users,
  Plus,
  Copy,
  Check,
  Minus,
  Trash2,
  ShieldAlert,
  FileText,
  CreditCard,
  Smartphone,
  Banknote,
  Link2,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../lib/api.ts';
import { getDishImageUrl, getRestaurantImageUrl } from '../lib/foodImages.ts';
import { EASE_SETTLE } from '../lib/motion.ts';
import { FoodImage } from './FoodImage.tsx';
import type {
  DishItem,
  GroupFeastDetail,
  GroupFeastSummary,
  GroupSplitMode,
  PaymentMethodType,
  RestaurantItem,
  UserProfile,
} from '../types.ts';

interface GroupFeastViewProps {
  profile: UserProfile;
  userId: number;
  initialInviteCode?: string | null;
  onClearInitialInvite?: () => void;
  onOpenInvoice: (orderId: string) => void;
  onNotify: (message: string, tone?: 'ok' | 'error') => void;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethodType;
  label: string;
  hint: string;
  kind: 'upi' | 'card' | 'cod';
}> = [
  { id: 'upi', label: 'UPI', hint: 'Any UPI ID', kind: 'upi' },
  { id: 'gpay', label: 'Google Pay', hint: 'Instant UPI', kind: 'upi' },
  { id: 'phonepe', label: 'PhonePe', hint: 'Instant UPI', kind: 'upi' },
  { id: 'paytm', label: 'Paytm', hint: 'UPI / Wallet', kind: 'upi' },
  { id: 'card_debit', label: 'Debit Card', hint: 'Visa / RuPay', kind: 'card' },
  { id: 'card_credit', label: 'Credit Card', hint: 'Visa / MC', kind: 'card' },
  { id: 'cod', label: 'Cash on Delivery', hint: 'Pay on arrival', kind: 'cod' },
];

export function GroupFeastView({
  profile,
  userId,
  initialInviteCode,
  onClearInitialInvite,
  onOpenInvoice,
  onNotify,
}: GroupFeastViewProps) {
  const [groups, setGroups] = useState<GroupFeastSummary[]>([]);
  const [activeGroup, setActiveGroup] = useState<GroupFeastDetail | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [menuDishes, setMenuDishes] = useState<DishItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuLoading, setMenuLoading] = useState(false);

  // Create form
  const [title, setTitle] = useState('');
  const [selectedRestId, setSelectedRestId] = useState('');
  const [splitMode, setSplitMode] = useState<GroupSplitMode>('individual');
  const [creating, setCreating] = useState(false);

  // Join form
  const [inviteInput, setInviteInput] = useState(initialInviteCode || '');
  const [invitePreview, setInvitePreview] = useState<{
    inviteCode: string;
    title: string;
    restaurantName: string;
    city: string;
    status: string;
    memberCount: number;
    isExpired: boolean;
  } | null>(null);
  const [joining, setJoining] = useState(false);

  // Checkout state (host only)
  const [payMethod, setPayMethod] = useState<PaymentMethodType>('upi');
  const [upiId, setUpiId] = useState('');
  const [highValueApproved, setHighValueApproved] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dishSearch, setDishSearch] = useState('');

  const loadGroupsAndRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const [grpRes, restRes] = await Promise.all([
        apiFetch<{ groups: GroupFeastSummary[] }>('/api/groups'),
        apiFetch<{ restaurants: RestaurantItem[] }>(
          `/api/restaurants?city=${encodeURIComponent(profile.city)}&onlyOpen=true&limit=40`,
        ),
      ]);
      setGroups(grpRes.groups);
      setRestaurants(restRes.restaurants);
      if (restRes.restaurants.length > 0 && !selectedRestId) {
        setSelectedRestId(restRes.restaurants[0]!.id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load Group Feasts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile.city, selectedRestId, onNotify]);

  useEffect(() => {
    void loadGroupsAndRestaurants();
  }, [loadGroupsAndRestaurants]);

  const previewInvite = useCallback(
    async (code: string) => {
      const cleaned = code.trim().toUpperCase();
      if (!cleaned) return;
      try {
        const res = await apiFetch<{ invite: typeof invitePreview }>(
          `/api/groups/invite/${encodeURIComponent(cleaned)}`,
        );
        setInvitePreview(res.invite);
      } catch (err) {
        setInvitePreview(null);
        onNotify(err instanceof Error ? err.message : 'Invite code not found.', 'error');
      }
    },
    [onNotify],
  );

  useEffect(() => {
    if (initialInviteCode) {
      setInviteInput(initialInviteCode);
      void previewInvite(initialInviteCode);
      onClearInitialInvite?.();
    }
  }, [initialInviteCode, previewInvite, onClearInitialInvite]);

  const openGroup = useCallback(
    async (groupId: string) => {
      try {
        const res = await apiFetch<{ group: GroupFeastDetail }>(`/api/groups/${groupId}`);
        setActiveGroup(res.group);
        setMenuLoading(true);
        const menuRes = await apiFetch<{ dishes: DishItem[] }>(
          `/api/restaurants/${res.group.restaurantId}/menu?includeUnsafe=true`,
        );
        setMenuDishes(menuRes.dishes);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Could not open Group Feast.', 'error');
      } finally {
        setMenuLoading(false);
      }
    },
    [onNotify],
  );

  // Live SSE sync using authenticated fetch stream (keeps Bearer token out of URLs)
  useEffect(() => {
    if (!activeGroup?.id) return;
    const controller = new AbortController();
    let active = true;

    (async () => {
      const token = await getActiveBearerToken();
      if (!token || !active) return;
      try {
        const res = await fetch(`/api/groups/${activeGroup.id}/stream`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const payload = JSON.parse(line.slice(6)) as { group?: GroupFeastDetail };
              if (payload.group && active) {
                setActiveGroup(payload.group);
              }
            } catch {
              // ignore malformed keepalive
            }
          }
        }
      } catch {
        // stream closed or aborted
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [activeGroup?.id]);

  const handleCreate = async () => {
    if (!title.trim() || !selectedRestId) {
      onNotify('Enter a group name and select an open restaurant.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          restaurantId: selectedRestId,
          splitMode,
        }),
      });
      setTitle('');
      setActiveGroup(res.group);
      onNotify(`Created "${res.group.title}" · Invite code ${res.group.inviteCode}`);
      void loadGroupsAndRestaurants();
      void openGroup(res.group.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create Group Feast.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    const code = inviteInput.trim().toUpperCase();
    if (!code) return;
    setJoining(true);
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>('/api/groups/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: code }),
      });
      setInvitePreview(null);
      setInviteInput('');
      setActiveGroup(res.group);
      onNotify(`Joined "${res.group.title}"!`);
      void loadGroupsAndRestaurants();
      void openGroup(res.group.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to join Group Feast.', 'error');
    } finally {
      setJoining(false);
    }
  };

  const handleAddItem = async (dish: DishItem) => {
    if (!activeGroup) return;
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>(
        `/api/groups/${activeGroup.id}/items`,
        {
          method: 'POST',
          body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
        },
      );
      setActiveGroup(res.group);
      onNotify(`Added ${dish.name} to the shared cart.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add dish.', 'error');
    }
  };

  const handleUpdateQty = async (itemId: number, quantity: number) => {
    if (!activeGroup) return;
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>(
        `/api/groups/${activeGroup.id}/items/${itemId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ quantity }),
        },
      );
      setActiveGroup(res.group);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update item.', 'error');
    }
  };

  const handleToggleReady = async () => {
    if (!activeGroup) return;
    const me = activeGroup.members.find((m) => m.userId === userId);
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>(
        `/api/groups/${activeGroup.id}/ready`,
        {
          method: 'POST',
          body: JSON.stringify({ isReady: !me?.isReady }),
        },
      );
      setActiveGroup(res.group);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to update ready status.', 'error');
    }
  };

  const handleSplitChange = async (mode: GroupSplitMode) => {
    if (!activeGroup) return;
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>(
        `/api/groups/${activeGroup.id}/split`,
        {
          method: 'PATCH',
          body: JSON.stringify({ splitMode: mode }),
        },
      );
      setActiveGroup(res.group);
      onNotify(`Bill split switched to ${mode}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Only the host can change split mode.', 'error');
    }
  };

  const handleCancelGroup = async () => {
    if (!activeGroup) return;
    try {
      const res = await apiFetch<{ group: GroupFeastDetail }>(
        `/api/groups/${activeGroup.id}/cancel`,
        { method: 'POST' },
      );
      setActiveGroup(res.group);
      void loadGroupsAndRestaurants();
      onNotify('Group Feast cancelled.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel group.', 'error');
    }
  };

  const handleCheckout = async () => {
    if (!activeGroup) return;
    const requiresHigh = activeGroup.total > 2000;
    if (requiresHigh && !highValueApproved) {
      onNotify('Confirm high-value approval for orders over ₹2,000.', 'error');
      return;
    }
    setCheckingOut(true);
    try {
      const res = await apiFetch<{
        group: GroupFeastDetail;
        order: { id: string; invoiceNumber: string; total: number; paymentMethod: string };
      }>(`/api/groups/${activeGroup.id}/checkout`, {
        method: 'POST',
        body: JSON.stringify({
          method: payMethod,
          upiId: upiId.trim() || undefined,
          highValueApproved: requiresHigh ? highValueApproved : undefined,
        }),
      });
      setActiveGroup(res.group);
      void loadGroupsAndRestaurants();
      onNotify(`Group Feast placed via ${res.order.paymentMethod} · ${res.order.invoiceNumber}`);
      onOpenInvoice(res.order.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setCheckingOut(false);
    }
  };

  const copyShareLink = async (code: string) => {
    const link = `${window.location.origin}/?group=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      onNotify('Shareable invite link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify(`Share this code: ${code}`);
    }
  };

  const filteredMenu = menuDishes.filter((d) =>
    dishSearch.trim() ? d.name.toLowerCase().includes(dishSearch.trim().toLowerCase()) : true,
  );
  const myMember = activeGroup?.members.find((m) => m.userId === userId);
  const isUpiMethod = ['upi', 'gpay', 'phonepe', 'paytm'].includes(payMethod);

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-medium tracking-wider text-[#113C2B] uppercase">
            Collaborative Shared Cart
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-[#113C2B]">
            Group Feast
          </h1>
          <p className="mt-1 text-sm text-[#55615B]">
            Share an invite link, collect everyone&apos;s dishes in real time, and split the GST bill fairly.
          </p>
        </div>
        {activeGroup && (
          <button
            type="button"
            onClick={() => setActiveGroup(null)}
            className="self-start rounded-full border border-[#E2DFD3] bg-white px-4 py-2 text-xs font-medium text-[#55615B] transition-colors hover:bg-[#EFECE2] hover:text-[#113C2B]"
          >
            All Group Feasts
          </button>
        )}
      </div>

      {!activeGroup ? (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Create & Join */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
              <h2 className="font-display text-xl font-semibold text-[#113C2B]">Start a Group Feast</h2>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-medium text-[#55615B]">Group title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Friday Team Biryani"
                    maxLength={80}
                    className="mt-1 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#55615B]">
                    Open restaurant in {profile.city}
                  </label>
                  <select
                    value={selectedRestId}
                    onChange={(e) => setSelectedRestId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 text-sm outline-none focus:border-[#113C2B] focus:bg-white"
                  >
                    {restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.cuisine} ({r.rating.toFixed(1)}★)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#55615B]">Default bill split</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    {(['individual', 'equal'] as GroupSplitMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSplitMode(mode)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition-colors ${
                          splitMode === mode
                            ? 'border-[#113C2B] bg-[#113C2B] text-white'
                            : 'border-[#E2DFD3] bg-[#F6F4ED] text-[#55615B]'
                        }`}
                      >
                        {mode === 'individual' ? 'By items ordered' : 'Split equally'}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={creating || !selectedRestId}
                  onClick={() => void handleCreate()}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#113C2B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
                >
                  <Users className="h-4 w-4 text-[#84CC16]" />
                  {creating ? 'Creating...' : 'Create & get invite link'}
                </button>
              </div>
            </div>

            <div className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
              <h2 className="font-display text-xl font-semibold text-[#113C2B]">Join with invite code</h2>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                  placeholder="FEAST-XXXXXX"
                  className="flex-1 rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-[#113C2B] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => void previewInvite(inviteInput)}
                  className="rounded-xl border border-[#113C2B]/30 px-4 py-2 text-xs font-semibold text-[#113C2B] hover:bg-[#EFECE2]"
                >
                  Preview
                </button>
              </div>
              {invitePreview && (
                <div className="mt-4 rounded-2xl border border-[#113C2B]/20 bg-[#F6F4ED] p-4">
                  <p className="font-display text-base font-semibold text-[#113C2B]">
                    {invitePreview.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#55615B]">
                    {invitePreview.restaurantName} · {invitePreview.city} · {invitePreview.memberCount}{' '}
                    member{invitePreview.memberCount === 1 ? '' : 's'} · {invitePreview.status}
                  </p>
                  <button
                    type="button"
                    disabled={joining || invitePreview.status !== 'OPEN' || invitePreview.isExpired}
                    onClick={() => void handleJoin()}
                    className="mt-3 w-full rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B543D] disabled:opacity-50"
                  >
                    {joining ? 'Joining...' : invitePreview.status === 'OPEN' ? 'Join Group Feast' : `Group is ${invitePreview.status}`}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Existing groups */}
          <div className="lg:col-span-7">
            <h2 className="font-display text-xl font-semibold text-[#18201C]">Your Group Feasts</h2>
            {loading ? (
              <div className="mt-4 space-y-3">
                {[1, 2].map((n) => (
                  <div key={n} className="h-24 animate-pulse rounded-2xl bg-[#EFECE2]" />
                ))}
              </div>
            ) : groups.length === 0 ? (
              <div className="mt-4 rounded-3xl border border-[#E2DFD3] bg-white p-10 text-center">
                <Users className="mx-auto h-8 w-8 text-[#113C2B]/50" />
                <p className="font-display mt-3 text-lg font-semibold text-[#18201C]">
                  No shared orders yet
                </p>
                <p className="mt-1 text-sm text-[#55615B]">
                  Create a Group Feast on the left or paste a friend&apos;s FEAST invite code to join.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => void openGroup(g.id)}
                    className="flex w-full items-center justify-between gap-4 rounded-2xl border border-[#E2DFD3] bg-white p-5 text-left transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <FoodImage
                        src={getRestaurantImageUrl(g.restaurantId, undefined, g.imageUrl)}
                        alt={g.restaurantName}
                        className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm"
                      />
                      <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-[#113C2B]">{g.title}</h3>
                        <span className="font-mono text-[11px] font-semibold text-[#55615B]">
                          {g.status}
                        </span>
                        {g.isHost && (
                          <span className="font-mono text-[11px] font-semibold text-[#113C2B]">
                            · Host
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#55615B]">
                        {g.restaurantName} · {g.city} · Code{' '}
                        <span className="font-mono text-[#18201C]">{g.inviteCode}</span>
                      </p>
                      <p className="mt-1.5 font-mono text-xs text-[#55615B] tabular-nums">
                        {g.memberCount} members · {g.itemCount} items · ₹{g.subtotal} subtotal
                      </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#EFECE2] px-3.5 py-1.5 text-xs font-semibold text-[#113C2B]">
                      Open
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_SETTLE }}
          className="mt-8 space-y-6"
        >
          {/* Active group banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#0B2A1E] p-6 text-white">
            <div className="flex items-center gap-4 min-w-0">
              <FoodImage
                src={getRestaurantImageUrl(
                  activeGroup.restaurantId,
                  undefined,
                  activeGroup.imageUrl,
                )}
                alt={activeGroup.restaurantName}
                eager
                className="h-14 w-14 shrink-0 rounded-2xl border border-white/20 object-cover"
              />
              <div className="min-w-0">
                <p className="font-mono text-xs text-[#84CC16] uppercase tracking-wider">
                  {activeGroup.restaurantName} · {activeGroup.city} · {activeGroup.status}
                </p>
                <h2 className="font-display mt-1 truncate text-2xl font-semibold">
                  {activeGroup.title}
                </h2>
                <p className="mt-1 font-mono text-xs text-[#C6D5CC] tabular-nums">
                  Invite: {activeGroup.inviteCode} · ETA ~{activeGroup.etaMinutes} min ·{' '}
                  {activeGroup.distanceKm} km
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyShareLink(activeGroup.inviteCode)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#84CC16] px-4 py-2 text-xs font-semibold text-[#0B2A1E] hover:bg-[#9BE22B]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                {copied ? 'Link copied' : 'Copy invite link'}
              </button>
              <button
                type="button"
                onClick={() => void copyShareLink(activeGroup.inviteCode)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-3.5 py-2 font-mono text-xs text-white hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" />
                {activeGroup.inviteCode}
              </button>
              {activeGroup.placedOrderId && (
                <button
                  type="button"
                  onClick={() => onOpenInvoice(activeGroup.placedOrderId!)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#113C2B]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  View invoice
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Shared cart & bill split */}
            <div className="space-y-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-xl font-semibold text-[#18201C]">
                  Shared Cart &amp; Member Splits
                </h3>
                <div className="flex items-center gap-2">
                  {activeGroup.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={() => void handleToggleReady()}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        myMember?.isReady
                          ? 'bg-[#113C2B] text-white'
                          : 'border border-[#113C2B]/30 bg-white text-[#113C2B]'
                      }`}
                    >
                      {myMember?.isReady ? '✓ Ready' : 'Mark ready'}
                    </button>
                  )}
                  {activeGroup.isHost && activeGroup.status === 'OPEN' && (
                    <div className="flex rounded-full border border-[#E2DFD3] bg-white p-0.5 text-xs">
                      {(['individual', 'equal'] as GroupSplitMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => void handleSplitChange(mode)}
                          className={`rounded-full px-3 py-1 font-medium capitalize ${
                            activeGroup.splitMode === mode
                              ? 'bg-[#113C2B] text-white'
                              : 'text-[#55615B]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {activeGroup.members.map((m) => (
                  <div
                    key={m.userId}
                    className="rounded-2xl border border-[#E2DFD3] bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#18201C]">
                          {m.displayName}
                          {m.role === 'host' && (
                            <span className="ml-2 font-mono text-[11px] font-medium text-[#113C2B]">
                              Host
                            </span>
                          )}
                          {m.userId === userId && (
                            <span className="ml-2 font-mono text-[11px] text-[#55615B]">(You)</span>
                          )}
                        </p>
                        <p className="text-xs text-[#55615B]">
                          {m.isReady ? 'Ready to order' : 'Still choosing'} · {m.itemCount} item
                          {m.itemCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="text-[11px] text-[#55615B]">Split share</p>
                        <p className="text-base font-semibold text-[#113C2B]">₹{m.shareAmount}</p>
                      </div>
                    </div>
                    {m.items.length > 0 && (
                      <div className="mt-3 divide-y divide-[#EFECE2] border-t border-[#EFECE2] pt-2">
                        {m.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FoodImage
                                src={getDishImageUrl(
                                  item.dishName,
                                  item.vegType,
                                  undefined,
                                  item.imageUrl,
                                )}
                                alt={item.dishName}
                                dishName={item.dishName}
                                className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#18201C]">
                                  {item.dishName}
                                </p>
                                <p className="font-mono text-[#55615B] tabular-nums">
                                  ₹{item.unitPrice} × {item.quantity} = ₹{item.lineTotal}
                                </p>
                              </div>
                            </div>
                            {m.userId === userId && activeGroup.status === 'OPEN' && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Decrease quantity"
                                  onClick={() => void handleUpdateQty(item.id, item.quantity - 1)}
                                  className="rounded-full border border-[#E2DFD3] p-1 text-[#55615B] hover:bg-[#EFECE2]"
                                >
                                  {item.quantity === 1 ? (
                                    <Trash2 className="h-3 w-3 text-[#C2410C]" />
                                  ) : (
                                    <Minus className="h-3 w-3" />
                                  )}
                                </button>
                                <span className="w-5 text-center font-mono font-semibold tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Increase quantity"
                                  onClick={() => void handleUpdateQty(item.id, item.quantity + 1)}
                                  className="rounded-full border border-[#E2DFD3] p-1 text-[#55615B] hover:bg-[#EFECE2]"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Totals & Host Checkout */}
              <div className="rounded-3xl border border-[#E2DFD3] bg-white p-5">
                <h4 className="font-display text-lg font-semibold text-[#113C2B]">
                  Order Summary ({activeGroup.splitMode === 'equal' ? 'Equal Split' : 'Individual Split'})
                </h4>
                <dl className="mt-3 space-y-1.5 font-mono text-xs tabular-nums">
                  <div className="flex justify-between text-[#55615B]">
                    <dt>Subtotal</dt>
                    <dd>₹{activeGroup.subtotal}</dd>
                  </div>
                  {activeGroup.discount > 0 && (
                    <div className="flex justify-between text-[#113C2B]">
                      <dt>{activeGroup.discountLabel || 'Feast Savings'}</dt>
                      <dd>-₹{activeGroup.discount}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-[#55615B]">
                    <dt>GST (CGST ₹{activeGroup.cgst} + SGST ₹{activeGroup.sgst})</dt>
                    <dd>₹{activeGroup.taxes}</dd>
                  </div>
                  <div className="flex justify-between text-[#55615B]">
                    <dt>Delivery fee ({activeGroup.distanceKm} km)</dt>
                    <dd>₹{activeGroup.deliveryFee}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[#E2DFD3] pt-2 text-sm font-semibold text-[#18201C]">
                    <dt>Total payable</dt>
                    <dd>₹{activeGroup.total}</dd>
                  </div>
                </dl>

                {activeGroup.isHost && activeGroup.status === 'OPEN' && (
                  <div className="mt-5 space-y-3 border-t border-[#EFECE2] pt-4">
                    <p className="text-xs font-semibold text-[#18201C]">
                      Host checkout payment option
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {PAYMENT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPayMethod(opt.id)}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                            payMethod === opt.id
                              ? 'border-[#113C2B] bg-[#113C2B] text-white'
                              : 'border-[#E2DFD3] bg-[#F6F4ED] text-[#18201C]'
                          }`}
                        >
                          {opt.kind === 'upi' ? (
                            <Smartphone className="h-3.5 w-3.5 shrink-0" />
                          ) : opt.kind === 'card' ? (
                            <CreditCard className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Banknote className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span className="truncate font-semibold">{opt.label}</span>
                        </button>
                      ))}
                    </div>

                    {isUpiMethod && (
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="Optional UPI ID (e.g., name@upi)"
                        className="w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2 text-xs outline-none focus:border-[#113C2B] focus:bg-white"
                      />
                    )}

                    {activeGroup.total > 2000 && (
                      <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#C2410C]/30 bg-[#FFF2EB] p-3 text-xs text-[#9A3412]">
                        <input
                          type="checkbox"
                          checked={highValueApproved}
                          onChange={(e) => setHighValueApproved(e.target.checked)}
                          className="mt-0.5 accent-[#C2410C]"
                        />
                        <span>
                          I approve placing this high-value Group Feast order totaling ₹{activeGroup.total}.
                        </span>
                      </label>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={checkingOut || activeGroup.subtotal === 0}
                        onClick={() => void handleCheckout()}
                        className="flex-1 rounded-full bg-[#113C2B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1B543D] disabled:opacity-50"
                      >
                        {checkingOut
                          ? 'Placing Group Feast...'
                          : `Confirm & Place Order (₹${activeGroup.total})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancelGroup()}
                        className="rounded-full border border-[#C2410C]/30 px-4 py-2.5 text-xs font-semibold text-[#9A3412] hover:bg-[#FFF2EB]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {!activeGroup.isHost && activeGroup.status === 'OPEN' && (
                  <p className="mt-4 rounded-xl bg-[#F6F4ED] px-3.5 py-2.5 text-xs text-[#55615B]">
                    Only the Group Feast host can finalize payment and place the combined order.
                  </p>
                )}
              </div>
            </div>

            {/* Menu picker */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-[#E2DFD3] bg-white p-5">
                <h3 className="font-display text-lg font-semibold text-[#113C2B]">
                  Add your dishes
                </h3>
                <p className="mt-0.5 text-xs text-[#55615B]">
                  Filtered safely for your {profile.diet} profile.
                </p>
                <input
                  type="text"
                  value={dishSearch}
                  onChange={(e) => setDishSearch(e.target.value)}
                  placeholder="Search menu..."
                  className="mt-3 w-full rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2 text-xs outline-none focus:border-[#113C2B] focus:bg-white"
                />
                <div className="mt-3 max-h-[520px] divide-y divide-[#EFECE2] overflow-y-auto pr-1">
                  {menuLoading ? (
                    <p className="py-8 text-center text-xs text-[#55615B]">Loading menu...</p>
                  ) : (
                    filteredMenu.map((dish) => (
                      <div key={dish.id} className="flex items-start justify-between gap-3 py-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <FoodImage
                            src={getDishImageUrl(dish.name, dish.vegType, undefined, dish.imageUrl)}
                            alt={dish.name}
                            dishName={dish.name}
                            className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#18201C]">{dish.name}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-[#55615B] tabular-nums">
                              ₹{dish.price} · Spice {dish.spiceLevel}/5 · {dish.vegType}
                            </p>
                            {!dish.safeForUser && dish.blockedReason && (
                              <p className="mt-1 flex items-center gap-1 text-[11px] text-[#9A3412]">
                                <ShieldAlert className="h-3 w-3 shrink-0" />
                                {dish.blockedReason}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!dish.safeForUser || activeGroup.status !== 'OPEN'}
                          onClick={() => void handleAddItem(dish)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold ${
                            dish.safeForUser && activeGroup.status === 'OPEN'
                              ? 'bg-[#113C2B] text-white hover:bg-[#1B543D]'
                              : 'cursor-not-allowed border border-[#E2DFD3] bg-[#F6F4ED] text-[#8C9590]'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          Add
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
