import Link from 'next/link';
import { Mail, MessageCircle, Phone, Sprout, Store } from 'lucide-react';

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-seedora-950 text-seedora-cream/85 border-t border-seedora-800 mt-auto pb-20 md:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        {/* Brand */}
        <div className="sm:col-span-2 space-y-3">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <img
              src="/seedora-logo.png"
              alt="Seedora"
              className="h-10 w-auto rounded-md object-contain"
            />
          </Link>
          <p className="text-xs sm:text-sm text-seedora-cream/75 leading-relaxed max-w-md">
            متجر <strong>Seedora</strong> المتخصص في توفير المستلزمات الزراعية عالية الجودة: الأدوات الزراعية، البذور المنتقاة، الأسمدة المتوازنة والعضوية، ومبيدات وقاية النبات المعتمدة.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-2.5">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-seedora-cream hover:bg-seedora-creamDark text-seedora-950 text-xs sm:text-sm font-extrabold transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>دردشة مباشرة مع الإدارة</span>
            </Link>
            <a
              href="https://wa.me/972598410032"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-extrabold transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>واتساب:</span>
              <span dir="ltr">+972 59-841-0032</span>
            </a>
            <a
              href="mailto:support@seedora-ps.com"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-seedora-cream/30 text-seedora-cream text-xs sm:text-sm font-extrabold transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>الدعم:</span>
              <span dir="ltr">support@seedora-ps.com</span>
            </a>
          </div>
        </div>

        {/* Quick Links (Public Only — No Admin Link) */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold text-seedora-cream">روابط سريعة</h3>
          <ul className="space-y-2 text-xs sm:text-sm">
            <li>
              <Link href="/" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <Store className="w-4 h-4 text-seedora-cream/70" />
                <span>المتجر الرئيسي</span>
              </Link>
            </li>
            <li>
              <Link href="/contact" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-seedora-cream/70" />
                <span>صفحة التواصل والدردشة</span>
              </Link>
            </li>
          </ul>
        </div>

        {/* Categories */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold text-seedora-cream">الأقسام الزراعية</h3>
          <ul className="space-y-2 text-xs sm:text-sm text-seedora-cream/75">
            <li>
              <Link href="/#catalog" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <Sprout className="w-3.5 h-3.5 text-seedora-cream/60" />
                <span>الأدوات الزراعية</span>
              </Link>
            </li>
            <li>
              <Link href="/#catalog" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <Sprout className="w-3.5 h-3.5 text-seedora-cream/60" />
                <span>البذور والشتلات</span>
              </Link>
            </li>
            <li>
              <Link href="/#catalog" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <Sprout className="w-3.5 h-3.5 text-seedora-cream/60" />
                <span>الأسمدة والمغذيات</span>
              </Link>
            </li>
            <li>
              <Link href="/#catalog" className="hover:text-seedora-cream transition-colors inline-flex items-center gap-2">
                <Sprout className="w-3.5 h-3.5 text-seedora-cream/60" />
                <span>المبيدات ووقاية النبات</span>
              </Link>
            </li>
          </ul>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="border-t border-seedora-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col items-center justify-center text-center gap-2">
          <p className="text-sm sm:text-base font-bold text-seedora-cream/90">
            تصميم وتطوير:{' '}
            <a
              href="https://ahmad-eideh-portfolio.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-base sm:text-lg text-sky-400 hover:text-sky-300 font-extrabold underline-offset-4 hover:underline transition-colors"
            >
              أحمد كامل عيده
            </a>
          </p>
          <span className="text-xs text-seedora-cream/60">&copy; {year} Seedora — جميع الحقوق محفوظة.</span>
        </div>
      </div>
    </footer>
  );
}
