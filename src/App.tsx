import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { HeroSection } from './components/HeroSection';
import { HomeSections } from './components/HomeSections';
import { Navbar } from './components/Navbar';
import { WorkflowSection } from './components/WorkflowSection';
import { type PublicReleaseStatusResponse } from './shared/launch';
import { AdminPage } from './pages/AdminPage';
import { DownloadPage } from './pages/DownloadPage';
import { LegalPage } from './pages/LegalPages';

function normalizePath(pathname: string, hash = '', search = ''): string {
  const hashClean = hash.replace(/^#/, '').replace(/\/+$/, '');
  if (hashClean === '/admin' || hashClean.startsWith('/admin/')) {
    return '/admin';
  }
  const params = new URLSearchParams(search);
  if (params.has('admin') || params.get('page') === 'admin') {
    return '/admin';
  }

  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return '/admin';
  }
  if (clean === '/download' || clean === '/privacy' || clean === '/terms') {
    return clean;
  }
  return '/';
}

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(window.location.pathname, window.location.hash, window.location.search)
  );
  const [releaseStatus, setReleaseStatus] = useState<PublicReleaseStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const fetchReleaseStatus = useCallback(async () => {
    try {
      setStatusError(null);
      const clientBefore = Date.now();
      const res = await fetch('/api/release/public', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Unable to check ByteBowl launch availability.');
      }
      const data = (await res.json()) as PublicReleaseStatusResponse;
      const clientMid = Math.round((clientBefore + Date.now()) / 2);
      setClockOffsetMs(data.serverNowMs - clientMid);
      setReleaseStatus(data);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to reach ByteBowl release service.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReleaseStatus();
  }, [fetchReleaseStatus]);

  useEffect(() => {
    const syncRoute = () => {
      setCurrentPath(
        normalizePath(window.location.pathname, window.location.hash, window.location.search)
      );
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const navigate = useCallback((path: string, hash?: string) => {
    const targetPath = normalizePath(path);
    const fullUrl = hash ? `${targetPath}${hash}` : targetPath;
    if (window.location.pathname !== targetPath || window.location.hash !== (hash || '')) {
      window.history.pushState({}, '', fullUrl);
    }
    setCurrentPath(targetPath);

    if (hash) {
      const id = hash.replace(/^#/, '');
      window.requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const canDownload = Boolean(releaseStatus?.isLaunched && releaseStatus.canDownload);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F7F3E9] text-[#343A34] overflow-x-clip">
        <Navbar
          currentPath={currentPath}
          canDownload={canDownload}
          onNavigate={navigate}
        />

        <AnimatePresence mode="wait">
          {currentPath === '/admin' ? (
            <motion.div
              key="route-admin"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1"
            >
              <AdminPage
                clockOffsetMs={clockOffsetMs}
                onReleaseStatusChanged={fetchReleaseStatus}
                onNavigateHome={() => navigate('/', '#top')}
              />
            </motion.div>
          ) : currentPath === '/download' ? (
            <motion.div
              key="route-download"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1"
            >
              <DownloadPage
                status={releaseStatus}
                loading={statusLoading}
                error={statusError}
                onRetry={fetchReleaseStatus}
                onNavigateHome={() => navigate('/', '#top')}
              />
            </motion.div>
          ) : currentPath === '/privacy' || currentPath === '/terms' ? (
            <motion.div
              key={`route-${currentPath}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1"
            >
              <LegalPage
                mode={currentPath === '/privacy' ? 'privacy' : 'terms'}
                onNavigateHome={() => navigate('/', '#top')}
              />
            </motion.div>
          ) : (
            <motion.main
              key="route-home"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1"
            >
              <HeroSection
                status={releaseStatus}
                loading={statusLoading}
                clockOffsetMs={clockOffsetMs}
                onRefreshStatus={fetchReleaseStatus}
                onNavigateDownload={() => navigate('/download')}
                onScrollToDiscover={() => navigate('/', '#how-it-works')}
              />

              <WorkflowSection />

              <HomeSections onNavigate={navigate} />
            </motion.main>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
