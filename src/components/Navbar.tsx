'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MessageCircle, ShoppingBag, Store } from 'lucide-react';

interface NavbarProps {
  cartCount?: number;
  onOpenCart?: () => void;
}

export default function Navbar({ cartCount = 0, onOpenCart }: NavbarProps) {
  const pathname = usePathname();

  const isStore = pathname === '/';
  const isContact = pathname.startsWith('/contact');

  return (
    <>
      {/* TOP BAR */}
      <header className="sticky top-0 z-40 bg-seedora-900 text-white shadow-md border-b border-seedora-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <img
              src="/seedora-logo.png"
              alt="Seedora"
              className="h-9 sm:h-10 w-auto rounded-md object-contain"
            />
            <span className="hidden sm:inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full bg-seedora-cream/15 text-seedora-cream border border-seedora-cream/30">
              المتجر الزراعي
            </span>
          </Link>

          {/* Desktop Navigation (Public Only — No Admin Link) */}
          <nav className="hidden md:flex items-center gap-2">
            <Link
              href="/"
              className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 transition-colors ${
                isStore ? 'bg-seedora-cream text-seedora-950' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Store className="w-4 h-4" />
              <span>المتجر</span>
            </Link>

            <Link
              href="/contact"
              className={`px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-1.5 transition-colors ${
                isContact ? 'bg-seedora-cream text-seedora-950' : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              <span>تواصل ودردشة</span>
            </Link>
          </nav>

          {/* Cart / Store Action */}
          <div className="flex items-center gap-2 shrink-0">
            {onOpenCart ? (
              <button
                type="button"
                onClick={onOpenCart}
                className="bg-seedora-cream hover:bg-seedora-creamDark active:scale-95 text-seedora-950 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shadow-sm transition-all"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>السلة</span>
                <span className="bg-seedora-900 text-seedora-cream text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center">
                  {cartCount}
                </span>
              </button>
            ) : (
              <Link
                href="/"
                className="bg-seedora-cream hover:bg-seedora-creamDark text-seedora-950 px-3 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-1.5"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>تصفح المتجر</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE BOTTOM NAVIGATION BAR (Public Only — No Admin Link) */}
      <nav
        aria-label="التنقل السفلي للهواتف"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-2 h-16">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-1 text-xs font-extrabold transition-colors ${
              isStore ? 'text-seedora-900' : 'text-slate-500'
            }`}
          >
            <span className={`px-4 py-1 rounded-full ${isStore ? 'bg-seedora-100' : ''}`}>
              <Store className="w-5 h-5" />
            </span>
            <span>المتجر</span>
          </Link>

          <Link
            href="/contact"
            className={`flex flex-col items-center justify-center gap-1 text-xs font-extrabold transition-colors ${
              isContact ? 'text-seedora-900' : 'text-slate-500'
            }`}
          >
            <span className={`px-4 py-1 rounded-full ${isContact ? 'bg-seedora-100' : ''}`}>
              <MessageCircle className="w-5 h-5" />
            </span>
            <span>تواصل ودردشة</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
