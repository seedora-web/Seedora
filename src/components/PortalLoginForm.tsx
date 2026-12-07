'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Lock } from 'lucide-react';

export default function PortalLoginForm({ secretSlug }: { secretSlug: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: secretSlug, email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'بيانات الدخول غير صحيحة');
      }
      router.push(`/portal/${secretSlug}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'بيانات الدخول غير صحيحة');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-seedora-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="bg-seedora-900 p-6 text-center space-y-2">
          <img src="/seedora-logo.png" alt="Seedora" className="h-12 mx-auto object-contain" />
          <h1 className="text-lg font-extrabold text-seedora-cream">بوابة إدارة المتجر الخاصة</h1>
        </div>
        <form onSubmit={handleLogin} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">البريد الإلكتروني</label>
            <input
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@seedora.com"
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm text-right outline-none focus:border-seedora-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">كلمة المرور</label>
            <input
              type="password"
              required
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm text-right outline-none focus:border-seedora-900"
            />
          </div>
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:opacity-60 text-seedora-cream font-extrabold text-sm flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? 'جاري التحقق...' : 'دخول إلى لوحة التحكم'}</span>
          </button>
          <div className="text-center pt-2">
            <Link href="/" className="text-xs font-bold text-slate-500 hover:text-seedora-900">
              العودة إلى المتجر
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
