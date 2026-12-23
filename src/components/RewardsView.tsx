import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Award,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Flame,
  Gift,
  History,
  Lock,
  Medal,
  ShieldCheck,
  Sparkles,
  Target,
  Ticket,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { EASE_SETTLE, SPRING_SNAPPY, fadeUpVariant, staggerContainer } from '../lib/motion.ts';
import { CelebrationOverlay } from './CelebrationOverlay.tsx';
import type {
  CartState,
  RewardCelebration,
  RewardsDashboardData,
} from '../types.ts';

interface RewardsViewProps {
  onCartUpdated: (cart: CartState) => void;
  onOpenCart: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'error') => void;
  onAccountSummaryChange?: (summary: { level: number; pointsBalance: number; currentStreak: number }) => void;
}

type RewardsSubTab = 'quests' | 'badges' | 'store' | 'leaderboard' | 'referrals' | 'history';

const BADGE_ICONS: Record<string, typeof Award> = {
  first_feast: Sparkles,
  feast_master: Crown,
  streak_3: Flame,
  streak_7: Zap,
  cuisine_explorer: Target,
  spice_warrior: Flame,
  veg_champion: ShieldCheck,
  big_saver: Ticket,
  high_roller: Trophy,
  referral_host: Users,
};

function AnimatedBar({
  percent,
  dark = false,
  className = '',
}: {
  percent: number;
  dark?: boolean;
  className?: string;
}) {
  const safe = Math.min(100, Math.max(0, percent));
  return (
    <div
      className={`h-2.5 w-full overflow-hidden rounded-full ${
        dark ? 'bg-white/15' : 'bg-[#EFECE2]'
      } ${className}`}
    >
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: safe / 100 }}
        transition={{ duration: 0.7, ease: EASE_SETTLE }}
        style={{ transformOrigin: '0% 50%' }}
        className={`h-full w-full rounded-full ${dark ? 'bg-[#84CC16]' : 'bg-[#113C2B]'}`}
      />
    </div>
  );
}

