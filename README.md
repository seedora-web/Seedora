# Seedora — متجر سيدورا للمستلزمات الزراعية (Next.js 15 + TypeScript + Supabase + Cloudflare)

مشروع إنتاج حقيقي كامل مبني بـ **Next.js 15 (App Router) + TypeScript + Tailwind CSS + Supabase** ومُهيّأ للنشر المجاني بالكامل على **Cloudflare Workers** (يدعم الاستخدام التجاري مجاناً عبر `@opennextjs/cloudflare`).

## 1. تجهيز Supabase
1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com).
2. افتح **SQL Editor** ونفّذ محتوى `supabase/schema.sql` بالكامل (يتضمن الجداول، سياسات RLS، شرط الحد الأدنى للطلب 50 ₪، وحاوية صور المنتجات).
3. انسخ المفاتيح من **Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

## 2. التشغيل المحلي
```bash
npm install
cp .env.example .env.local
# عبّئ المفاتيح داخل .env.local
npm run dev
```

## 3. النشر المجاني على Cloudflare Workers
### الطريقة الأولى (عبر GitHub — الأسهل):
1. ارفع المشروع إلى مستودع GitHub.
2. ادخل إلى **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**.
3. اختر المستودع واضبط:
   - **Build command:** `npx opennextjs-cloudflare build`
   - **Deploy command:** `npx wrangler deploy`
4. من **Settings → Variables and Secrets** أضف جميع المتغيرات الموجودة في `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_PORTAL_SLUG` (مسار سري طويل مثل `sdr-9f4k2x8m7q1v5p3z9w6c`)
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `ADMIN_SESSION_SECRET`
   - `TELEGRAM_BOT_TOKEN` و`TELEGRAM_CHAT_ID` (لإشعارات الطلبات الفورية المجانية على تيليجرام)
5. من تبويب **Settings → Domains & Routes** أضف دومينك (`seedora-ps.com`) ليُربط تلقائياً مع SSL مجاني.

### الطريقة الثانية (مباشرة من جهازك عبر Wrangler):
```bash
npx wrangler login
npm run deploy
```

## 4. الدخول لبوابة الإدارة السرية
```
https://your-domain.com/portal/<ADMIN_PORTAL_SLUG>
```
لتغيير البريد أو كلمة المرور أو المسار السري في أي وقت، عدّلها من **Cloudflare → Settings → Variables and Secrets** وأعد النشر.
