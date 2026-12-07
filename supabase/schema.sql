-- ============================================================================
-- Seedora Agricultural E-Commerce — Production Supabase Schema
-- Run this entire file in: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. ADMIN USERS TABLE (Links to Supabase Auth users who own/manage the store)
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  created_at timestamptz not null default now()
);

-- Helper function: checks if current authenticated user is an admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid()
  );
$$;

-- 2. PRODUCTS TABLE
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique not null,
  name text not null,
  category text not null check (category in ('tools', 'seeds', 'fertilizers', 'pesticides')),
  price numeric(10, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  unit text not null default 'قطعة',
  description text not null default '',
  safety_note text not null default '',
  image_url text not null default '/images/tools.jpg',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. ORDERS & ORDER ITEMS
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text unique not null,
  customer_name text not null,
  phone text not null,
  city text not null,
  notes text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'shipping', 'completed', 'cancelled')),
  subtotal numeric(10, 2) not null,
  delivery_fee numeric(10, 2) not null default 0,
  total numeric(10, 2) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price numeric(10, 2) not null,
  quantity integer not null check (quantity > 0)
);

-- 4. LIVE CHAT SESSIONS & MESSAGES
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  access_token uuid not null default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  phone text not null,
  topic text not null default 'استفسار عام',
  unread_by_admin integer not null default 1,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  sender text not null check (sender in ('customer', 'admin')),
  body text not null,
  created_at timestamptz not null default now()
);

-- Indexes for fast queries
create index if not exists idx_products_category on public.products(category);
create index if not exists idx_orders_created_at on public.orders(created_at desc);
create index if not exists idx_chat_sessions_last_msg on public.chat_sessions(last_message_at desc);
create index if not exists idx_chat_messages_session on public.chat_messages(session_id, created_at asc);

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
alter table public.admin_users enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;

-- admin_users: admins can verify their own membership
drop policy if exists "Admins read own membership" on public.admin_users;
create policy "Admins read own membership"
  on public.admin_users for select
  using (auth.uid() = user_id);

-- products: anyone can read active products; admins have full access
drop policy if exists "Public read active products" on public.products;
create policy "Public read active products"
  on public.products for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

-- orders & order_items: only admins read/update directly; customers place orders via atomic RPC
drop policy if exists "Admins manage orders" on public.orders;
create policy "Admins manage orders"
  on public.orders for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins read order_items" on public.order_items;
create policy "Admins read order_items"
  on public.order_items for select
  using (public.is_admin());

-- chat_sessions & chat_messages: locked to admins directly; customers interact via token-verified RPCs
drop policy if exists "Admins manage chat_sessions" on public.chat_sessions;
create policy "Admins manage chat_sessions"
  on public.chat_sessions for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins manage chat_messages" on public.chat_messages;
create policy "Admins manage chat_messages"
  on public.chat_messages for all
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================================
-- 6. ATOMIC PRODUCTION RPC FUNCTIONS
-- ============================================================================

-- 6A. Atomic Order Creation (Row-locks products, verifies stock, deducts stock, creates order)
create or replace function public.create_order_atomic(
  p_customer_name text,
  p_phone text,
  p_city text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_order_code text;
  v_item jsonb;
  v_product record;
  v_qty integer;
  v_subtotal numeric(10, 2) := 0;
  v_delivery numeric(10, 2) := 0;
  v_total numeric(10, 2) := 0;
begin
  if trim(coalesce(p_customer_name, '')) = '' or trim(coalesce(p_phone, '')) = '' or trim(coalesce(p_city, '')) = '' then
    raise exception 'جميع حقول العميل الأساسية مطلوبة';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'سلة المشتريات فارغة';
  end if;

  -- First pass: lock rows, validate stock, calculate subtotal
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'الكمية غير صالحة';
    end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and is_active = true
    for update;

    if not found then
      raise exception 'أحد الأصناف غير متوفر حالياً';
    end if;

    if v_product.stock < v_qty then
      raise exception 'الكمية المطلوبة من "%" تتجاوز المخزون المتوفر (%)', v_product.name, v_product.stock;
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_qty);
  end loop;

  if v_subtotal < 50 then
    raise exception 'الحد الأدنى لإتمام الطلب هو 50 شيكل';
  end if;

  v_delivery := case when v_subtotal >= 200 then 0 else 20 end;
  v_total := v_subtotal + v_delivery;
  v_order_code := 'ORD-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 4));

  insert into public.orders (order_code, customer_name, phone, city, notes, status, subtotal, delivery_fee, total)
  values (v_order_code, trim(p_customer_name), trim(p_phone), trim(p_city), coalesce(trim(p_notes), ''), 'pending', v_subtotal, v_delivery, v_total)
  returning id into v_order_id;

  -- Second pass: deduct stock and insert order items
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;

    update public.products
    set stock = stock - v_qty, updated_at = now()
    where id = v_product.id;

    insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
    values (v_order_id, v_product.id, v_product.name, v_product.price, v_qty);
  end loop;

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery,
    'total', v_total
  );
