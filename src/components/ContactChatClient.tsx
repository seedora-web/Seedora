'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Info, MessageSquare, Phone, Send } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { createClient } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/constants';
import type { ChatMessage } from '@/types/database';

interface StoredSession {
  session_id: string;
  access_token: string;
  first_name: string;
  last_name: string;
  phone: string;
  topic: string;
}

const SESSION_STORAGE_KEY = 'seedora_live_chat_session_v1';

export default function ContactChatClient() {
  const [session, setSession] = useState<StoredSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [topic, setTopic] = useState('استفسار عن منتج زراعي');
  const [gateError, setGateError] = useState<string | null>(null);
  const [loadingGate, setLoadingGate] = useState(false);

  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StoredSession;
        if (parsed.session_id && parsed.access_token) {
          setSession(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    const supabase = createClient();

    const fetchMessages = async () => {
      const { data, error } = await supabase.rpc('get_customer_chat', {
        p_session_id: session.session_id,
        p_access_token: session.access_token,
      });
      if (!error && data?.messages) {
        setMessages(data.messages as ChatMessage[]);
      }
    };

    fetchMessages();

    const channel = supabase
      .channel(`seedora-chat-${session.session_id}`)
      .on('broadcast', { event: 'new_message' }, () => {
        fetchMessages();
      })
      .subscribe();

    const interval = setInterval(() => { if (!document.hidden) fetchMessages(); }, 30000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [session]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages]);

  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);

    if (!firstName.trim() || !lastName.trim() || !phone.trim()) {
      setGateError('الاسم الأول، اسم العائلة، ورقم الهاتف حقول إجبارية.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setGateError('يرجى إدخال رقم هاتف صحيح مكون من 9 أرقام على الأقل.');
      return;
    }

    setLoadingGate(true);
    try {
      const res = await fetch('/api/chat/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
          topic,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر بدء الدردشة');

      const nextSession = data as StoredSession;
      setSession(nextSession);
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // ignore
      }
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'تعذر بدء الدردشة، تأكد من إعداد Supabase');
    } finally {
      setLoadingGate(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !newMessage.trim() || sending) return;

    const text = newMessage.trim();
    setNewMessage('');
    setSending(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('send_customer_message', {
        p_session_id: session.session_id,
        p_access_token: session.access_token,
        p_body: text,
      });
      if (error) throw error;

      if (data) {
        setMessages((prev) => [...prev, data as ChatMessage]);
      }
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'فشل إرسال الرسالة');
      setNewMessage(text);
    } finally {
      setSending(false);
    }
  };

  const handleResetSession = () => {
    setSession(null);
    setMessages([]);
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <Navbar />
      <main className="flex-1 w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4 pb-10 md:py-7">
        {!session ? (
          <div className="max-w-2xl mx-auto bg-white rounded-2xl sm:rounded-3xl shadow-md border border-slate-200 overflow-hidden">
            <div className="bg-seedora-900 text-white p-5 sm:p-8 flex items-center gap-3">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-seedora-cream text-seedora-950 flex items-center justify-center shrink-0">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-2xl font-extrabold">تواصل مباشر مع إدارة Seedora</h1>
                <p className="text-xs sm:text-sm text-seedora-cream/85">
                  أدخل بياناتك الإجبارية لفتح صفحة الدردشة الفورية مع الإدارة
                </p>
              </div>
            </div>

            <form onSubmit={handleStartChat} className="p-5 sm:p-8 space-y-4 sm:space-y-5">
              <div className="p-3.5 rounded-xl bg-seedora-50 border border-seedora-100 text-xs sm:text-sm text-seedora-900 flex items-start gap-2.5">
                <Info className="w-5 h-5 shrink-0 mt-0.5" />
                <span>
                  لفتح الدردشة المباشرة ووصول رسائلك فوراً إلى لوحة تحكم إدارة المتجر، يجب إدخال <strong>الاسم الأول</strong> و<strong>اسم العائلة</strong> و<strong>رقم الهاتف</strong>.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">الاسم الأول *</label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="مثال: أحمد"
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-seedora-900 outline-none text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">اسم العائلة *</label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="مثال: عيدة"
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-seedora-900 outline-none text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">رقم الهاتف *</label>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="059XXXXXXX"
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-seedora-900 outline-none text-base sm:text-sm text-right"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">موضوع التواصل</label>
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white outline-none text-base sm:text-sm"
                >
                  <option value="استفسار عن منتج زراعي">استفسار عن منتج زراعي</option>
                  <option value="استشارة زراعية (بذور / أسمدة / مبيدات)">استشارة زراعية (بذور / أسمدة / مبيدات)</option>
                  <option value="متابعة طلب شراء">متابعة طلب شراء</option>
                  <option value="طلب كميات وجملة للمزارع">طلب كميات وجملة للمزارع</option>
                </select>
              </div>

              {gateError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {gateError}
                </div>
              )}

              <button
                type="submit"
                disabled={loadingGate}
                className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:opacity-60 text-seedora-cream font-extrabold text-sm sm:text-base flex items-center justify-center gap-2"
              >
                <span>{loadingGate ? 'جاري فتح الدردشة...' : 'فتح الدردشة المباشرة مع الإدارة'}</span>
                <ArrowLeft className="w-5 h-5" />
              </button>

              <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
                <span>أو تواصل مباشرة مع إدارة المتجر عبر واتساب:</span>
                <a
                  href="https://wa.me/972598410032"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span dir="ltr">+972 59-841-0032</span>
                </a>
              </div>
            </form>
          </div>
        ) : (
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-md border border-slate-200 overflow-hidden flex flex-col h-[calc(100dvh-148px)] md:h-[74vh] min-h-[420px]">
            <div className="bg-seedora-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="font-extrabold text-sm sm:text-base truncate">إدارة متجر Seedora</h2>
                <p className="text-[11px] sm:text-xs text-seedora-cream/85 truncate">
                  {session.first_name} {session.last_name} • <span dir="ltr">{session.phone}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetSession}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] sm:text-xs font-bold"
              >
                تغيير الرقم
              </button>
            </div>

            <div ref={feedRef} className="flex-1 overflow-y-auto brand-scroll p-3.5 sm:p-6 space-y-3 bg-[#f2f6f3]">
              {messages.map((m) => {
                const isCust = m.sender === 'customer';
                return (
                  <div key={m.id} className={`flex ${isCust ? 'justify-start' : 'justify-end'}`}>
                    <div
                      className={`max-w-[86%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                        isCust
                          ? 'bg-seedora-900 text-white rounded-tr-sm'
                          : 'bg-white text-slate-800 border border-slate-200 rounded-tl-sm'
                      }`}
                    >
                      <div className={`text-[11px] font-bold mb-1 ${isCust ? 'text-seedora-cream' : 'text-seedora-900'}`}>
                        {isCust ? `${session.first_name} ${session.last_name}` : 'إدارة Seedora'}
                      </div>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.body}</p>
                      <div className={`text-[10px] mt-1 text-left ${isCust ? 'text-white/65' : 'text-slate-400'}`}>
                        {formatDateTime(m.created_at)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleSendMessage} className="p-2.5 sm:p-3.5 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="اكتب رسالتك هنا..."
                className="flex-1 px-3.5 py-2.5 sm:py-3 rounded-xl bg-slate-50 border border-slate-300 focus:border-seedora-900 focus:bg-white outline-none text-base sm:text-sm"
              />
              <button
                type="submit"
                disabled={sending || !newMessage.trim()}
                className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:opacity-60 text-seedora-cream font-extrabold text-sm flex items-center gap-1.5 shrink-0"
              >
                <span className="hidden sm:inline">إرسال</span>
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
