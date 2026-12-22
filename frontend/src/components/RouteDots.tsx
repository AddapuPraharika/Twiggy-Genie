import { MapPin } from "lucide-react";

/** Decorative dotted delivery route with a pin at the end, echoing the reference template's hero graphic. */
export function RouteDots({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 110" className={className} aria-hidden fill="none">
      <path d="M8 90 C 90 10, 160 150, 240 55 S 360 10, 402 30" stroke="#2B2B2B" strokeWidth="2.5" strokeDasharray="1 11" strokeLinecap="round" />
      <circle cx="8" cy="90" r="5" fill="#2B2B2B" />
      <foreignObject x="372" y="-6" width="48" height="48"><MapPin className="h-10 w-10 text-chili-500 drop-shadow" fill="#EF3F36" strokeWidth={1.2} /></foreignObject>
    </svg>
  );
}
