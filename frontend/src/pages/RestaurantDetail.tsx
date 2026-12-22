import { ArrowLeft, EyeOff, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CartPanel } from "../components/CartPanel";
import { DishCard } from "../components/DishCard";
import { ErrorNote, Eta, Rating, RestaurantArt, Spinner } from "../components/ui";
import { api } from "../services/api";
import type { Menu } from "../types";

export default function RestaurantDetail() {
  const { id = "" } = useParams();
  const [menu, setMenu] = useState<Menu | null>(null); const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState(""); const [maxPrice, setMaxPrice] = useState(""); const [spicy, setSpicy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { api.menu(id, { query: q, max_price: maxPrice, min_spice: spicy ? 3 : "" }).then((m) => { setMenu(m); setErr(null); }).catch((e: Error) => setErr(e.message)); }, 200);
    return () => clearTimeout(t);
  }, [id, q, maxPrice, spicy]);
  if (err) return <ErrorNote>{err}</ErrorNote>;
  if (!menu) return <Spinner label="Opening the menu" />;
  const r = menu.restaurant;
  return (
    <div className="space-y-5">
      <Link to="/discover" className="inline-flex items-center gap-1 text-sm font-medium text-ink-700 hover:text-ember-600"><ArrowLeft size={15} />All restaurants</Link>
      <div className="card overflow-hidden"><RestaurantArt cuisine={r.cuisine} id={r.id} className="h-40" />
        <div className="space-y-2 p-5"><div className="flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold">{r.name}</h1><Rating value={r.rating} />{!menu.accepting_orders && <span className="chip bg-chili-500/10 text-chili-600">Closed · not taking orders</span>}</div>
          <p className="text-sm text-ink-700">{r.cuisine} · {"₹".repeat(r.price_band)} · open {r.open_hours}</p>
          <div className="flex flex-wrap gap-4 text-sm text-ink-700"><Eta min={r.eta_minutes} /><span className="inline-flex items-center gap-1"><MapPin size={14} />{r.distance_km} km away</span></div>
          <p className="text-sm">{r.description}</p>{r.description_flagged && <p className="text-xs text-sun-500">Parts of this listing were removed because they looked like instructions rather than a description.</p>}</div></div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="card flex flex-wrap items-center gap-3 p-3"><input className="input max-w-xs" placeholder="Search this menu" aria-label="Search this menu" value={q} onChange={(e) => setQ(e.target.value)} /><input className="input max-w-[150px]" type="number" min={1} placeholder="Max ₹" aria-label="Max price" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={spicy} onChange={(e) => setSpicy(e.target.checked)} />Spicy</label></div>
          {menu.excluded_count > 0 && <p className="flex items-center gap-2 rounded-xl bg-sun-100 px-3 py-2 text-sm"><EyeOff size={15} />{menu.excluded_count} dishes hidden because they don&apos;t fit your diet or allergies{menu.excluded_examples[0] ? ` (e.g. ${menu.excluded_examples[0].name})` : ""}.</p>}
          <div className="grid gap-3 sm:grid-cols-2">{menu.dishes.map((d) => <DishCard key={d.id} dish={d} restaurantOpen={menu.accepting_orders} />)}</div>
          {menu.dishes.length === 0 && <div className="card p-8 text-center text-ink-700">No dishes match these filters.</div>}
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start"><CartPanel compact /></aside>
      </div>
    </div>
  );
}
