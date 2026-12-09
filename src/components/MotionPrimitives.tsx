import { useRef, type ReactNode } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { ImageWithFallback } from './ImageWithFallback';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function RevealBlock({ children, className = '', delay = 0 }: RevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.14 }}
      transition={{ duration: 0.52, delay, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface ParallaxPhotoProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  aspectClass?: string;
  className?: string;
  eager?: boolean;
}

export function ParallaxFoodPhoto({
  src,
  alt,
  fallbackTitle,
  aspectClass = 'aspect-[16/9]',
  className = '',
  eager = false,
}: ParallaxPhotoProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-16, 16]);

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden rounded-2xl border border-[#343A34]/12 shadow-sm ${aspectClass} ${className}`}
    >
      <motion.div style={{ y }} className="w-full h-full scale-[1.08] will-change-transform">
        <ImageWithFallback
          src={src}
          alt={alt}
          fallbackTitle={fallbackTitle}
          className="w-full h-full object-cover"
          eager={eager}
        />
      </motion.div>
    </div>
  );
}
