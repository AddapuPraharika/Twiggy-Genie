import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Logo } from "../components/Layout";
import { lazy, Suspense } from "react";
const Ambient3D = lazy(() => import("../components/Scene3D").then((m) => ({ default: m.Ambient3D })));
import { ErrorNote } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { Diet } from "../types";

export const CITIES = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"];
export const DIETS: { v: Diet; l: string }[] = [{ v: "veg", l: "Vegetarian" }, { v: "jain", l: "Jain" }, { v: "eggetarian", l: "Eggetarian" }, { v: "nonveg", l: "Non-veg" }];
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export function AllergenPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return <div className="flex flex-wrap gap-2" role="group" aria-label="Allergies">{ALLERGENS.map((a) => { const on = value.includes(a); return <button type="button" key={a} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== a) : [...value, a])} className={`chip !px-3 !py-1.5 ring-1 transition ${on ? "bg-chili-500 text-white ring-chili-500" : "bg-white text-ink-700 ring-sun-400/40 hover:bg-sun-50"}`}>{a.replace("_", " ")}</button>; })}</div>;
}

function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return <div className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10">
    <Suspense fallback={null}><Ambient3D className="pointer-events-none absolute inset-0 opacity-70" /></Suspense>
    <div className="relative w-full max-w-md"><div className="mb-6 flex justify-center"><Logo /></div><div className="card bg-white/90 p-6 backdrop-blur"><h1 className="text-2xl font-bold">{title}</h1><p className="mb-5 mt-1 text-sm text-ink-700">{sub}</p>{children}</div></div>
  </div>;
}

export function Login() {
  const { login, user } = useAuth(); const nav = useNavigate(); const loc = useLocation();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? "/genie"} replace />;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { await login(email, password); nav("/genie"); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); } };
  return <Shell title="Welcome back" sub="Log in to keep ordering with Genie."><form onSubmit={submit} className="space-y-3">
    <label className="block text-sm font-medium">Email<input className="input mt-1" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    <label className="block text-sm font-medium">Password<input className="input mt-1" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    {err && <ErrorNote>{err}</ErrorNote>}<button className="btn-primary w-full" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
    <p className="text-center text-sm text-ink-700">New here? <Link className="font-semibold text-ember-600" to="/signup">Create an account</Link></p></form></Shell>;
}

export function Signup() {
  const { signup, user } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "", city: "Hyderabad", diet: "veg" as Diet, budget: "" });
  const [allergens, setAllergens] = useState<string[]>([]); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/genie" replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null);
    try { await signup({ email: f.email, password: f.password, name: f.name, profile: { diet: f.diet, allergens, city: f.city, budget: f.budget ? Number(f.budget) : null } }); nav("/genie"); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); } };
  return <Shell title="Create your account" sub="Tell Genie how you eat once. It is enforced on every order."><form onSubmit={submit} className="space-y-3">
    <label className="block text-sm font-medium">Name<input className="input mt-1" required value={f.name} onChange={set("name")} autoComplete="name" /></label>
    <label className="block text-sm font-medium">Email<input className="input mt-1" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></label>
    <label className="block text-sm font-medium">Password<input className="input mt-1" type="password" required minLength={8} value={f.password} onChange={set("password")} autoComplete="new-password" /><span className="text-xs text-ink-700">At least 8 characters</span></label>
    <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-medium">City<select className="input mt-1" value={f.city} onChange={set("city")}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block text-sm font-medium">Diet<select className="input mt-1" value={f.diet} onChange={set("diet")}>{DIETS.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}</select></label></div>
    <div><p className="mb-1.5 text-sm font-medium">Allergies</p><AllergenPicker value={allergens} onChange={setAllergens} /></div>
    <label className="block text-sm font-medium">Budget per order (₹, optional)<input className="input mt-1" type="number" min={50} value={f.budget} onChange={set("budget")} /></label>
    {err && <ErrorNote>{err}</ErrorNote>}<button className="btn-primary w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
    <p className="text-center text-sm text-ink-700">Have an account? <Link className="font-semibold text-ember-600" to="/login">Log in</Link></p></form></Shell>;
}
