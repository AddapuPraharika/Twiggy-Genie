import { motion } from "framer-motion";
import { ArrowRight, Bike, MapPin, MessageCircle, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../components/Layout";
import { RouteDots } from "../components/RouteDots";
import { useAuth } from "../context/AuthContext";
const Hero3D = lazy(() => import("../components/Scene3D").then((m) => ({ default: m.Hero3D })));

const features = [
  { Icon: MessageCircle, t: "Same-day appetite", d: "Say what you want — spicy, under ₹300, no peanuts — and Genie finds it in seconds." },
  { Icon: ShieldCheck, t: "Safe by construction", d: "Allergens and diet are enforced by the server. Unsafe dishes can't reach your cart." },
  { Icon: Bike, t: "Scheduled & tracked", d: "Watch your order move from kitchen to doorstep on a live, real-time timeline." },
  { Icon: Zap, t: "You confirm, always", d: "Every order starts as a preview. Nothing is placed without your explicit yes." },
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen overflow-hidden">
      {/* angled corner band, echoing the reference template's diagonal yellow/orange strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-28 bg-diag-band corner-banner sm:h-36" />
      <header className="relative mx-auto flex max-w-7xl items-center justify-between px-4 py-5">
        <Logo />
        <div className="flex gap-2">{user ? <Link to="/genie" className="btn-primary">Open Genie</Link> : <><Link to="/login" className="btn-ghost">Log in</Link><Link to="/signup" className="btn-primary">Get started</Link></>}</div>
      </header>

      <section className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-10 pt-10 lg:grid-cols-2">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <p className="font-hand text-2xl text-ink-700">Hungry right now?</p>
          <h1 className="mt-1 text-6xl font-bold leading-[0.95] sm:text-7xl"><span className="text-ink-900">Order</span><br /><span className="headline">Delivery</span></h1>
          <p className="mt-5 max-w-md font-hand text-2xl text-ink-700">Presented by your Genie — just ask, we handle the rest.</p>
          <RouteDots className="mt-2 h-20 w-full max-w-sm" />
          <div className="mt-2 flex flex-wrap gap-3"><Link to={user ? "/genie" : "/signup"} className="btn-primary !px-6 !py-3 text-base">Start ordering<ArrowRight size={18} /></Link><Link to="/discover" className="btn-ghost !px-6 !py-3 text-base">Browse restaurants</Link></div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15, duration: 0.5 }} className="relative">
          <Suspense fallback={<div className="h-[320px] w-full rounded-2xl bg-gradient-to-br from-sun-100 to-ember-400/20 sm:h-[420px]" />}><Hero3D className="h-[320px] w-full sm:h-[420px]" /></Suspense>
          <span className="absolute right-4 top-4 grid h-14 w-14 place-items-center rounded-full bg-chili-500 text-white shadow-glow"><Bike size={26} /></span>
          <div className="card absolute inset-x-4 bottom-0 space-y-2.5 bg-white/95 p-4 backdrop-blur">
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-ink-900 px-4 py-2 text-sm text-white">Something spicy under ₹300, vegetarian, no peanuts!</div>
            <div className="rounded-xl ring-2 ring-ember-500/50"><div className="rounded-t-lg bg-gradient-to-r from-ember-500 to-sun-500 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">Order preview</div><div className="flex justify-between p-2.5 text-sm"><span>1 × Gongura Paneer</span><b>₹240</b></div></div>
          </div>
        </motion.div>
      </section>

      {/* "Welcome to ..." band, mirroring the reference's second slide layout */}
      <section className="relative mx-auto mt-10 max-w-7xl rounded-[2rem] bg-sun-50 px-6 py-12 sm:px-12">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-4xl font-bold sm:text-5xl"><span className="text-ink-900">Welcome to</span><br /><span className="headline">Twiggy Genie</span></h2>
            <p className="mt-4 max-w-md text-ink-700">We're dedicated to getting your food to you fast, safely, and exactly the way you like it. Tell Genie your diet, your allergies, your budget — once — and every order respects it, automatically.</p>
            <Link to={user ? "/genie" : "/signup"} className="btn-primary mt-6 !px-6 !py-3 text-base">Ask Genie now<Sparkles size={18} /></Link>
          </div>
          <div className="relative mx-auto aspect-square w-full max-w-sm">
            <Suspense fallback={<div className="h-full w-full rounded-full bg-gradient-to-br from-sun-300 to-ember-400/40" />}><Hero3D className="h-full w-full" /></Suspense>
            <span className="absolute -right-2 -top-2 grid h-16 w-16 place-items-center rounded-full bg-chili-500 text-white shadow-glow"><Bike size={28} /></span>
          </div>
        </div>
      </section>

      {/* "Services We Offer" style feature cards: white, orange-outlined, rounded */}
      <section className="mx-auto max-w-7xl px-4 pb-20 pt-16">
        <h2 className="text-center text-4xl font-bold headline">Why Genie</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f, i) => (
            <motion.div key={f.t} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07 }} className="card p-5 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-sun-100 text-ember-600"><f.Icon size={22} /></span>
              <h3 className="mt-3 text-lg font-bold text-ink-900">{f.t}</h3>
              <p className="mt-1 text-sm text-ink-700">{f.d}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <footer className="relative flex items-center justify-center gap-2 border-t-2 border-sun-200 py-6 text-sm text-ink-700">
        <MapPin size={15} className="text-chili-500" />Delivering across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai & Pune
      </footer>
    </div>
  );
}