export function RewardsView({
  onCartUpdated,
  onOpenCart,
  onNotify,
  onAccountSummaryChange,
}: RewardsViewProps) {
  const [data, setData] = useState<RewardsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<RewardsSubTab>('quests');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<{
    title: string;
    subtitle: string;
    voucherCode?: string | null;
  } | null>(null);
  const [referralInput, setReferralInput] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [celebrationQueue, setCelebrationQueue] = useState<RewardCelebration[]>([]);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiFetch<RewardsDashboardData>('/api/rewards/dashboard');
      setData(res);
      onAccountSummaryChange?.({
        level: res.account.level,
        pointsBalance: res.account.pointsBalance,
        currentStreak: res.account.currentStreak,
      });
      if (res.account.unseenCelebrations?.length > 0) {
        setCelebrationQueue(res.account.unseenCelebrations);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load rewards.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify, onAccountSummaryChange]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleAckCelebrations = async () => {
    setCelebrationQueue([]);
    try {
      await apiFetch('/api/rewards/celebrations/ack', { method: 'POST' });
    } catch {
      // Non-critical ack
    }
  };

  const handleClaimChallenge = async (key: string, title: string) => {
    setBusyKey(`claim:${key}`);
    try {
      const res = await apiFetch<{ pointsAwarded: number; xpAwarded: number }>(
        `/api/rewards/challenges/${encodeURIComponent(key)}/claim`,
        { method: 'POST' },
      );
      onNotify(`Claimed ${title}: +${res.pointsAwarded} pts & +${res.xpAwarded} XP!`);
      await loadDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not claim reward.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRedeem = async (catalogKey: string, title: string) => {
    setBusyKey(`redeem:${catalogKey}`);
    try {
      const res = await apiFetch<{
        kind: 'voucher' | 'spin';
        voucher?: { code: string };
      }>('/api/rewards/redeem', {
        method: 'POST',
        body: JSON.stringify({ catalogKey }),
      });
      if (res.kind === 'spin') {
        onNotify('Mystery Box spin unlocked! Open it in Quests.');
        setSubTab('quests');
      } else {
        onNotify(`Redeemed ${title}! Code: ${res.voucher?.code ?? ''}`);
      }
      await loadDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not redeem reward.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSpinBox = async () => {
    if (spinning) return;
    setSpinning(true);
    setSpinResult(null);
    try {
      const [res] = await Promise.all([
        apiFetch<{
          title: string;
          subtitle: string;
          voucherCode: string | null;
        }>('/api/rewards/spin', { method: 'POST' }),
        new Promise((r) => setTimeout(r, 950)),
      ]);
      setSpinResult(res);
      onNotify(`Mystery Box: ${res.title}`);
      await loadDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not open Mystery Box.', 'error');
    } finally {
      setSpinning(false);
    }
  };

  const handleApplyVoucherToBag = async (code: string) => {
    setBusyKey(`apply:${code}`);
    try {
      const updatedCart = await apiFetch<CartState>('/api/cart/reward', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      onCartUpdated(updatedCart);
      onNotify(`Voucher ${code} applied to your bag!`);
      onOpenCart();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not apply voucher.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyReferral = async (e: FormEvent) => {
    e.preventDefault();
    if (!referralInput.trim()) return;
    setBusyKey('referral');
    try {
      const res = await apiFetch<{ message: string }>('/api/rewards/referral/apply', {
        method: 'POST',
        body: JSON.stringify({ code: referralInput.trim() }),
      });
      setReferralInput('');
      onNotify(res.message);
      await loadDashboard();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid referral code.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const copyCode = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedCode(text);
      onNotify(`Copied ${text}`);
      setTimeout(() => setCopiedCode(null), 1600);
    });
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-8">
        <div className="h-56 animate-pulse rounded-3xl bg-[#EFECE2]" />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 animate-pulse rounded-2xl bg-[#EFECE2]" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-16 text-center text-sm text-[#55615B]">
        Unable to load Genie Rewards right now.
      </div>
    );
  }

  const { account, badges, challenges, milestones, catalog, vouchers, transactions, referrals, leaderboard, limits } = data;
  const unlockedBadgeCount = badges.filter((b) => b.unlocked).length;
  const dailyChallenges = challenges.filter((c) => c.cadence === 'daily');
  const weeklyQuests = challenges.filter((c) => c.cadence === 'weekly');
  const activeVouchers = vouchers.filter((v) => v.status === 'ACTIVE');

  const tabs: Array<{ id: RewardsSubTab; label: string; badge?: string }> = [
    { id: 'quests', label: 'Quests & Box' },
    { id: 'badges', label: 'Badges', badge: `${unlockedBadgeCount}/${badges.length}` },
    { id: 'store', label: 'Rewards Store', badge: activeVouchers.length > 0 ? String(activeVouchers.length) : undefined },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'referrals', label: 'Referrals' },
    { id: 'history', label: 'History' },
  ];

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Level & XP Mastery Hero Card */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE_SETTLE }}
        className="relative overflow-hidden rounded-3xl bg-[#113C2B] p-7 text-[#F6F4ED] shadow-[0_24px_60px_-24px_rgba(11,42,30,0.5)] sm:p-9"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#84CC16]/12 blur-3xl"
        />

        <div className="relative grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#84CC16]/45 bg-[#0B2A1E]/75 px-3.5 py-1 font-mono text-xs font-semibold text-[#84CC16]">
                <Crown className="h-3.5 w-3.5" />
                LVL {account.level}
              </span>
              <span className="font-mono text-xs text-[#C7DDD2]">Rank #{account.rank} globally</span>
            </div>

            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              {account.levelTitle}
            </h1>
            <p className="mt-1.5 text-sm text-[#C7DDD2]">{account.levelPerk}</p>

            {/* XP Progress Bar */}
            <div className="mt-6 max-w-xl">
              <div className="mb-2 flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="text-[#84CC16] font-semibold">
                  {account.xp.toLocaleString('en-IN')} XP
                </span>
                <span className="text-[#C7DDD2]">
                  {account.nextLevelXp
                    ? `${(account.nextLevelXp - account.xp).toLocaleString('en-IN')} XP to Level ${account.level + 1}`
                    : 'Max Level Achieved'}
                </span>
              </div>
              <AnimatedBar percent={account.levelProgressPercent} dark />
            </div>
          </div>

          {/* Stat Tiles */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:col-span-5 lg:grid-cols-2">
            {[
              {
                label: 'Genie Points',
                value: account.pointsBalance.toLocaleString('en-IN'),
                sub: `${account.lifetimePointsEarned.toLocaleString('en-IN')} earned`,
                icon: Coins,
                accent: true,
              },
              {
                label: 'Order Streak',
                value: `${account.currentStreak}d`,
                sub: `Best ${account.longestStreak}d`,
                icon: Flame,
                accent: false,
              },
              {
                label: 'Mystery Boxes',
                value: String(account.surpriseCredits),
                sub: account.surpriseCredits > 0 ? 'Ready to open' : 'Every 2nd order',
                icon: Gift,
                accent: account.surpriseCredits > 0,
              },
              {
                label: 'Badges Won',
                value: `${unlockedBadgeCount}/${badges.length}`,
                sub: `${data.stats.totalDelivered} orders done`,
                icon: Award,
                accent: false,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <motion.div
                  key={stat.label}
                  whileHover={{ y: -2 }}
                  className="rounded-2xl border border-white/12 bg-[#0B2A1E]/65 p-4 backdrop-blur-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#C7DDD2]">{stat.label}</span>
                    <Icon
                      className={`h-4 w-4 ${stat.accent ? 'text-[#84CC16]' : 'text-[#C7DDD2]'}`}
                    />
                  </div>
                  <p className="font-mono mt-2 text-2xl font-bold tabular-nums text-white">
                    {stat.value}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#C7DDD2]/85">{stat.sub}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </motion.section>

      {/* Sub-Navigation Tabs with layoutId active indicator */}
      <div className="mt-7 overflow-x-auto pb-1">
        <div className="isolate inline-flex min-w-full gap-1.5 rounded-2xl border border-[#E2DFD3] bg-[#EFECE2] p-1.5 sm:min-w-0">
          {tabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                  active ? 'text-[#113C2B]' : 'text-[#55615B] hover:text-[#113C2B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="rewards-subtab-active"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 z-0 rounded-xl bg-white shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                {tab.badge && (
                  <span className="relative z-10 rounded-full bg-[#113C2B]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#113C2B] tabular-nums">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="mt-7">
        <AnimatePresence mode="wait">
          {subTab === 'quests' && (
            <motion.div
              key="quests"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="grid gap-7 lg:grid-cols-12"
            >
              {/* Left: Daily Challenges + Weekly Quests */}
              <div className="space-y-7 lg:col-span-8">
                {/* Daily Challenges */}
                <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                  <div className="flex items-center justify-between border-b border-[#E2DFD3] pb-4">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-[#113C2B]">
                        Daily Challenges
                      </h2>
                      <p className="mt-0.5 text-xs text-[#55615B]">
                        Progress updates automatically when orders are delivered. Resets daily (UTC).
                      </p>
                    </div>
                    <Zap className="h-5 w-5 text-[#113C2B]" />
                  </div>

                  <div className="mt-4 space-y-4">
                    {dailyChallenges.map((ch) => {
                      const pct = Math.round((ch.progress / Math.max(1, ch.target)) * 100);
                      return (
                        <div
                          key={ch.key}
                          className="rounded-2xl border border-[#E2DFD3] bg-[#F6F4ED] p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-semibold text-[#18201C]">{ch.title}</h3>
                              <p className="mt-0.5 text-xs text-[#55615B]">{ch.description}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#113C2B] tabular-nums">
                                +{ch.pointsReward} pts · +{ch.xpReward} XP
                              </span>
                              {ch.claimed ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F0EA] px-3 py-1 text-[11px] font-semibold text-[#113C2B]">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Claimed
                                </span>
                              ) : ch.canClaim ? (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.95 }}
                                  disabled={busyKey === `claim:${ch.key}`}
                                  onClick={() => void handleClaimChallenge(ch.key, ch.title)}
                                  className="rounded-full bg-[#84CC16] px-3.5 py-1 text-xs font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
                                >
                                  {busyKey === `claim:${ch.key}` ? 'Claiming...' : 'Claim'}
                                </motion.button>
                              ) : null}
                            </div>
                          </div>
                          <div className="mt-3 flex items-center gap-3">
                            <AnimatedBar percent={pct} />
                            <span className="shrink-0 font-mono text-[11px] font-semibold text-[#55615B] tabular-nums">
                              {ch.progress}/{ch.target}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Weekly Food Quests */}
                <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                  <div className="flex items-center justify-between border-b border-[#E2DFD3] pb-4">
                    <div>
                      <h2 className="font-display text-xl font-semibold text-[#113C2B]">
                        Weekly Food Quests
                      </h2>
                      <p className="mt-0.5 text-xs text-[#55615B]">
                        Bigger point &amp; XP payouts for exploring cuisines and building streaks.
                      </p>
                    </div>
                    <Target className="h-5 w-5 text-[#113C2B]" />
                  </div>

                  <div className="mt-4 space-y-4">
                    {weeklyQuests.map((q) => {
                      const pct = Math.round((q.progress / Math.max(1, q.target)) * 100);
                      return (
                        <div
                          key={q.key}
                          className="rounded-2xl border border-[#E2DFD3] bg-[#F6F4ED] p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-semibold text-[#18201C]">{q.title}</h3>
                              <p className="mt-0.5 text-xs text-[#55615B]">{q.description}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#113C2B] tabular-nums">
                                +{q.pointsReward} pts · +{q.xpReward} XP
                              </span>
                              {q.claimed ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F0EA] px-3 py-1 text-[11px] font-semibold text-[#113C2B]">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Claimed
                                </span>
                              ) : q.canClaim ? (
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.95 }}
                                  disabled={busyKey === `claim:${q.key}`}
                                  onClick={() => void handleClaimChallenge(q.key, q.title)}
                                  className="rounded-full bg-[#113C2B] px-3.5 py-1 text-xs font-semibold text-[#84CC16] transition-colors hover:bg-[#0B2A1E]"
                                >
                                  {busyKey === `claim:${q.key}` ? 'Claiming...' : 'Claim'}
                                </motion.button>
                              ) : null}
                            </div>
                          </div>
                          <div className="mt-3 flex items-center gap-3">
                            <AnimatedBar percent={pct} />
                            <span className="shrink-0 font-mono text-[11px] font-semibold text-[#55615B] tabular-nums">
                              {q.key === 'weekly_spend' ? `₹${q.progress}/₹${q.target}` : `${q.progress}/${q.target}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Right: Surprise Mystery Box + Personalized Milestones + Fair Play Limits */}
              <div className="space-y-6 lg:col-span-4">
                {/* Mystery Box Spinner */}
                <section className="overflow-hidden rounded-3xl border border-[#113C2B]/20 bg-[#113C2B] p-6 text-center text-[#F6F4ED]">
                  <motion.div
                    animate={
                      spinning
                        ? { rotate: [0, -12, 12, -10, 10, 0], scale: [1, 1.12, 1.04, 1.14, 1] }
                        : { rotate: 0, scale: 1 }
                    }
                    transition={{ duration: 0.9, ease: 'easeInOut' }}
                    className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-[#84CC16]/45 bg-[#0B2A1E] shadow-[0_0_32px_rgba(132,204,22,0.25)]"
                  >
                    <Gift className="h-9 w-9 text-[#84CC16]" />
                  </motion.div>

                  <h2 className="font-display mt-4 text-xl font-semibold text-white">
                    Genie Mystery Box
                  </h2>
                  <p className="mt-1 text-xs text-[#C7DDD2]">
                    Win bonus points, XP boosts, or a jackpot ₹40 off voucher! Server-verified RNG.
                  </p>

                  <p className="mt-3 font-mono text-xs font-semibold text-[#84CC16] tabular-nums">
                    {account.surpriseCredits} spin{account.surpriseCredits === 1 ? '' : 's'} available
                  </p>

                  {spinResult && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="mt-4 rounded-xl border border-[#84CC16]/40 bg-[#0B2A1E] p-3 text-xs"
                    >
                      <p className="font-semibold text-[#84CC16]">{spinResult.title}</p>
                      <p className="mt-0.5 text-[#C7DDD2]">{spinResult.subtitle}</p>
                    </motion.div>
                  )}

                  {account.surpriseCredits > 0 ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={spinning}
                      onClick={() => void handleSpinBox()}
                      className="mt-5 w-full rounded-full bg-[#84CC16] px-5 py-2.5 text-sm font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B] disabled:opacity-60"
                    >
                      {spinning ? 'Opening box...' : 'Open Mystery Box'}
                    </motion.button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSubTab('store')}
                      className="mt-5 w-full rounded-full border border-white/25 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      Get a spin in Rewards Store (100 pts)
                    </button>
                  )}
                </section>

                {/* Personalized Milestones */}
                <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                  <h2 className="font-display text-lg font-semibold text-[#113C2B]">
                    Your Milestones
                  </h2>
                  <div className="mt-4 space-y-4">
                    {milestones.map((m) => {
                      const pct = m.target > 0 ? Math.round((m.current / m.target) * 100) : 100;
                      return (
                        <div key={m.key}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#18201C]">{m.title}</span>
                            <span className="font-mono text-[#55615B] tabular-nums">
                              {Math.min(100, pct)}%
                            </span>
                          </div>
                          <AnimatedBar percent={pct} className="mt-1.5" />
                          <p className="mt-1 text-[11px] text-[#55615B]">{m.rewardHint}</p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Fair Play Rules */}
                <section className="rounded-3xl border border-[#E2DFD3] bg-[#EFECE2] p-5 text-xs text-[#55615B]">
                  <p className="flex items-center gap-1.5 font-semibold text-[#113C2B]">
                    <ShieldCheck className="h-4 w-4" />
                    Fair Reward Limits
                  </p>
                  <ul className="mt-2.5 space-y-1.5 leading-relaxed">
                    <li>• Points credited strictly after order delivery (never cancelled orders).</li>
                    <li>
                      • Today: {account.dailyOrdersRewardedToday}/{limits.maxRewardedOrdersPerDay} rewarded orders · {account.dailyRedemptionsUsedToday}/{limits.maxRedemptionsPerDay} redemptions.
                    </li>
                    <li>• Unique claim locks prevent duplicate reward payouts.</li>
                  </ul>
                </section>
              </div>
            </motion.div>
          )}

          {subTab === 'badges' && (
            <motion.div
              key="badges"
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
            >
              {badges.map((badge) => {
                const Icon = BADGE_ICONS[badge.key] ?? Award;
                const pct = Math.round((badge.progress / Math.max(1, badge.target)) * 100);
                return (
                  <motion.div
                    key={badge.key}
                    variants={fadeUpVariant}
                    whileHover={{ y: -3 }}
                    className={`flex flex-col rounded-3xl border p-5 transition-shadow ${
                      badge.unlocked
                        ? 'border-[#113C2B]/25 bg-[#113C2B] text-[#F6F4ED] shadow-[0_14px_30px_-18px_rgba(17,60,43,0.45)]'
                        : 'border-[#E2DFD3] bg-white text-[#18201C]'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div
                        className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                          badge.unlocked
                            ? 'bg-[#0B2A1E] text-[#84CC16] ring-1 ring-[#84CC16]/40'
                            : 'bg-[#EFECE2] text-[#55615B]'
                        }`}
                      >
                        <Icon className="h-6 w-6" />
                      </div>
                      {badge.unlocked ? (
                        <CheckCircle2 className="h-4 w-4 text-[#84CC16]" />
                      ) : (
                        <Lock className="h-4 w-4 text-[#55615B]/55" />
                      )}
                    </div>

                    <h3
                      className={`font-display mt-4 text-base font-semibold ${
                        badge.unlocked ? 'text-white' : 'text-[#18201C]'
                      }`}
                    >
                      {badge.title}
                    </h3>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        badge.unlocked ? 'text-[#C7DDD2]' : 'text-[#55615B]'
                      }`}
                    >
                      {badge.description}
                    </p>

                    <div className="mt-auto pt-4">
                      <AnimatedBar percent={pct} dark={badge.unlocked} />
                      <div className="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums">
                        <span className={badge.unlocked ? 'text-[#84CC16]' : 'text-[#55615B]'}>
                          +{badge.pointsBonus} pts
                        </span>
                        <span className={badge.unlocked ? 'text-[#C7DDD2]' : 'text-[#55615B]'}>
                          {badge.unlocked ? 'Unlocked' : `${badge.progress}/${badge.target}`}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {subTab === 'store' && (
            <motion.div
              key="store"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="space-y-8"
            >
              {/* Redeemable Catalog */}
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.map((item) => {
                  const canAfford = account.pointsBalance >= item.pointsCost;
                  const busy = busyKey === `redeem:${item.key}`;
                  return (
                    <motion.div
                      key={item.key}
                      whileHover={{ y: -3 }}
                      className="flex flex-col rounded-3xl border border-[#E2DFD3] bg-white p-6"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EFECE2] text-[#113C2B]">
                          {item.kind === 'spin' ? (
                            <Gift className="h-5 w-5" />
                          ) : (
                            <Ticket className="h-5 w-5" />
                          )}
                        </div>
                        <span className="font-mono text-sm font-bold text-[#113C2B] tabular-nums">
                          {item.pointsCost} pts
                        </span>
                      </div>
                      <h3 className="font-display mt-4 text-lg font-semibold text-[#18201C]">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#55615B]">
                        {item.description}
                      </p>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        disabled={!canAfford || busy}
                        onClick={() => void handleRedeem(item.key, item.title)}
                        className={`mt-5 w-full rounded-full px-4 py-2.5 text-xs font-semibold transition-colors ${
                          canAfford
                            ? 'bg-[#113C2B] text-[#84CC16] hover:bg-[#0B2A1E]'
                            : 'bg-[#EFECE2] text-[#55615B] cursor-not-allowed'
                        }`}
                      >
                        {busy
                          ? 'Redeeming...'
                          : canAfford
                            ? `Redeem for ${item.pointsCost} pts`
                            : `Need ${item.pointsCost - account.pointsBalance} more pts`}
                      </motion.button>
                    </motion.div>
                  );
                })}
              </div>

              {/* Active Vouchers Wallet */}
              <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                <h2 className="font-display text-xl font-semibold text-[#113C2B]">
                  Your reward vouchers
                </h2>
                {vouchers.length === 0 ? (
                  <p className="mt-3 text-xs text-[#55615B]">
                    No vouchers yet. Redeem Genie Points above or win one in the Mystery Box!
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[#E2DFD3]">
                    {vouchers.map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#113C2B]">
                              {v.code}
                            </span>
                            <span
                              className={`text-[11px] font-semibold ${
                                v.status === 'ACTIVE'
                                  ? 'text-[#113C2B]'
                                  : v.status === 'USED'
                                    ? 'text-[#55615B]'
                                    : 'text-[#C2410C]'
                              }`}
                            >
                              · {v.status}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#55615B]">
                            {v.title} · Min order ₹{v.minOrderAmount} · Expires{' '}
                            {new Date(v.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                          </p>
                        </div>

                        {v.status === 'ACTIVE' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyCode(v.code)}
                              className="inline-flex items-center gap-1 rounded-full border border-[#E2DFD3] px-3 py-1.5 text-xs font-medium text-[#113C2B] hover:bg-[#EFECE2]"
                            >
                              {copiedCode === v.code ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              Copy
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `apply:${v.code}`}
                              onClick={() => void handleApplyVoucherToBag(v.code)}
                              className="rounded-full bg-[#113C2B] px-3.5 py-1.5 text-xs font-semibold text-[#84CC16] hover:bg-[#0B2A1E]"
                            >
                              Apply to bag
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </motion.div>
          )}

          {subTab === 'leaderboard' && (
            <motion.div
              key="leaderboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-3xl border border-[#E2DFD3] bg-white p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DFD3] pb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#113C2B]">
                    Community Leaderboard
                  </h2>
                  <p className="mt-0.5 text-xs text-[#55615B]">
                    Ranked by lifetime XP earned from verified delivered orders and quests.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#113C2B]">
                  Your rank: #{account.rank}
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2DFD3] text-xs font-semibold text-[#55615B]">
                      <th className="py-2.5 pr-3 w-14">Rank</th>
                      <th className="py-2.5 pr-3">Foodie</th>
                      <th className="py-2.5 px-3">Level</th>
                      <th className="py-2.5 px-3 text-center">Streak</th>
                      <th className="py-2.5 px-3 text-center">Badges</th>
                      <th className="py-2.5 pl-3 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD3]">
                    {leaderboard.map((entry) => (
                      <tr
                        key={`${entry.rank}-${entry.displayName}`}
                        className={entry.isCurrentUser ? 'bg-[#E7F0EA]/70' : ''}
                      >
                        <td className="py-3 pr-3 font-mono text-xs font-bold tabular-nums text-[#113C2B]">
                          {entry.rank <= 3 ? (
                            <span className="inline-flex items-center gap-1">
                              <Medal
                                className={`h-4 w-4 ${
                                  entry.rank === 1
                                    ? 'text-[#D97706]'
                                    : entry.rank === 2
                                      ? 'text-[#64748B]'
                                      : 'text-[#B45309]'
                                }`}
                              />
                              {entry.rank}
                            </span>
                          ) : (
                            `#${entry.rank}`
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span className="font-semibold text-[#18201C]">
                            {entry.displayName}
                            {entry.isCurrentUser && (
                              <span className="ml-2 rounded-full bg-[#113C2B] px-2 py-0.5 text-[10px] font-semibold text-[#84CC16]">
                                You
                              </span>
                            )}
                          </span>
                          <p className="text-[11px] text-[#55615B]">{entry.city}</p>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#18201C]">
                          <span className="font-mono font-semibold text-[#113C2B]">
                            LVL {entry.level}
                          </span>{' '}
                          <span className="text-[#55615B]">· {entry.levelTitle}</span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-[#18201C]">
                          {entry.streak}d
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-xs tabular-nums text-[#18201C]">
                          {entry.badgesCount}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-sm font-bold tabular-nums text-[#113C2B]">
                          {entry.xp.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {subTab === 'referrals' && (
            <motion.div
              key="referrals"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="grid gap-7 lg:grid-cols-12"
            >
              <section className="rounded-3xl bg-[#113C2B] p-7 text-[#F6F4ED] lg:col-span-6">
                <Users className="h-7 w-7 text-[#84CC16]" />
                <h2 className="font-display mt-3 text-2xl font-semibold text-white">
                  Invite friends, earn +150 pts each
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#C7DDD2]">
                  Share your personal code. When your friend completes their first delivered order,
                  you get <strong className="text-[#84CC16]">+150 pts / +120 XP</strong> and they
                  get <strong className="text-[#84CC16]">+100 pts / +80 XP</strong>.
                </p>

                <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/20 bg-[#0B2A1E] px-5 py-3.5">
                  <span className="font-mono text-lg font-bold tracking-wider text-[#84CC16]">
                    {referrals.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyCode(referrals.code)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#84CC16] px-4 py-1.5 text-xs font-semibold text-[#0B2A1E] hover:bg-[#9BE22B]"
                  >
                    {copiedCode === referrals.code ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCode === referrals.code ? 'Copied' : 'Copy code'}
                  </button>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex justify-between font-mono text-xs text-[#C7DDD2] tabular-nums">
                    <span>Qualified invites</span>
                    <span>
                      {referrals.qualifiedCount}/{referrals.maxAllowed}
                    </span>
                  </div>
                  <AnimatedBar
                    percent={(referrals.qualifiedCount / Math.max(1, referrals.maxAllowed)) * 100}
                    dark
                  />
                </div>
              </section>

              <div className="space-y-6 lg:col-span-6">
                <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                  <h3 className="font-display text-lg font-semibold text-[#113C2B]">
                    Have a friend&apos;s referral code?
                  </h3>
                  {account.hasAppliedReferral ? (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#113C2B]">
                      <CheckCircle2 className="h-4 w-4" />
                      Referral code already linked to your account.
                    </p>
                  ) : (
                    <form onSubmit={handleApplyReferral} className="mt-3 flex gap-2.5">
                      <input
                        type="text"
                        required
                        value={referralInput}
                        onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                        placeholder="TG-A1B2C3"
                        className="flex-1 rounded-xl border border-[#E2DFD3] bg-[#F6F4ED] px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-[#113C2B]"
                      />
                      <button
                        type="submit"
                        disabled={busyKey === 'referral'}
                        className="rounded-full bg-[#113C2B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#1B543D] disabled:opacity-50"
                      >
                        {busyKey === 'referral' ? 'Applying...' : 'Apply'}
                      </button>
                    </form>
                  )}
                </section>

                <section className="rounded-3xl border border-[#E2DFD3] bg-white p-6">
                  <h3 className="font-display text-lg font-semibold text-[#113C2B]">
                    Your invites
                  </h3>
                  {referrals.list.length === 0 ? (
                    <p className="mt-2 text-xs text-[#55615B]">
                      No referrals yet. Share your code above to start earning!
                    </p>
                  ) : (
                    <div className="mt-3 divide-y divide-[#E2DFD3]">
                      {referrals.list.map((ref) => (
                        <div
                          key={ref.id}
                          className="flex items-center justify-between py-2.5 text-xs"
                        >
                          <span className="font-semibold text-[#18201C]">{ref.friendName}</span>
                          <span
                            className={`font-semibold ${
                              ref.status === 'QUALIFIED' ? 'text-[#113C2B]' : 'text-[#55615B]'
                            }`}
                          >
                            {ref.status === 'QUALIFIED' ? 'Rewarded (+150 pts)' : 'Pending first order'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </motion.div>
          )}

          {subTab === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-3xl border border-[#E2DFD3] bg-white p-6"
            >
              <div className="flex items-center gap-2 border-b border-[#E2DFD3] pb-4">
                <History className="h-5 w-5 text-[#113C2B]" />
                <h2 className="font-display text-xl font-semibold text-[#113C2B]">
                  Points &amp; XP Ledger
                </h2>
              </div>

              {transactions.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#55615B]">
                  Complete your first delivered order to start building your reward history.
                </p>
              ) : (
                <div className="mt-2 divide-y divide-[#E2DFD3]">
                  {transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[#18201C]">{tx.description}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#55615B]">
                          {tx.type.replaceAll('_', ' ')} ·{' '}
                          {new Date(tx.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs font-bold tabular-nums">
                        {tx.pointsDelta !== 0 && (
                          <span
                            className={
                              tx.pointsDelta > 0 ? 'text-[#113C2B]' : 'text-[#C2410C]'
                            }
                          >
                            {tx.pointsDelta > 0 ? '+' : ''}
                            {tx.pointsDelta} pts
                          </span>
                        )}
                        {tx.xpDelta > 0 && (
                          <span className="rounded-full bg-[#EFECE2] px-2.5 py-0.5 text-[#18201C]">
                            +{tx.xpDelta} XP
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Achievement & Level-Up Celebration Modal */}
      <AnimatePresence>
        {celebrationQueue.length > 0 && (
          <CelebrationOverlay
            celebrations={celebrationQueue}
            onDone={() => void handleAckCelebrations()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
