import { motion } from "framer-motion";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import { useCart } from "../context/CartContext";
import type { Dish } from "../types";
import { Tilt3D } from "./Tilt3D";
import { DietMark, Eta, Rating, SpiceMeter, rupee } from "./ui";

export function DishCard({ dish, restaurantOpen = true }: { dish: Dish; restaurantOpen?: boolean }) {
  const { add } = useCart();
  const [state, setState] = useState<"idle" | "busy" | "added">("idle");
  const [err, setErr] = useState<string | null>(null);
  const onAdd = async () => {
    setState("busy"); setErr(null);
    let msg = await add(dish.id, 1);
    if (msg?.includes("another restaurant") && confirm("Your cart has items from another restaurant. Start a new cart?")) msg = await add(dish.id, 1, { replace_cart: true });
    if (msg) { setErr(msg); setState("idle"); } else { setState("added"); setTimeout(() => setState("idle"), 1400); }
  };
  return (
    <Tilt3D max={5}>
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col gap-2 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2"><DietMark type={dish.veg_type} /><div className="min-w-0"><h4 className="truncate text-sm font-semibold">{dish.name}</h4>
          <div className="mt-1 flex flex-wrap items-center gap-2"><SpiceMeter level={dish.spice_level} /><Rating value={dish.rating} /><Eta min={dish.eta_minutes} /></div></div></div>
        <div className="text-right text-base font-bold">{rupee(dish.price)}</div>
      </div>
      {dish.allergens.length > 0 && <p className="text-[11px] text-ink-700/60">Contains: {dish.allergens.map((a) => a.replace("_", " ")).join(", ")}</p>}
      <button className="btn-primary !py-2" onClick={onAdd} disabled={state === "busy" || !restaurantOpen} aria-label={`Add ${dish.name} to cart`}>
        {state === "added" ? <><Check size={16} />Added</> : <><Plus size={16} />{restaurantOpen ? "Add to cart" : "Closed"}</>}
      </button>
      {err && <p role="alert" className="text-xs text-chili-600">{err}</p>}
    </motion.div>
    </Tilt3D>
  );
}
