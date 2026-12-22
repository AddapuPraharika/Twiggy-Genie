import { useState } from "react";
import { ErrorNote } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import type { Diet } from "../types";
import { ALLERGENS, AllergenPicker, CITIES, DIETS } from "./Auth";

export default function Profile() {
  const { user, refresh } = useAuth();
  const p = user!.profile;
  const [diet, setDiet] = useState<Diet>(p.diet); const [allergens, setAllergens] = useState<string[]>(p.allergens); const [city, setCity] = useState(p.city); const [budget, setBudget] = useState(p.budget?.toString() ?? "");
  const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); setMsg(null);
    try { await api.patchProfile({ diet, allergens, city, ...(budget ? { budget: Number(budget) } : { clear_budget: true }) }); await refresh(); setMsg("Saved. Every search, cart and order now uses these."); } catch (x) { setErr((x as Error).message); } };
  return <div className="mx-auto max-w-xl space-y-4"><div><h1 className="text-3xl font-bold">{user!.name}</h1><p className="text-sm text-ink-700">{user!.email} · delivering to {user!.address?.line1}</p></div>
    <form onSubmit={save} className="card space-y-4 p-5"><h2 className="text-lg font-bold">Food preferences</h2>
      <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Diet<select className="input mt-1" value={diet} onChange={(e) => setDiet(e.target.value as Diet)}>{DIETS.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}</select></label>
        <label className="text-sm font-medium">City<select className="input mt-1" value={city} onChange={(e) => setCity(e.target.value)}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
      <div><p className="mb-1.5 text-sm font-medium">Allergies <span className="font-normal text-ink-700">({ALLERGENS.length} tracked)</span></p><AllergenPicker value={allergens} onChange={setAllergens} /></div>
      <label className="block text-sm font-medium">Budget per order (₹)<input className="input mt-1" type="number" min={50} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No limit" /></label>
      {msg && <p role="status" className="text-sm font-medium text-basil-600">{msg}</p>}{err && <ErrorNote>{err}</ErrorNote>}<button className="btn-primary">Save preferences</button></form></div>;
}
