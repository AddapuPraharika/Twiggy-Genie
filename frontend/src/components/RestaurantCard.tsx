import { motion } from "framer-motion";
import { MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import type { RestaurantMatch } from "../types";
import { Tilt3D } from "./Tilt3D";
import { Eta, Rating, RestaurantArt, rupee } from "./ui";

export function RestaurantCard({ r, compact = false }: { r: RestaurantMatch; compact?: boolean }) {
  return (
    <Tilt3D max={7}>
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -3 }} className="card overflow-hidden">
      <Link to={`/restaurants/${r.id}`} className="block focus-visible:outline-ember-500">
        <RestaurantArt cuisine={r.cuisine} id={r.id} className={compact ? "h-20" : "h-32"} />
        <div className="space-y-1.5 p-3.5">
          <div className="flex items-start justify-between gap-2"><h3 className="text-base font-bold leading-tight">{r.name}</h3><Rating value={r.rating} /></div>
          <p className="text-xs text-ink-700">{r.cuisine} · {"₹".repeat(r.price_band)}</p>
          <div className="flex items-center gap-3 text-xs text-ink-700"><Eta min={r.eta_minutes} /><span className="inline-flex items-center gap-1"><MapPin size={13} />{r.distance_km} km</span>
            {!r.is_open && <span className="chip bg-chili-500/10 text-chili-600">Closed</span>}</div>
          {r.description_flagged && <p className="text-[11px] text-sun-500">Some listing text was removed for safety.</p>}
          {!compact && r.matching_dishes.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-sun-200/60 pt-2 text-xs">{r.matching_dishes.slice(0, 2).map((d) => <li key={d.id} className="flex justify-between gap-2"><span className="truncate">{d.name}</span><b>{rupee(d.price)}</b></li>)}</ul>
          )}
        </div>
      </Link>
    </motion.div>
    </Tilt3D>
  );
}
