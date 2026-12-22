import { motion } from "framer-motion";
import { Compass, LogOut, Package, ShoppingBag, Sparkles, User as UserIcon } from "lucide-react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { Spinner } from "./ui";

export const Logo = () => <Link to="/" className="flex items-center gap-2 font-display text-xl font-bold text-ink-900"><span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-ember-500 to-sun-500 text-white shadow-glow">🛵</span>Twiggy <span className="text-ember-500">Genie</span></Link>;

export function AppLayout() {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const link = ({ isActive }: { isActive: boolean }) => `flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? "bg-ember-500/10 text-ember-600" : "text-ink-700 hover:bg-sun-200/60"}`;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-sun-200/60 bg-white/90 backdrop-blur">
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3" aria-label="Main">
          <Logo />
          <div className="hidden items-center gap-1 md:flex">
            <NavLink to="/genie" className={link}><Sparkles size={16} />Genie</NavLink><NavLink to="/discover" className={link}><Compass size={16} />Discover</NavLink>
            <NavLink to="/orders" className={link}><Package size={16} />Orders</NavLink><NavLink to="/profile" className={link}><UserIcon size={16} />Profile</NavLink>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/cart" className="btn-ghost relative !px-3" aria-label={`Cart, ${cart?.item_count ?? 0} items`}><ShoppingBag size={18} />
              {!!cart?.item_count && <motion.span key={cart.item_count} initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-ember-500 px-1 text-[11px] font-bold text-white">{cart.item_count}</motion.span>}</Link>
            <button className="btn-ghost !px-3" onClick={logout} aria-label="Log out"><LogOut size={18} /></button>
          </div>
        </nav>
        <div className="flex justify-around border-t border-sun-200/60 py-1 md:hidden">
          <NavLink to="/genie" className={link}>Genie</NavLink><NavLink to="/discover" className={link}>Discover</NavLink><NavLink to="/orders" className={link}>Orders</NavLink><NavLink to="/profile" className={link}>Profile</NavLink>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6"><Outlet /></main>
      <p className="pb-6 text-center text-xs text-ink-700/50">{user?.profile.city} · Genie never orders without your explicit confirmation</p>
    </div>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="grid min-h-screen place-items-center"><Spinner label="Warming up the kitchen" /></div>;
  return user ? <AppLayout /> : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}
