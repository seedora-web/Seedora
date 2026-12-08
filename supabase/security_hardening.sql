-- ============================================================================
-- Seedora — Complete Security Hardening Migration v2 (Idempotent)
-- Run in: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1) Login brute-force tracking table (service_role only)
create table if not exists public.admin_login_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_login_attempts_ip_time on public.admin_login_attempts(ip, created_at desc);
alter table public.admin_login_attempts enable row level security;
revoke all on public.admin_login_attempts from public, anon, authenticated;

-- 2) Unified IP rate-limiting table for public APIs (orders & chat_start — service_role only)
create table if not exists public.rate_limit_hits (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('orders', 'chat_start')),
  ip text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_rate_limit_hits_lookup on public.rate_limit_hits(scope, ip, created_at desc);
alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from public, anon, authenticated;

-- Ensure service_role has full privileges on all tables/sequences
grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select on public.products to anon, authenticated;


-- 2B) Regional Delivery & Pinned Products columns
alter table public.orders
  add column if not exists region text not null default 'west_bank'
  check (region in ('west_bank', 'jerusalem', 'interior'));

alter table public.products
  add column if not exists is_pinned boolean not null default false;

alter table public.products
  add column if not exists pin_order integer not null default 0;

create index if not exists idx_products_pinned_order
  on public.products(is_pinned desc, pin_order asc, created_at desc);

-- Drop legacy 5-argument signature so the new 6-argument (with p_region) is unambiguous
drop function if exists public.create_order_atomic(text, text, text, text, jsonb);

-- 3) Stop publishing PII tables to Realtime (only Realtime Broadcast is used)
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='orders') then
    alter publication supabase_realtime drop table public.orders;
  end if;
  if exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='chat_sessions') then
    alter publication supabase_realtime drop table public.chat_sessions;
  end if;
  if exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='chat_messages') then
    alter publication supabase_realtime drop table public.chat_messages;
  end if;
end $$;

-- 4) Server-side length constraints
alter table public.orders drop constraint if exists orders_len_chk;
alter table public.orders add constraint orders_len_chk check (
  char_length(customer_name) <= 100 and char_length(city) <= 100 and char_length(phone) <= 30 and char_length(notes) <= 1000
) not valid;
alter table public.chat_sessions drop constraint if exists chat_sessions_len_chk;
alter table public.chat_sessions add constraint chat_sessions_len_chk check (
  char_length(first_name) <= 60 and char_length(last_name) <= 60 and char_length(phone) <= 30 and char_length(topic) <= 100
) not valid;
alter table public.chat_messages drop constraint if exists chat_messages_len_chk;
alter table public.chat_messages add constraint chat_messages_len_chk check (char_length(body) <= 2000) not valid;

