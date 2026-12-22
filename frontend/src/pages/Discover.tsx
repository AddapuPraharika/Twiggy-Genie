import { Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { RestaurantCard } from "../components/RestaurantCard";
import { ErrorNote, Spinner } from "../components/ui";
import { api } from "../services/api";
import type { SearchResult } from "../types";

const CUISINES = ["", "Biryani", "South Indian", "Chinese", "Street Food", "Healthy", "North Indian", "Seafood", "Desserts"];

export default function Discover() {
  const [f, setF] = useState({ query: "", cuisine: "", max_price: "", min_rating: "", max_eta_minutes: "", min_spice: "", open_only: true });
  const [res, setRes] = useState<SearchResult | null>(null); const [err, setErr] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => { api.search({ ...f, limit: 20 }).then((r) => { setRes(r); setErr(null); }).catch((e: Error) => setErr(e.message)).finally(() => setLoading(false)); }, 250);
    return () => clearTimeout(t);
  }, [f]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  return (
    <div className="space-y-5">
      <div><h1 className="text-3xl font-bold">Discover</h1><p className="text-sm text-ink-700">Only dishes that fit your diet and allergies are shown{res ? ` · ${res.applied_filters.city as string}` : ""}.</p></div>
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <label className="relative sm:col-span-2"><span className="sr-only">Search dishes</span><Search size={16} className="absolute left-3 top-3.5 text-ink-700/50" /><input className="input !pl-9" placeholder="Search a dish, e.g. paneer" value={f.query} onChange={set("query")} /></label>
        <label><span className="sr-only">Cuisine</span><select className="input" value={f.cuisine} onChange={set("cuisine")}>{CUISINES.map((c) => <option key={c} value={c}>{c || "Any cuisine"}</option>)}</select></label>
        <label><span className="sr-only">Max price</span><input className="input" type="number" min={1} placeholder="Max ₹ per dish" value={f.max_price} onChange={set("max_price")} /></label>
        <label><span className="sr-only">Max delivery time</span><input className="input" type="number" min={1} placeholder="Max minutes" value={f.max_eta_minutes} onChange={set("max_eta_minutes")} /></label>
        <label><span className="sr-only">Minimum rating</span><select className="input" value={f.min_rating} onChange={set("min_rating")}><option value="">Any rating</option><option value="4">4.0+</option><option value="4.5">4.5+</option></select></label>
        <label className="flex items-center gap-2 text-sm"><SlidersHorizontal size={15} /><input type="checkbox" checked={f.min_spice === "3"} onChange={(e) => setF({ ...f, min_spice: e.target.checked ? "3" : "" })} />Spicy only</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.open_only} onChange={set("open_only")} />Open now only</label>
      </div>
      {err && <ErrorNote>{err}</ErrorNote>}
      {loading && !res ? <Spinner label="Finding restaurants" /> : <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${loading ? "opacity-60" : ""}`}>{res?.restaurants.map((r) => <RestaurantCard key={r.id} r={r} />)}</div>}
      {res && res.count === 0 && !loading && <div className="card p-8 text-center text-ink-700">No restaurants match. Try relaxing a filter.</div>}
    </div>
  );
}
