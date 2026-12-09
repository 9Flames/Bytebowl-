import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  aspectClass?: string;
  eager?: boolean;
}

export function ImageWithFallback({
  src,
  alt,
  className = '',
  fallbackTitle,
  aspectClass = '',
  eager = false,
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#DCE8DC] text-[#244B38] p-6 text-center ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-8 h-8 mb-2 opacity-70" aria-hidden="true" />
        <p className="text-sm font-medium">{fallbackTitle || alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
      className={`${aspectClass} ${className}`}
    />
  );
}