-- 5) create_order_atomic — service_role ONLY, merges duplicate product_ids, deadlock-safe row locking
create or replace function public.create_order_atomic(
  p_customer_name text, p_phone text, p_region text, p_city text, p_notes text, p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order_id uuid; v_order_code text; v_line record; v_product record;
  v_subtotal numeric(10,2) := 0; v_delivery numeric(10,2) := 0; v_total numeric(10,2) := 0;
  v_phone_digits text; v_recent integer;
begin
  if trim(coalesce(p_customer_name,'')) = '' or trim(coalesce(p_phone,'')) = '' or trim(coalesce(p_city,'')) = '' then
    raise exception 'جميع حقول العميل الأساسية مطلوبة';
  end if;
  if char_length(p_customer_name) > 100 or char_length(p_city) > 100 or char_length(coalesce(p_notes,'')) > 1000 or char_length(p_phone) > 30 then
    raise exception 'بيانات الطلب طويلة جداً';
  end if;
  v_phone_digits := regexp_replace(p_phone, '\D', '', 'g');
  if char_length(v_phone_digits) < 9 or char_length(v_phone_digits) > 15 then
    raise exception 'رقم الهاتف غير صالح';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'سلة المشتريات فارغة';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'عدد الأصناف كبير جداً';
  end if;

  -- Secondary per-phone rate limit (IP rate limit enforced in /api/orders)
  select count(*) into v_recent from public.orders
   where regexp_replace(phone, '\D', '', 'g') = v_phone_digits and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'تم تجاوز الحد المسموح من الطلبات، حاول لاحقاً أو تواصل معنا مباشرة';
  end if;

  -- Merge duplicate product_ids AND lock rows in deterministic UUID order (prevents overselling & deadlocks)
  for v_line in
    select (elem->>'product_id')::uuid as pid, sum((elem->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items) elem
    group by 1
    order by 1
  loop
    if v_line.qty is null or v_line.qty <= 0 or v_line.qty > 1000 then
      raise exception 'الكمية غير صالحة';
    end if;

    select * into v_product from public.products
     where id = v_line.pid and is_active = true for update;
    if not found then
      raise exception 'أحد الأصناف غير متوفر حالياً';
    end if;
    if v_product.stock < v_line.qty then
      raise exception 'الكمية المطلوبة من "%" تتجاوز المخزون المتوفر (%)', v_product.name, v_product.stock;
    end if;
    v_subtotal := v_subtotal + (v_product.price * v_line.qty);
  end loop;

  if v_subtotal < 50 then
    raise exception 'الحد الأدنى لإتمام الطلب هو 50 شيكل';
  end if;

  if p_region = 'west_bank' then
    v_delivery := 20;
  elsif p_region = 'jerusalem' then
    v_delivery := 30;
  elsif p_region = 'interior' then
    v_delivery := 70;
  else
    raise exception 'يرجى اختيار منطقة التوصيل بشكل صحيح';
  end if;

  v_total := v_subtotal + v_delivery;
  v_order_code := 'ORD-' || to_char(now(),'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.orders (order_code, customer_name, phone, region, city, notes, status, subtotal, delivery_fee, total)
  values (v_order_code, trim(p_customer_name), trim(p_phone), p_region, trim(p_city), coalesce(trim(p_notes),''), 'pending', v_subtotal, v_delivery, v_total)
  returning id into v_order_id;

  for v_line in
    select (elem->>'product_id')::uuid as pid, sum((elem->>'quantity')::integer)::integer as qty
    from jsonb_array_elements(p_items) elem
    group by 1
    order by 1
  loop
    select * into v_product from public.products where id = v_line.pid;
    update public.products set stock = stock - v_line.qty, updated_at = now() where id = v_product.id;
    insert into public.order_items (order_id, product_id, product_name, unit_price, quantity)
    values (v_order_id, v_product.id, v_product.name, v_product.price, v_line.qty);
  end loop;

  return jsonb_build_object('order_id', v_order_id, 'order_code', v_order_code,
    'subtotal', v_subtotal, 'delivery_fee', v_delivery, 'total', v_total);
end;
$$;

-- 6) start_chat_session — service_role ONLY (invoked via /api/chat/start with IP rate limit)
create or replace function public.start_chat_session(
  p_first_name text, p_last_name text, p_phone text, p_topic text default 'استفسار عام'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_session public.chat_sessions%rowtype; v_digits text; v_recent integer;
begin
  if trim(coalesce(p_first_name,'')) = '' or trim(coalesce(p_last_name,'')) = '' or trim(coalesce(p_phone,'')) = '' then
    raise exception 'الاسم الأول، اسم العائلة، ورقم الهاتف حقول إجبارية';
  end if;
  if char_length(p_first_name) > 60 or char_length(p_last_name) > 60 or char_length(p_phone) > 30 or char_length(coalesce(p_topic,'')) > 100 then
    raise exception 'بيانات طويلة جداً';
  end if;
  v_digits := regexp_replace(p_phone, '\D', '', 'g');
  if char_length(v_digits) < 9 or char_length(v_digits) > 15 then raise exception 'رقم الهاتف غير صالح'; end if;

  select count(*) into v_recent from public.chat_sessions
   where regexp_replace(phone, '\D', '', 'g') = v_digits and created_at > now() - interval '1 hour';
  if v_recent >= 5 then raise exception 'محاولات كثيرة، حاول لاحقاً'; end if;

  insert into public.chat_sessions (first_name, last_name, phone, topic, unread_by_admin)
  values (trim(p_first_name), trim(p_last_name), trim(p_phone), coalesce(nullif(trim(p_topic),''),'استفسار عام'), 1)
  returning * into v_session;

  insert into public.chat_messages (session_id, sender, body)
  values (v_session.id, 'admin',
    'أهلاً بك ' || v_session.first_name || ' ' || v_session.last_name || ' في الدردشة المباشرة مع إدارة Seedora! تم تسجيل رقمك (' || v_session.phone || ') بنجاح. اكتب رسالتك الآن وسيرد عليك فريقنا مباشرة.');

  return jsonb_build_object('session_id', v_session.id, 'access_token', v_session.access_token,
    'first_name', v_session.first_name, 'last_name', v_session.last_name,
    'phone', v_session.phone, 'topic', v_session.topic);
end;
$$;

-- 7) send_customer_message — token-verified + length limit + 20 msgs/min flood control
create or replace function public.send_customer_message(
  p_session_id uuid, p_access_token uuid, p_body text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msg public.chat_messages%rowtype; v_recent integer;
begin
  if trim(coalesce(p_body,'')) = '' then raise exception 'لا يمكن إرسال رسالة فارغة'; end if;
  if char_length(p_body) > 2000 then raise exception 'الرسالة طويلة جداً'; end if;

  if not exists (select 1 from public.chat_sessions where id = p_session_id and access_token = p_access_token) then
    raise exception 'جلسة الدردشة غير صالحة';
  end if;

  select count(*) into v_recent from public.chat_messages
   where session_id = p_session_id and sender = 'customer' and created_at > now() - interval '1 minute';
  if v_recent >= 20 then raise exception 'أرسلت رسائل كثيرة، انتظر قليلاً'; end if;

  insert into public.chat_messages (session_id, sender, body) values (p_session_id, 'customer', trim(p_body))
  returning * into v_msg;

  update public.chat_sessions set unread_by_admin = unread_by_admin + 1, last_message_at = now()
   where id = p_session_id;

  return jsonb_build_object('id', v_msg.id, 'session_id', v_msg.session_id, 'sender', v_msg.sender,
    'body', v_msg.body, 'created_at', v_msg.created_at);
end;
$$;

-- 8) Strict function execute privileges:
--    - create_order_atomic & start_chat_session -> service_role ONLY (no direct anon bypass!)
--    - get_customer_chat & send_customer_message -> anon/authenticated (guarded by 122-bit access_token)
--    - update_order_status_atomic -> service_role ONLY
revoke execute on function public.create_order_atomic(text,text,text,text,text,jsonb) from public, anon, authenticated;
revoke execute on function public.start_chat_session(text,text,text,text) from public, anon, authenticated;
revoke execute on function public.get_customer_chat(uuid,uuid) from public;
revoke execute on function public.send_customer_message(uuid,uuid,text) from public;
revoke execute on function public.update_order_status_atomic(uuid,text) from public, anon, authenticated;

grant execute on function public.create_order_atomic(text,text,text,text,text,jsonb) to service_role;
grant execute on function public.start_chat_session(text,text,text,text) to service_role;
grant execute on function public.get_customer_chat(uuid,uuid) to anon, authenticated;
grant execute on function public.send_customer_message(uuid,uuid,text) to anon, authenticated;
grant execute on function public.update_order_status_atomic(uuid,text) to service_role;
