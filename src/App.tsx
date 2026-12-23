import { useCallback, useEffect, useState } from 'react';
import { MotionConfig, AnimatePresence, motion } from 'framer-motion';
import { ShoppingBag, LogOut, CheckCircle2, AlertCircle, FileText, MapPin } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase } from './lib/firebase.ts';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api.ts';
import { SPRING_SNAPPY, pageTransition } from './lib/motion.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { LandingView } from './components/LandingView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GenieChatView } from './components/GenieChatView.tsx';
import { ExploreView } from './components/ExploreView.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { McpGuideView } from './components/McpGuideView.tsx';
import { InvoiceModal } from './components/InvoiceModal.tsx';
import { RewardsView } from './components/RewardsView.tsx';
import { LocationPickerModal } from './components/LocationPickerModal.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { SnapOrderView } from './components/SnapOrderView.tsx';
import { GroupFeastView } from './components/GroupFeastView.tsx';
import { FoodPlannerView } from './components/FoodPlannerView.tsx';
import { WishlistView } from './components/WishlistView.tsx';
import { TwiggyGenieLogo } from './components/TwiggyGenieLogo.tsx';
import type {
  ActiveTab,
  AddressItem,
  CartState,
  InvoiceRecord,
  OrderPreview,
  OrderRecord,
  UserAccount,
  UserProfile,
  WishlistPayload,
} from './types.ts';

interface ToastState {
  message: string;
  tone: 'ok' | 'error';
  invoiceOrderId?: string;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [addresses, setAddresses] = useState<AddressItem[]>([]);
  const [cart, setCart] = useState<CartState | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [highlightOrderId, setHighlightOrderId] = useState<string | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'eval' | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [pendingGroupInvite, setPendingGroupInvite] = useState<string | null>(null);
  const [wishlist, setWishlist] = useState<WishlistPayload | null>(null);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('group');
    if (invite && invite.trim()) {
      setPendingGroupInvite(invite.trim().toUpperCase());
      setActiveTab('group');
      params.delete('group');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const notify = useCallback(
    (message: string, tone: 'ok' | 'error' = 'ok', invoiceOrderId?: string) => {
      setToast({ message, tone, invoiceOrderId });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, invoiceOrderId ? 6500 : 3800);
    },
    [],
  );

