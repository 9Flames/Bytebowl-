import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Smartphone,
} from 'lucide-react';
import {
  type PublicReleaseStatusResponse,
  computeCountdownParts,
  formatBytes,
  formatWatDateTime,
} from '../shared/launch';
import { EASE_OUT_EXPO, ParallaxFoodPhoto } from './MotionPrimitives';
import { ByteBowlLogoMark } from './Navbar';

interface HeroSectionProps {
  status: PublicReleaseStatusResponse | null;
  loading: boolean;
  clockOffsetMs: number;
  onRefreshStatus: () => Promise<void>;
  onNavigateDownload: () => void;
  onScrollToDiscover: () => void;
}

function CountdownUnit({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[#11261B]/90 border border-[#DCE8DC]/20 px-3 py-4 sm:py-5 text-center shadow-sm">
      <div className="relative h-10 sm:h-14 flex items-center justify-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={value}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            data-testid={`countdown-${label.toLowerCase()}`}
            className="font-mono tabular-nums text-3xl sm:text-5xl font-bold text-[#F7F3E9] tracking-tight block"
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </div>
      <div className="mt-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-[#DCE8DC]/80">
        {label}
      </div>
    </div>
  );
}

export function HeroSection({
  status,
  loading,
  clockOffsetMs,
  onRefreshStatus,
  onNavigateDownload,
  onScrollToDiscover,
}: HeroSectionProps) {
  const [nowMs, setNowMs] = useState(() => Date.now() + clockOffsetMs);
  const [triggeredZeroRefresh, setTriggeredZeroRefresh] = useState(false);

  const targetMs = status?.countdownTargetMs ?? Date.parse('2026-12-15T12:00:00+01:00');

  useEffect(() => {
    setNowMs(Date.now() + clockOffsetMs);
    const interval = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [clockOffsetMs]);

  const parts = useMemo(() => computeCountdownParts(targetMs, nowMs), [targetMs, nowMs]);

  useEffect(() => {
    if (parts.isLaunched && status && !status.isLaunched && !triggeredZeroRefresh) {
      setTriggeredZeroRefresh(true);
      void onRefreshStatus();
    }
    if (!parts.isLaunched && triggeredZeroRefresh) {
      setTriggeredZeroRefresh(false);
    }
  }, [parts.isLaunched, status, triggeredZeroRefresh, onRefreshStatus]);

  const backendLaunched = status?.isLaunched ?? false;
  const isPreparing = backendLaunched && status?.state === 'preparing';
  const isPaused = backendLaunched && status?.state === 'paused';
  const canDownload = Boolean(backendLaunched && status?.state === 'available' && status.canDownload);

  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <section
      id="top"
      className="relative hero-atmosphere text-[#F7F3E9] overflow-hidden border-b border-[#343A34]/15"
    >
      <div className="hero-grid-pattern">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Column: Prominent Branding, Value Prop, Massive Launch Countdown & Primary CTA */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
              className="lg:col-span-7 space-y-7"
            >
              <div className="flex items-center gap-3">
                <ByteBowlLogoMark className="w-9 h-9 border border-[#DCE8DC]/20 rounded-[10px]" />
                <div>
                  <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#E99A45]">
                    BYTEBOWL · NIGERIAN-FIRST RECIPE DISCOVERY
                  </p>
                  <p className="text-xs text-[#DCE8DC]/75">
                    Developed by Nexora Labs · Free Android App
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.75rem] font-bold tracking-tight text-[#F7F3E9] leading-[1.06] headline-balance">
                  Good food starts with what you already have.
                </h1>

                <p className="text-base sm:text-lg text-[#DCE8DC]/90 leading-relaxed max-w-2xl">
                  ByteBowl matches the tomatoes, spices, oils, greens, and grains in your kitchen
                  against a curated Nigerian-first recipe catalogue—so you know what you can cook
                  right now.
                </p>
              </div>

              {status?.announcement && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="status"
                  className="rounded-xl bg-[#11261B]/90 border border-[#E99A45]/45 px-4 py-3 text-sm text-[#F7F3E9] max-w-2xl"
                >
                  <span className="font-semibold text-[#E99A45]">Launch Update: </span>
                  <span>{status.announcement}</span>
                </motion.div>
              )}

              {/* Massive Animated Countdown Centerpiece (Pre-launch) OR Official Release Banner (Post-launch) */}
              <AnimatePresence mode="wait">
                {!backendLaunched ? (
                  <motion.div
                    key="hero-prelaunch-countdown"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
                    className="space-y-4 max-w-2xl"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#DCE8DC]">
                      <span className="inline-flex items-center gap-2 font-semibold text-[#E99A45]">
                        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>OFFICIAL LAUNCH COUNTDOWN</span>
                      </span>
                      <span className="font-medium text-[#F7F3E9]">
                        {status
                          ? formatWatDateTime(status.launchTimestamp)
                          : '15 December 2026, 12:00 PM WAT'}
                      </span>
                    </div>

                    <div
                      data-testid="countdown-timer"
                      aria-label="Time remaining until ByteBowl launch"
                      className="grid grid-cols-4 gap-2.5 sm:gap-4"
                    >
                      <CountdownUnit label="Days" value={pad(parts.days)} />
                      <CountdownUnit label="Hours" value={pad(parts.hours)} />
                      <CountdownUnit label="Minutes" value={pad(parts.minutes)} />
                      <CountdownUnit label="Seconds" value={pad(parts.seconds)} />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="hero-postlaunch-live"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
                    className="rounded-2xl bg-[#11261B]/95 border border-[#E99A45]/40 p-5 sm:p-6 space-y-3 max-w-2xl"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#E99A45]">
                        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                        <span>OFFICIAL ANDROID LAUNCH LIVE</span>
                      </span>
                      {canDownload && status?.release && (
                        <span className="font-mono tabular-nums text-xs text-[#DCE8DC]">
                          v{status.release.version} · {formatBytes(status.release.fileSizeBytes)} ·{' '}
                          {status.release.minAndroidVersion}
                        </span>
                      )}
                    </div>

                    {isPreparing ? (
                      <p
                        data-testid="preparing-message"
                        className="text-sm sm:text-base text-[#F7F3E9] font-medium leading-relaxed"
                      >
                        Download preparation in progress. Please check back shortly.
                      </p>
                    ) : (
                      <p className="text-sm sm:text-base text-[#DCE8DC] leading-relaxed">
                        {status?.message}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Action Controls */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {loading ? (
                  <div className="h-13 w-64 rounded-xl bg-[#DCE8DC]/15 animate-pulse" />
                ) : !backendLaunched ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    data-testid="launch-download-button"
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#D2D4D0] text-[#454B45] text-sm font-bold tracking-wide cursor-not-allowed select-none whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>DOWNLOAD AVAILABLE AT LAUNCH</span>
                  </button>
                ) : canDownload && status?.release ? (
                  <motion.a
                    href="/api/release/download"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    data-testid="launch-download-button"
                    className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#E99A45] hover:bg-[#dc8d39] text-[#193628] text-sm font-bold tracking-wide transition-colors shadow-md whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>DOWNLOAD BYTEBOWL APK</span>
                  </motion.a>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    data-testid="launch-download-button"
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#D2D4D0] text-[#454B45] text-sm font-bold tracking-wide cursor-not-allowed select-none whitespace-nowrap"
                  >
                    <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{isPaused ? 'DOWNLOADS TEMPORARILY PAUSED' : 'PREPARING RELEASE'}</span>
                  </button>
                )}

                <motion.button
                  type="button"
                  whileHover={{ x: 2 }}
                  onClick={onScrollToDiscover}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-[#F7F3E9] hover:text-[#E99A45] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Try live kitchen matcher</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </motion.button>

                <button
                  type="button"
                  onClick={onNavigateDownload}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DCE8DC]/85 hover:text-[#F7F3E9] underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Release notes &amp; install guide</span>
                </button>
              </div>
            </motion.div>

            {/* Right Column: Cinematic Culinary Hero Visual + Editorial Release Summary Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1, ease: EASE_OUT_EXPO }}
              className="lg:col-span-5 space-y-5"
            >
              <div className="relative">
                <ParallaxFoodPhoto
                  src="/src/assets/images/hero_nigerian_table_1796746236889.jpg"
                  alt="Smoky Nigerian Jollof rice, golden fried plantains, suya skewers, and fresh kitchen herbs"
                  fallbackTitle="Nigerian Home Cooking Spread"
                  aspectClass="aspect-[4/3]"
                  className="border-[#DCE8DC]/20 shadow-2xl"
                  eager
                />

                <div className="mt-4 rounded-2xl bg-[#F7F3E9] text-[#343A34] p-5 sm:p-6 shadow-xl border border-[#343A34]/10 grid grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#244B38]">Ready to Cook</p>
                    <p className="text-[11px] sm:text-xs text-[#343A34]/75 mt-1 leading-snug">
                      100% pantry match dishes right away
                    </p>
                  </div>
                  <div className="border-l border-[#343A34]/10 pl-3">
                    <p className="text-xs font-bold text-[#244B38]">Smart Swaps</p>
                    <p className="text-[11px] sm:text-xs text-[#343A34]/75 mt-1 leading-snug">
                      Local ingredient alternatives inside
                    </p>
                  </div>
                  <div className="border-l border-[#343A34]/10 pl-3">
                    <p className="text-xs font-bold text-[#244B38]">Free APK</p>
                    <p className="text-[11px] sm:text-xs text-[#343A34]/75 mt-1 leading-snug">
                      Zero paywall or cart checkout
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