end;
$$;

-- 6B. Admin Atomic Order Status Update (Auto-restores stock on cancel, deducts on un-cancel)
create or replace function public.update_order_status_atomic(
  p_order_id uuid,
  p_new_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_status text;
  v_item record;
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    raise exception 'غير مصرح لك بهذا الإجراء';
  end if;

  if p_new_status not in ('pending', 'confirmed', 'shipping', 'completed', 'cancelled') then
    raise exception 'حالة الطلب غير صالحة';
  end if;

  select status into v_old_status from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'الطلب غير موجود';
  end if;

  if v_old_status <> 'cancelled' and p_new_status = 'cancelled' then
    for v_item in select product_id, quantity from public.order_items where order_id = p_order_id
    loop
      if v_item.product_id is not null then
        update public.products set stock = stock + v_item.quantity, updated_at = now() where id = v_item.product_id;
      end if;
    end loop;
  elsif v_old_status = 'cancelled' and p_new_status <> 'cancelled' then
    for v_item in select product_id, quantity from public.order_items where order_id = p_order_id
    loop
      if v_item.product_id is not null then
        update public.products set stock = greatest(0, stock - v_item.quantity), updated_at = now() where id = v_item.product_id;
      end if;
    end loop;
  end if;

  update public.orders set status = p_new_status where id = p_order_id;
end;
$$;

-- 6C. Customer Mandatory Contact Gate -> Start Direct Chat Session
create or replace function public.start_chat_session(
  p_first_name text,
  p_last_name text,
  p_phone text,
  p_topic text default 'استفسار عام'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.chat_sessions%rowtype;
begin
  if trim(coalesce(p_first_name, '')) = '' or trim(coalesce(p_last_name, '')) = '' or trim(coalesce(p_phone, '')) = '' then
    raise exception 'الاسم الأول، اسم العائلة، ورقم الهاتف حقول إجبارية';
  end if;

  insert into public.chat_sessions (first_name, last_name, phone, topic, unread_by_admin)
  values (trim(p_first_name), trim(p_last_name), trim(p_phone), coalesce(nullif(trim(p_topic), ''), 'استفسار عام'), 1)
  returning * into v_session;

  insert into public.chat_messages (session_id, sender, body)
  values (
    v_session.id,
    'admin',
    'أهلاً بك ' || v_session.first_name || ' ' || v_session.last_name || ' في الدردشة المباشرة مع إدارة Seedora! تم تسجيل رقمك (' || v_session.phone || ') بنجاح. اكتب رسالتك الآن وسيرد عليك فريقنا مباشرة.'
  );

  return jsonb_build_object(
    'session_id', v_session.id,
    'access_token', v_session.access_token,
    'first_name', v_session.first_name,
    'last_name', v_session.last_name,
    'phone', v_session.phone,
    'topic', v_session.topic
  );
end;
$$;

-- 6D. Customer Secure Fetch Messages (verifies session_id + access_token)
create or replace function public.get_customer_chat(
  p_session_id uuid,
  p_access_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.chat_sessions%rowtype;
  v_messages jsonb;
begin
  select * into v_session
  from public.chat_sessions
  where id = p_session_id and access_token = p_access_token;

  if not found then
    raise exception 'جلسة الدردشة غير صالحة';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'session_id', m.session_id,
      'sender', m.sender,
      'body', m.body,
      'created_at', m.created_at
    ) order by m.created_at asc
  ), '[]'::jsonb)
  into v_messages
  from public.chat_messages m
  where m.session_id = v_session.id;

  return jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session.id,
      'first_name', v_session.first_name,
      'last_name', v_session.last_name,
      'phone', v_session.phone,
      'topic', v_session.topic
    ),
    'messages', v_messages
  );
end;
$$;

