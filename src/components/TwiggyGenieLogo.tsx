import React from 'react';

interface TwiggyGenieLogoProps {
  variant?: 'horizontal' | 'compact' | 'icon' | 'stacked';
  theme?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  className?: string;
}

export function TwiggyGenieMark({
  size = 40,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        {/* Deep forest green gradient for leaf body */}
        <linearGradient id="tg-leaf-grad" x1="6" y1="42" x2="34" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B3824" />
          <stop offset="55%" stopColor="#145C3D" />
          <stop offset="100%" stopColor="#258257" />
        </linearGradient>

        {/* Fresh lime gradient for leaf inner edge & vein */}
        <linearGradient id="tg-lime-grad" x1="10" y1="36" x2="38" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#82C439" />
          <stop offset="100%" stopColor="#A8D96C" />
        </linearGradient>

        {/* Warm vibrant orange for culinary aroma cloche & flame */}
        <linearGradient id="tg-aroma-grad" x1="16" y1="34" x2="42" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EA580C" />
          <stop offset="60%" stopColor="#FF914D" />
          <stop offset="100%" stopColor="#FDBA74" />
        </linearGradient>

        {/* Golden sparkle gradient for AI star */}
        <linearGradient id="tg-sparkle-grad" x1="32" y1="4" x2="44" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="60%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#FF914D" />
        </linearGradient>
      </defs>

      {/* Background Soft Ambient Plate (Circle) */}
      <circle cx="24" cy="24" r="22" fill="#145C3D" fillOpacity="0.08" />

      {/* Main Fresh Green Leaf (curves smoothly from base to crest) */}
      <path
        d="M10 38C10 38 10 24 20 14C27 7 35 6 35 6C35 6 36 15 28 24C21 31 12 36 10 38Z"
        fill="url(#tg-leaf-grad)"
      />

      {/* Fresh Lime Inner Crescent (organic vein structure) */}
      <path
        d="M12 36C15 28 22 20 28 15C32 11 34 8 34 8C33 11 30 18 24 25C18 31 13 35 12 36Z"
        fill="url(#tg-lime-grad)"
        fillOpacity="0.85"
      />

      {/* Food Cloche & Aroma Swirl (Culinary Element) in Warm Orange */}
      <path
        d="M16 35C19 36 28 36 33 33C37.5 30.3 39 25 36.5 20.5C34.5 16.9 29.8 16.5 28.5 20C27.2 23.5 30.5 26.5 33.5 26C35 25.8 35.8 24.8 35.8 24.8"
        stroke="url(#tg-aroma-grad)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Chef Fork & Spoon micro-accent silhouette curve */}
      <circle cx="25.5" cy="29.5" r="2.2" fill="#FF914D" />

      {/* Elegant AI Sparkle Star (4-point Genie Magic Star) */}
      <path
        d="M38 5C38.3 8.2 40.8 10.7 44 11C40.8 11.3 38.3 13.8 38 17C37.7 13.8 35.2 11.3 32 11C35.2 10.7 37.7 8.2 38 5Z"
        fill="url(#tg-sparkle-grad)"
      />

      {/* Secondary micro-sparkle */}
      <path
        d="M43 19C43.2 20.6 44.4 21.8 46 22C44.4 22.2 43.2 23.4 43 25C42.8 23.4 41.6 22.2 40 22C41.6 21.8 42.8 20.6 43 19Z"
        fill="#A8D96C"
      />
    </svg>
  );
}

export function TwiggyGenieLogo({
  variant = 'horizontal',
  theme = 'light',
  size = 'md',
  showTagline = true,
  className = '',
}: TwiggyGenieLogoProps) {
  const isDark = theme === 'dark';

  // Size configurations
  const dimensions = {
    sm: { markSize: 28, titleSize: 'text-base', taglineSize: 'text-[9px]', gap: 'gap-2' },
    md: { markSize: 36, titleSize: 'text-xl', taglineSize: 'text-[10px]', gap: 'gap-2.5' },
    lg: { markSize: 44, titleSize: 'text-2xl', taglineSize: 'text-xs', gap: 'gap-3' },
    xl: { markSize: 56, titleSize: 'text-3xl', taglineSize: 'text-sm', gap: 'gap-3.5' },
  }[size];

  // Palette classes
  const brandPrimaryColor = isDark ? 'text-white' : 'text-[#145C3D]';
  const brandGenieColor = isDark ? 'text-[#A8D96C]' : 'text-[#145C3D]';
  const sparkleDotColor = 'text-[#FF914D]';
  const tagColor = isDark ? 'text-[#A8D96C]/90' : 'text-[#FF914D]';

  if (variant === 'icon') {
    return (
      <div className={`inline-flex items-center justify-center ${className}`}>
        <TwiggyGenieMark size={dimensions.markSize} />
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={`inline-flex items-center ${dimensions.gap} ${className}`}>
        <TwiggyGenieMark size={dimensions.markSize} />
        <span className={`font-display font-bold tracking-tight ${dimensions.titleSize} ${brandPrimaryColor}`}>
          Twiggy<span className="text-[#FF914D]">.</span><span className={isDark ? 'text-[#A8D96C]' : 'text-[#145C3D]'}>Genie</span>
        </span>
      </div>
    );
  }

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <div className="relative mb-2 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-[#A8D96C]/20 blur-md" />
          <TwiggyGenieMark size={dimensions.markSize * 1.3} className="relative z-10" />
        </div>
        <div className="flex items-baseline">
          <span className={`font-display font-extrabold tracking-tight ${dimensions.titleSize} ${brandPrimaryColor}`}>
            TWIGGY
          </span>
          <span className={`font-display font-extrabold tracking-tight ${dimensions.titleSize} ml-1.5 ${brandGenieColor}`}>
            GENIE
          </span>
          <span className={`ml-0.5 font-bold ${dimensions.titleSize} ${sparkleDotColor}`}>✦</span>
        </div>
        {showTagline && (
          <p className={`font-mono font-semibold uppercase tracking-[0.18em] ${dimensions.taglineSize} ${tagColor} mt-1`}>
            Cravings Meet Intelligence
          </p>
        )}
      </div>
    );
  }

  // Default 'horizontal'
  return (
    <div className={`inline-flex items-center ${dimensions.gap} ${className}`}>
      <TwiggyGenieMark size={dimensions.markSize} />
      <div className="flex flex-col justify-center">
        <div className="flex items-baseline leading-none">
          <span className={`font-display font-extrabold tracking-tight ${dimensions.titleSize} ${brandPrimaryColor}`}>
            TWIGGY
          </span>
          <span className={`font-display font-extrabold tracking-tight ${dimensions.titleSize} ml-1.5 ${brandGenieColor}`}>
            GENIE
          </span>
          <span className={`ml-0.5 font-bold ${dimensions.titleSize} ${sparkleDotColor}`}>✦</span>
        </div>
        {showTagline && (
          <span className={`font-mono font-semibold uppercase tracking-[0.16em] ${dimensions.taglineSize} ${tagColor} mt-0.5 leading-none`}>
            Cravings Meet Intelligence
          </span>
        )}
      </div>
    </div>
  );
}
