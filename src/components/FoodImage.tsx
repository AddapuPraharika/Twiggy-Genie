import { useEffect, useState } from 'react';
import { getCategoryFallbackImageUrl } from '../lib/imageRegistry.ts';

const LOADED_IMAGE_CACHE = new Set<string>();
const FAILED_IMAGE_CACHE = new Set<string>();

interface FoodImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackCategory?: string;
  dishName?: string;
  eager?: boolean;
  onClick?: () => void;
}

export function FoodImage({
  src,
  alt,
  className = '',
  fallbackCategory,
  dishName,
  eager = false,
  onClick,
}: FoodImageProps) {
  const categoryFallback = getCategoryFallbackImageUrl(fallbackCategory, dishName);
  const initialPrimary =
    src && src.trim().length > 0 && !FAILED_IMAGE_CACHE.has(src.trim())
      ? src.trim()
      : categoryFallback;

  const [resolvedSrc, setResolvedSrc] = useState<string>(initialPrimary);
  const [loaded, setLoaded] = useState<boolean>(() => LOADED_IMAGE_CACHE.has(initialPrimary));

  useEffect(() => {
    const candidate =
      src && src.trim().length > 0 && !FAILED_IMAGE_CACHE.has(src.trim())
        ? src.trim()
        : categoryFallback;
    setResolvedSrc(candidate);
    setLoaded(LOADED_IMAGE_CACHE.has(candidate));
  }, [src, categoryFallback]);

  const handleLoad = () => {
    LOADED_IMAGE_CACHE.add(resolvedSrc);
    setLoaded(true);
  };

  const handleError = () => {
    FAILED_IMAGE_CACHE.add(resolvedSrc);
    if (resolvedSrc !== categoryFallback && !FAILED_IMAGE_CACHE.has(categoryFallback)) {
      setResolvedSrc(categoryFallback);
      setLoaded(LOADED_IMAGE_CACHE.has(categoryFallback));
    } else {
      setLoaded(true);
    }
  };

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={handleLoad}
      onError={handleError}
      onClick={onClick}
      className={`transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-85'} ${className}`}
    />
  );
}
