import { motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  type PublicReleaseStatusResponse,
  formatBytes,
  formatWatDateTime,
} from '../shared/launch';
import { EASE_OUT_EXPO } from '../components/MotionPrimitives';

interface DownloadPageProps {
  status: PublicReleaseStatusResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => Promise<void>;
  onNavigateHome: () => void;
}

const INSTALL_STEPS = [
  {
    step: '01. Download the Official APK',
    body: 'Once the countdown reaches 15 December 2026 at 12:00 PM WAT, tap "DOWNLOAD BYTEBOWL APK" to save the official package directly from ByteBowl.',
  },
  {
    step: '02. Allow Browser Installation',
    body: 'Open the downloaded .apk file from your Android notification shade or Files app. If prompted, enable "Allow from this source" in Android Settings.',
  },
  {
    step: '03. Verify & Install ByteBowl',
    body: 'Confirm the installation prompt for ByteBowl, wait a few seconds for Android package verification, and open the app to set up your kitchen pantry.',
  },
];

export function DownloadPage({
  status,
  loading,
  error,
  onRetry,
  onNavigateHome,
}: DownloadPageProps) {
  const isLaunched = status?.isLaunched ?? false;
  const canDownload = Boolean(isLaunched && status?.canDownload && status.release);
  const isPreparing = Boolean(isLaunched && status?.state === 'preparing');

  return (
    <motion.main
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
      className="py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-10"
    >
      <div>
        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#244B38] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to ByteBowl Home</span>
        </button>

        <h1 className="font-editorial text-3xl sm:text-5xl font-bold text-[#343A34] mt-4 tracking-tight">
          Download ByteBowl for Android
        </h1>
        <p className="text-base text-[#343A34]/80 mt-3 max-w-2xl leading-relaxed">
          ByteBowl is free to download on Android—no subscription required. Official APK releases
          are verified on the server and unlock at{' '}
          {status ? formatWatDateTime(status.launchTimestamp) : '15 December 2026, 12:00 PM WAT'}.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FFFFFF] border border-red-300 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={() => void onRetry()}
            className="px-4 py-2 rounded-lg bg-[#244B38] text-[#F7F3E9] text-xs font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl bg-[#FFFFFF] border border-[#343A34]/10 p-8 animate-pulse space-y-4">
          <div className="h-6 bg-[#343A34]/10 rounded w-1/3" />
          <div className="h-4 bg-[#343A34]/10 rounded w-2/3" />
          <div className="h-12 bg-[#343A34]/10 rounded-xl w-64" />
        </div>
      ) : (
        <section
          aria-label="Latest Android release"
          className="rounded-3xl bg-[#FFFFFF] border border-[#343A34]/12 p-6 sm:p-10 space-y-6 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#343A34]/10">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-wide text-[#244B38]">
                {canDownload ? 'LATEST PUBLISHED RELEASE' : 'RELEASE STATUS'}
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#343A34]">
                {status?.release
                  ? `v${status.release.version} — ${status.release.title}`
                  : 'ByteBowl Android Release'}
              </h2>
            </div>

            {!isLaunched ? (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="py-3 px-5 rounded-xl bg-[#D2D4D0] text-[#5B605B] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>DOWNLOAD AVAILABLE AT LAUNCH</span>
              </button>
            ) : canDownload ? (
              <motion.a
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                href="/api/release/download"
                className="py-3 px-6 rounded-xl bg-[#244B38] hover:bg-[#193628] text-[#F7F3E9] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>DOWNLOAD BYTEBOWL APK</span>
              </motion.a>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="py-3 px-5 rounded-xl bg-[#D2D4D0] text-[#5B605B] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>{status?.buttonLabel || 'PREPARING RELEASE'}</span>
              </button>
            )}
          </div>

          {!isLaunched && (
            <div className="rounded-2xl bg-[#EFE9DA] p-5 text-sm text-[#343A34] flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#244B38] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{status?.message}</p>
            </div>
          )}

          {isPreparing && (
            <div className="rounded-2xl bg-[#EFE9DA] p-5 text-sm text-[#343A34] flex items-start gap-3">
              <Clock className="w-5 h-5 text-[#E99A45] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="font-medium">
                Download preparation in progress. Please check back shortly.
              </p>
            </div>
          )}

          {status?.release ? (
            <div className="space-y-6">
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                <div className="rounded-xl bg-[#F7F3E9] p-4 border border-[#343A34]/10">
                  <dt className="text-xs text-[#343A34]/65">Version</dt>
                  <dd className="font-mono tabular-nums font-semibold text-[#343A34] mt-1">
                    v{status.release.version}
                  </dd>
                </div>
                <div className="rounded-xl bg-[#F7F3E9] p-4 border border-[#343A34]/10">
                  <dt className="text-xs text-[#343A34]/65">APK Size</dt>
                  <dd className="font-mono tabular-nums font-semibold text-[#343A34] mt-1">
                    {formatBytes(status.release.fileSizeBytes)}
                  </dd>
                </div>
                <div className="rounded-xl bg-[#F7F3E9] p-4 border border-[#343A34]/10">
                  <dt className="text-xs text-[#343A34]/65">Minimum Android</dt>
                  <dd className="font-semibold text-[#343A34] mt-1">
                    {status.release.minAndroidVersion}
                  </dd>
                </div>
                <div className="rounded-xl bg-[#F7F3E9] p-4 border border-[#343A34]/10">
                  <dt className="text-xs text-[#343A34]/65">Published Date</dt>
                  <dd className="font-semibold text-[#343A34] mt-1">
                    {status.release.publishedAt
                      ? formatWatDateTime(status.release.publishedAt)
                      : 'Scheduled for Launch'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                <h3 className="text-base font-semibold text-[#343A34] flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#244B38]" aria-hidden="true" />
                  <span>Release Notes</span>
                </h3>
                <div className="rounded-2xl bg-[#F7F3E9] p-5 border border-[#343A34]/10 text-sm text-[#343A34]/85 whitespace-pre-line leading-relaxed">
                  {status.release.releaseNotes || 'Initial public Android release of ByteBowl.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#343A34]/65 font-mono">
                <ShieldCheck className="w-4 h-4 text-[#244B38]" aria-hidden="true" />
                <span>SHA-256:</span>
                <span className="break-all">{status.release.sha256}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#F7F3E9] p-6 border border-[#343A34]/10 text-sm text-[#343A34]/80">
              No public APK release has been published yet. Release details, file size, and release
              notes will appear here as soon as the ByteBowl team publishes the build.
            </div>
          )}
        </section>
      )}

      {/* Android APK Installation Guide */}
      <section aria-labelledby="install-guide-heading" className="space-y-6">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-5 h-5 text-[#244B38]" aria-hidden="true" />
          <h2 id="install-guide-heading" className="font-editorial text-2xl sm:text-3xl font-bold text-[#343A34]">
            How to install ByteBowl on Android
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {INSTALL_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl bg-[#FFFFFF] border border-[#343A34]/10 p-6 space-y-2.5"
            >
              <CheckCircle2 className="w-5 h-5 text-[#244B38]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#343A34]">{item.step}</h3>
              <p className="text-sm text-[#343A34]/80 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </motion.main>
  );
}