  const loadSessionData = useCallback(async () => {
    setWishlistLoading(true);
    try {
      const [me, cartRes, wishRes, ordersRes] = await Promise.all([
        apiFetch<{ user: UserAccount; profile: UserProfile; addresses: AddressItem[] }>(
          '/api/auth/me',
        ),
        apiFetch<CartState>('/api/cart'),
        apiFetch<WishlistPayload>('/api/wishlist').catch(() => null),
        apiFetch<{ orders: OrderRecord[] }>('/api/orders').catch(() => ({ orders: [] })),
      ]);
      setUser(me.user);
      setProfile(me.profile);
      setAddresses(me.addresses);
      setCart(cartRes);
      if (wishRes) setWishlist(wishRes);
      if (ordersRes && Array.isArray(ordersRes.orders)) setOrders(ordersRes.orders);
    } catch {
      setUser(null);
      setProfile(null);
      setAddresses([]);
      setCart(null);
      setWishlist(null);
      setOrders([]);
    } finally {
      setWishlistLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser || getSessionToken()) {
        await loadSessionData();
      } else {
        setUser(null);
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [loadSessionData]);

  const openInvoiceByOrderId = useCallback(
    async (orderId: string) => {
      try {
        const res = await apiFetch<{ invoice: InvoiceRecord }>(
          `/api/orders/${encodeURIComponent(orderId)}/invoice`,
        );
        setActiveInvoice(res.invoice);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to load invoice.', 'error');
      }
    },
    [notify],
  );

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }, false);
    } catch {
      // Ignore logout errors
    }
    setSessionToken(null);
    await logOutFirebase().catch(() => {});
    setUser(null);
    setProfile(null);
    setAddresses([]);
    setCart(null);
    setWishlist(null);
    setOrders([]);
    setPreview(null);
    setCartOpen(false);
    setCheckoutOpen(false);
    setLocationPickerOpen(false);
    setActiveInvoice(null);
    setActiveTab('dashboard');
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>(`/api/cart/items/${dishId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      setCart(updated);
      setPreview(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update cart.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>('/api/cart', { method: 'DELETE' });
      setCart(updated);
      setPreview(null);
      notify('Active bag cleared.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to clear bag.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleSwitchCart = async (restaurantId: string) => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>('/api/cart/switch', {
        method: 'POST',
        body: JSON.stringify({ restaurantId }),
      });
      setCart(updated);
      setPreview(null);
      if (updated.restaurant) {
        notify(`Switched bag to ${updated.restaurant.name}.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to switch bag.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleDeleteRestaurantCart = async (restaurantId: string) => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>(
        `/api/cart/${encodeURIComponent(restaurantId)}`,
        { method: 'DELETE' },
      );
      setCart(updated);
      setPreview(null);
      notify('Restaurant bag removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove bag.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleSetCoins = async (coins: number) => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>('/api/cart/coins', {
        method: 'POST',
        body: JSON.stringify({ coins }),
      });
      setCart(updated);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update Genie Coins.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleProceedToCheckout = async () => {
    setCartBusy(true);
    try {
      const p = await apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' });
      setPreview(p);
      setCartOpen(false);
      setCheckoutOpen(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not prepare checkout.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleOrderCompleted = async (order: OrderRecord, paymentLabel: string) => {
    const freshCart = await apiFetch<CartState>('/api/cart').catch(() => null);
    if (freshCart) setCart(freshCart);
    setPreview(null);
    setCheckoutOpen(false);
    setCartOpen(false);
    setHighlightOrderId(order.id);
    setActiveTab('orders');
    notify(
      `Order ${order.id} placed via ${paymentLabel}${order.invoiceNumber ? ` · ${order.invoiceNumber}` : ''}.`,
      'ok',
      order.id,
    );
    void openInvoiceByOrderId(order.id);
  };

  const handleApplyRewardVoucher = async (code: string) => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>('/api/cart/reward', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setCart(updated);
      setPreview(null);
      notify(`Applied reward voucher ${code}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid voucher code.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleRemoveRewardVoucher = async () => {
    setCartBusy(true);
    try {
      const updated = await apiFetch<CartState>('/api/cart/reward', {
        method: 'DELETE',
      });
      setCart(updated);
      setPreview(null);
      notify('Reward voucher removed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove voucher.', 'error');
    } finally {
      setCartBusy(false);
    }
  };

  const handleToggleWishlistRestaurant = useCallback(
    async (restaurantId: string) => {
      try {
        const res = await apiFetch<{ saved: boolean; name: string; wishlist: WishlistPayload }>(
          '/api/wishlist/toggle',
          {
            method: 'POST',
            body: JSON.stringify({ itemType: 'restaurant', restaurantId }),
          },
        );
        setWishlist(res.wishlist);
        notify(res.saved ? `Saved ${res.name} to wishlist.` : `Removed ${res.name} from wishlist.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to update wishlist.', 'error');
      }
    },
    [notify],
  );

  const handleToggleWishlistDish = useCallback(
    async (dishId: string) => {
      try {
        const res = await apiFetch<{ saved: boolean; name: string; wishlist: WishlistPayload }>(
          '/api/wishlist/toggle',
          {
            method: 'POST',
            body: JSON.stringify({ itemType: 'dish', dishId }),
          },
        );
        setWishlist(res.wishlist);
        notify(res.saved ? `Saved ${res.name} to wishlist.` : `Removed ${res.name} from wishlist.`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Blocked by dietary guardrail.', 'error');
      }
    },
    [notify],
  );

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'genie', label: 'Genie' },
    { id: 'explore', label: 'Explore' },
    { id: 'wishlist', label: 'Wishlist' },
    { id: 'snap', label: 'Snap' },
    { id: 'group', label: 'Group' },
    { id: 'planner', label: 'Planner' },
    { id: 'rewards', label: 'Rewards' },
    { id: 'orders', label: 'Orders' },
    { id: 'mcp', label: 'MCP' },
    { id: 'profile', label: 'Profile' },
  ];

  const itemCount = cart?.totalBagCount ?? cart?.itemCount ?? 0;
  const wishlistUnread = wishlist?.unreadCount ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F6F4ED] text-[#18201C]">
        {/* Case A Google Maps Platform Demo Key Quota Banner */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Deep forest-green & cream single-row top bar */}
        <header className="no-print sticky top-0 z-40 border-b border-[#E2DFD3] bg-[#F6F4ED]/92 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => (user ? setActiveTab('dashboard') : undefined)}
                className="shrink-0 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#113C2B]"
                aria-label="Twiggy Genie Home"
              >
                <TwiggyGenieLogo variant="compact" size="md" />
              </button>

              {user && profile && (
                <button
                  type="button"
                  onClick={() => setLocationPickerOpen(true)}
                  className="hidden items-center gap-1.5 rounded-full border border-[#E2DFD3] bg-white px-3 py-1.5 text-xs font-medium text-[#113C2B] transition-colors hover:border-[#113C2B]/40 hover:bg-[#EFECE2] md:inline-flex"
                  title={profile.defaultAddressText}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#113C2B]" />
                  <span className="max-w-[130px] truncate">{profile.city}</span>
                </button>
              )}
            </div>

            {user ? (
              <>
                <nav className="flex items-center gap-3.5 overflow-x-auto lg:gap-4" aria-label="Primary">
                  {navItems.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`relative shrink-0 whitespace-nowrap py-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B] ${
                          active ? 'text-[#113C2B]' : 'text-[#55615B] hover:text-[#113C2B]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {item.label}
                          {item.id === 'wishlist' && wishlistUnread > 0 && (
                            <span
                              title={`${wishlistUnread} new wishlist alert${wishlistUnread === 1 ? '' : 's'}`}
                              className="inline-block h-1.5 w-1.5 rounded-full bg-[#C2410C]"
                            />
                          )}
                        </span>
                        {active && (
                          <motion.span
                            layoutId="header-active-underline"
                            transition={SPRING_SNAPPY}
                            className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#113C2B]"
                          />
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLocationPickerOpen(true)}
                    aria-label="Change delivery location"
                    className="rounded-full border border-[#E2DFD3] bg-white p-2 text-[#113C2B] transition-colors hover:bg-[#EFECE2] md:hidden"
                  >
                    <MapPin className="h-4 w-4" />
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setCartOpen(true)}
                    className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#113C2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1B543D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Bag</span>
                    <motion.span
                      key={itemCount}
                      initial={{ scale: 1.35 }}
                      animate={{ scale: 1 }}
                      transition={SPRING_SNAPPY}
                      className="font-mono tabular-nums text-[#84CC16]"
                    >
                      {itemCount}
                    </motion.span>
                  </motion.button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    title="Sign out"
                    aria-label="Sign out"
                    className="shrink-0 rounded-full border border-[#E2DFD3] bg-white p-2 text-[#55615B] transition-colors hover:border-[#113C2B]/30 hover:bg-[#EFECE2] hover:text-[#113C2B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex shrink-0 items-center gap-6">
                <button
                  type="button"
                  onClick={() => setAuthModalMode('login')}
                  className="shrink-0 whitespace-nowrap text-sm font-medium text-[#55615B] transition-colors hover:text-[#113C2B] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#113C2B]"
                >
                  Sign in
                </button>
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setAuthModalMode('register')}
                  className="shrink-0 whitespace-nowrap rounded-full bg-[#113C2B] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1B543D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#113C2B]"
                >
                  Get started
                </motion.button>
              </div>
            )}
          </div>
        </header>

        <main className="no-print">
          {!authReady ? (
            <div className="flex h-[65vh] flex-col items-center justify-center gap-3">
              <motion.div
                animate={{ opacity: [0.45, 1, 0.45] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                className="font-display text-2xl font-medium tracking-tight text-[#113C2B]"
              >
                Twiggy Genie
              </motion.div>
              <p className="text-xs text-[#55615B]">Preparing your table...</p>
            </div>
          ) : !user || !profile ? (
            <LandingView onOpenAuth={(mode) => setAuthModalMode(mode)} />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={activeTab} {...pageTransition}>
                {activeTab === 'dashboard' && (
                  <DashboardView
                    user={user}
                    profile={profile}
                    cart={cart}
                    onNavigate={setActiveTab}
                    onOpenCart={() => setCartOpen(true)}
                    onOpenOrder={(orderId) => {
                      setHighlightOrderId(orderId);
                      setActiveTab('orders');
                    }}
                    onOpenInvoice={(orderId) => void openInvoiceByOrderId(orderId)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'genie' && (
                  <GenieChatView
                    profile={profile}
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onOrderPlaced={(order) => {
                      setHighlightOrderId(order.id);
                      notify(
                        `Order ${order.id} placed at ${order.restaurantName}.`,
                        'ok',
                        order.id,
                      );
                      void openInvoiceByOrderId(order.id);
                    }}
                    onOpenInvoice={(orderId) => void openInvoiceByOrderId(orderId)}
                  />
                )}
                {activeTab === 'explore' && (
                  <ExploreView
                    profile={profile}
                    user={user}
                    orders={orders}
                    savedRestaurantIds={wishlist?.restaurantIds ?? []}
                    savedDishIds={wishlist?.dishIds ?? []}
                    onToggleWishlistRestaurant={handleToggleWishlistRestaurant}
                    onToggleWishlistDish={handleToggleWishlistDish}
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'wishlist' && (
                  <WishlistView
                    wishlist={wishlist}
                    loading={wishlistLoading}
                    onWishlistUpdated={setWishlist}
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onOpenCart={() => setCartOpen(true)}
                    onExplore={() => setActiveTab('explore')}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'snap' && (
                  <SnapOrderView
                    profile={profile}
                    savedDishIds={wishlist?.dishIds ?? []}
                    onToggleWishlistDish={handleToggleWishlistDish}
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'group' && (
                  <GroupFeastView
                    profile={profile}
                    userId={user.id}
                    initialInviteCode={pendingGroupInvite}
                    onClearInitialInvite={() => setPendingGroupInvite(null)}
                    onOpenInvoice={(orderId) => void openInvoiceByOrderId(orderId)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'planner' && (
                  <FoodPlannerView
                    profile={profile}
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onOpenCart={() => setCartOpen(true)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'rewards' && (
                  <RewardsView
                    onCartUpdated={(c) => {
                      setCart(c);
                      setPreview(null);
                    }}
                    onOpenCart={() => setCartOpen(true)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'orders' && (
                  <OrdersView
                    highlightOrderId={highlightOrderId}
                    onOpenInvoice={(orderId) => void openInvoiceByOrderId(orderId)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
                {activeTab === 'mcp' && (
                  <McpGuideView onNotify={(msg, tone) => notify(msg, tone)} />
                )}
                {activeTab === 'profile' && (
                  <ProfileView
                    user={user}
                    profile={profile}
                    addresses={addresses}
                    onUpdated={loadSessionData}
                    onOpenInvoice={(orderId) => void openInvoiceByOrderId(orderId)}
                    onOpenLocationPicker={() => setLocationPickerOpen(true)}
                    onNotify={(msg, tone) => notify(msg, tone)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>

        <CartDrawer
          open={cartOpen}
          cart={cart}
          busy={cartBusy}
          onClose={() => setCartOpen(false)}
          onUpdateQty={handleUpdateQty}
          onClear={handleClearCart}
          onSwitchCart={handleSwitchCart}
          onDeleteRestaurantCart={handleDeleteRestaurantCart}
          onSetCoins={handleSetCoins}
          onProceedToCheckout={handleProceedToCheckout}
          onApplyReward={handleApplyRewardVoucher}
          onRemoveReward={handleRemoveRewardVoucher}
        />

        <AnimatePresence>
          {locationPickerOpen && user && profile && (
            <LocationPickerModal
              profile={profile}
              addresses={addresses}
              activeRestaurant={cart?.restaurant}
              onClose={() => setLocationPickerOpen(false)}
              onLocationUpdated={(data) => {
                setProfile(data.profile);
                setAddresses(data.addresses);
                setCart(data.cart);
                setPreview(null);
              }}
              onNotify={(msg, tone) => notify(msg, tone)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {checkoutOpen && user && cart && preview && (
            <CheckoutModal
              cart={cart}
              preview={preview}
              userEmail={user.email}
              userName={user.name}
              busy={cartBusy}
              onClose={() => setCheckoutOpen(false)}
              onChangeLocation={() => {
                setCheckoutOpen(false);
                setLocationPickerOpen(true);
              }}
              onSetCoins={handleSetCoins}
              onOrderCompleted={handleOrderCompleted}
              onNotify={(msg, tone) => notify(msg, tone)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {authModalMode && (
            <AuthModal
              initialMode={authModalMode}
              onClose={() => setAuthModalMode(null)}
              onAuthenticated={async () => {
                await loadSessionData();
                setActiveTab((prev) => (pendingGroupInvite ? 'group' : prev === 'group' ? 'group' : 'dashboard'));
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {activeInvoice && (
            <InvoiceModal
              invoice={activeInvoice}
              onClose={() => setActiveInvoice(null)}
              onDownloaded={(invNo) => notify(`Downloaded ${invNo}.pdf`)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRING_SNAPPY}
              className={`no-print fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-full border px-4 py-2.5 text-sm font-medium shadow-xl ${
                toast.tone === 'error'
                  ? 'border-[#C2410C]/30 bg-[#FFF2EB] text-[#9A3412]'
                  : 'border-[#113C2B]/20 bg-[#0B2A1E] text-white'
              }`}
            >
              {toast.tone === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#C2410C]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#84CC16]" />
              )}
              <span>{toast.message}</span>
              {toast.invoiceOrderId && (
                <button
                  type="button"
                  onClick={() => {
                    const ordId = toast.invoiceOrderId!;
                    setToast(null);
                    void openInvoiceByOrderId(ordId);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#84CC16] px-2.5 py-1 text-xs font-semibold text-[#0B2A1E] transition-colors hover:bg-[#9BE22B]"
                >
                  <FileText className="h-3 w-3" />
                  Bill
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
