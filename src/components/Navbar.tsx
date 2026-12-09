import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Lock, Menu, X } from 'lucide-react';

interface NavbarProps {
  currentPath: string;
  canDownload: boolean;
  onNavigate: (path: string, hash?: string) => void;
}

const NAV_LINKS = [
  { label: 'Home', path: '/', hash: '#top' },
  { label: 'How It Works', path: '/', hash: '#how-it-works' },
  { label: 'Discover', path: '/', hash: '#discover' },
  { label: 'BB Plus', path: '/', hash: '#bb-plus' },
  { label: 'Community', path: '/', hash: '#community' },
  { label: 'Partnerships', path: '/', hash: '#partnerships' },
  { label: 'Support', path: '/', hash: '#support' },
];

export function ByteBowlLogoMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="#244B38" />
      <path
        d="M8.5 17.5C8.5 22.7467 12.7533 27 18 27C23.2467 27 27.5 22.7467 27.5 17.5H8.5Z"
        fill="#F7F3E9"
      />
      <path
        d="M18 14.5C18 11.2 20.4 8.8 23.8 8.8C23.8 12.1 21.4 14.5 18 14.5Z"
        fill="#E99A45"
      />
      <path
        d="M18 14.5C18 11.8 15.8 9.8 13 9.8C13 12.5 15.1 14.5 18 14.5Z"
        fill="#DCE8DC"
      />
    </svg>
  );
}

export function Navbar({ currentPath, canDownload, onNavigate }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLinkClick = (path: string, hash?: string) => {
    setMobileOpen(false);
    onNavigate(path, hash);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F7F3E9]/95 backdrop-blur-md border-b border-[#343A34]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Brand Lockup */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('/', '#top');
          }}
          className="flex items-center gap-2 text-[#244B38] whitespace-nowrap shrink-0"
        >
          <ByteBowlLogoMark className="w-8 h-8 shrink-0" />
          <div className="flex items-baseline gap-2">
            <span className="font-editorial text-xl font-bold tracking-tight">ByteBowl</span>
            <span className="hidden sm:inline text-[11px] font-medium text-[#343A34]/55">
              by Nexora Labs
            </span>
          </div>
        </a>

        {/* Zone 2: Single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#343A34]/80"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.hash ? `/${item.hash}` : item.path}
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick(item.path, item.hash);
              }}
              className="hover:text-[#244B38] transition-colors whitespace-nowrap shrink-0 py-1.5 border-b-2 border-transparent hover:border-[#E99A45]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: Action + Mobile menu button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => handleLinkClick('/download')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs ${
              canDownload
                ? 'bg-[#E99A45] text-[#193628] hover:bg-[#dc8d39]'
                : 'bg-[#244B38] text-[#F7F3E9] hover:bg-[#193628]'
            }`}
          >
            {canDownload ? (
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 shrink-0 text-[#E99A45]" aria-hidden="true" />
            )}
            <span>{currentPath === '/download' ? 'Release Info' : canDownload ? 'Download APK' : 'Android Release'}</span>
          </motion.button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#343A34]/15 text-[#343A34] hover:bg-[#EFE9DA] transition-colors cursor-pointer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            aria-label="Mobile navigation"
            className="lg:hidden overflow-hidden border-t border-[#343A34]/10 bg-[#F7F3E9]"
          >
            <div className="px-4 py-4 space-y-1">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.label}
                  href={item.hash ? `/${item.hash}` : item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick(item.path, item.hash);
                  }}
                  className="block px-3 py-2.5 rounded-xl text-base font-medium text-[#343A34] hover:bg-[#EFE9DA] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