-- 6E. Customer Secure Send Message
create or replace function public.send_customer_message(
  p_session_id uuid,
  p_access_token uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg public.chat_messages%rowtype;
begin
  if trim(coalesce(p_body, '')) = '' then
    raise exception 'لا يمكن إرسال رسالة فارغة';
  end if;

  if not exists (
    select 1 from public.chat_sessions
    where id = p_session_id and access_token = p_access_token
  ) then
    raise exception 'جلسة الدردشة غير صالحة';
  end if;

  insert into public.chat_messages (session_id, sender, body)
  values (p_session_id, 'customer', trim(p_body))
  returning * into v_msg;

  update public.chat_sessions
  set unread_by_admin = unread_by_admin + 1,
      last_message_at = now()
  where id = p_session_id;

  return jsonb_build_object(
    'id', v_msg.id,
    'session_id', v_msg.session_id,
    'sender', v_msg.sender,
    'body', v_msg.body,
    'created_at', v_msg.created_at
  );
end;
$$;

-- Grant execute permissions to anon & authenticated roles for public RPCs
grant execute on function public.create_order_atomic(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.start_chat_session(text, text, text, text) to anon, authenticated;
grant execute on function public.get_customer_chat(uuid, uuid) to anon, authenticated;
grant execute on function public.send_customer_message(uuid, uuid, text) to anon, authenticated;
grant execute on function public.update_order_status_atomic(uuid, text) to authenticated;

-- ============================================================================
-- 7. SUPABASE STORAGE BUCKET FOR PRODUCT IMAGES
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

drop policy if exists "Public view product images" on storage.objects;
create policy "Public view product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Admins upload product images" on storage.objects;
create policy "Admins upload product images"
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admins delete product images" on storage.objects;
create policy "Admins delete product images"
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());

-- ============================================================================
-- 8. REALTIME PUBLICATION
-- ============================================================================
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_sessions') then
    alter publication supabase_realtime add table public.chat_sessions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- ============================================================================
-- 9. INITIAL SEED DATA (10 Agricultural Products for Seedora)
-- ============================================================================
insert into public.products (sku, name, category, price, stock, unit, description, safety_note, image_url)
values
  ('PRD-101', 'مقص تقليم فولاذي احترافي', 'tools', 65, 18, 'قطعة', 'مقص تقليم بشفرة فولاذية مقاومة للصدأ ومقبض مريح، مثالي لأشجار الزيتون والحمضيات والعنب.', '', '/images/tools.jpg'),
  ('PRD-102', 'مرشة ضغط زراعية يدوية 5 لتر', 'tools', 85, 9, 'عبوة 5 لتر', 'مرشة ضغط عالية الجودة مع فوهة نحاسية قابلة للتعديل لرش الأسمدة الورقية والمبيدات بدقة.', '', '/images/tools.jpg'),
  ('PRD-103', 'مجرفة يدوية ومشط تربة فولاذي', 'tools', 45, 14, 'طقم', 'مجرفة مقوّاة بمقبض خشبي طبيعي لزراعة الشتلات وتقليب التربة في الأحواض والبيوت البلاستيكية.', '', '/images/tools.jpg'),
  ('PRD-201', 'بذور بندورة هجين F1 عالية الإنتاج', 'seeds', 35, 30, 'عبوة 500 بذرة', 'صنف هجين مقاوم للأمراض الفيروسية يعطي ثماراً متجانسة وصلبة مناسبة للزراعة المكشوفة والمحمية.', '', '/images/seeds.jpg'),
  ('PRD-202', 'بذور خيار بيوت بلاستيكية ممتاز', 'seeds', 28, 22, 'عبوة 250 بذرة', 'بذور سريعة الإنبات بنسبة إنبات تتجاوز 95%، إنتاج مبكر وجودة عالية للتسويق.', '', '/images/seeds.jpg'),
  ('PRD-203', 'بذور زعتر بري بلدي أصلي', 'seeds', 18, 4, 'عبوة 50 غرام', 'بذور زعتر بلدي عطري عالي الزيت، يتحمل الجفاف ومناسب للزراعة الحقلية والمنزلية.', '', '/images/seeds.jpg'),
  ('PRD-301', 'سماد NPK متوازن 20-20-20 + عناصر صغرى', 'fertilizers', 55, 15, 'كيس 2 كغم', 'سماد قابل للذوبان الكامل في الماء لدعم النمو الخضري والجذري والإزهار عبر الري بالتنقيط أو الرش.', '', '/images/fertilizers.jpg'),
  ('PRD-302', 'سماد عضوي كمبوست نباتي فاخر', 'fertilizers', 42, 25, 'كيس 10 كغم', 'كمبوست متحلل بالكامل خالٍ من بذور الأعشاب، يحسن تهوية التربة وقدرتها على الاحتفاظ بالماء.', '', '/images/fertilizers.jpg'),
  ('PRD-401', 'مبيد حشري جهازي واسع الطيف', 'pesticides', 75, 7, 'عبوة 250 مل', 'مبيد معتمد لمكافحة المن والذبابة البيضاء وصانعات الأنفاق في الخضار والأشجار المثمرة.', 'يُستخدم بجرعة 1 مل لكل لتر ماء مع ارتداء القفازات والكمامة، وفترة أمان 14 يوماً قبل القطف.', '/images/pesticides.jpg'),
  ('PRD-402', 'مبيد فطري وقائي وعلاجي للنباتات', 'pesticides', 90, 3, 'عبوة 500 مل', 'تركيبة فعالة لمكافحة البياض الدقيقي واللفحة المتأخرة وتبقع الأوراق في المحاصيل.', 'يُحفظ بعيداً عن متناول الأطفال والمياه، ويُراعى الرش في الصباح الباكر أو المساء.', '/images/pesticides.jpg')
on conflict (sku) do nothing;
