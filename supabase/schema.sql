-- ============================================================
-- Guilherme Premiações — banco de dados (Supabase / PostgreSQL)
-- Como usar: Supabase > SQL Editor > cole tudo > Run
-- ⚠️ ANTES DE RODAR: troque o e-mail abaixo pelo SEU e-mail de
--    administrador (o mesmo que você criará em Authentication).
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- tabelas ----------
create table if not exists public.campaigns (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  prize        text not null,
  prizes       jsonb not null default '[]'::jsonb,  -- prêmios por colocação ["1º","2º",...]
  description  text default '',
  image_url    text default '',
  price_cents  integer not null check (price_cents > 0),
  total_quotas integer not null check (total_quotas > 0),
  min_quotas   integer not null default 1 check (min_quotas > 0),
  draw_date    timestamptz,
  type         text not null default 'normal' check (type in ('normal','menor_cota')),
  low_release  text not null default 'normal',  -- liberação gradual dos menores: off|suave|normal|forte
  starts_at    timestamptz,  -- Menor Cota: abertura das vendas
  ends_at      timestamptz,  -- Menor Cota: encerramento (menor número pago ganha)
  status       text not null default 'draft' check (status in ('draft','active','finished')),
  created_at   timestamptz not null default now()
);

create table if not exists public.orders (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,
  access_code  text not null,
  campaign_id  uuid not null references public.campaigns(id) on delete cascade,
  buyer_name   text not null,
  phone        text not null,
  email        text,
  numbers      integer[] not null,
  qty          integer not null,
  total_cents  integer not null,
  status       text not null default 'pending' check (status in ('pending','paid','cancelled')),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz,
  paid_at      timestamptz,
  gateway_provider text,
  gateway_charge_id text,
  gateway_qr_code text,
  gateway_status text
);
alter table public.campaigns add column if not exists type text not null default 'normal';
alter table public.campaigns add column if not exists starts_at timestamptz;
alter table public.campaigns add column if not exists ends_at timestamptz;
alter table public.campaigns add column if not exists prizes jsonb not null default '[]'::jsonb;
alter table public.campaigns add column if not exists low_release text not null default 'normal';
alter table public.winners add column if not exists place integer;
alter table public.winners add column if not exists prize text default '';
alter table public.orders add column if not exists gateway_provider text;
alter table public.orders add column if not exists gateway_charge_id text;
alter table public.orders add column if not exists gateway_qr_code text;
alter table public.orders add column if not exists gateway_status text;

create index if not exists orders_campaign_idx on public.orders(campaign_id, status);
create index if not exists orders_phone_idx on public.orders(phone, access_code);

create table if not exists public.winners (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  campaign_title text not null,
  lucky_number   text not null,
  phone_masked   text default '',
  place          integer,
  prize          text default '',
  draw_date      timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

create table if not exists public.settings (
  key   text primary key,
  value text not null
);

-- ---------- quem é o administrador ----------
create or replace function public.is_admin()
returns boolean
language sql stable
as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'SEU-EMAIL-DE-ADMIN@exemplo.com';
$$;

-- ---------- segurança (RLS) ----------
alter table public.campaigns enable row level security;
alter table public.orders    enable row level security;
alter table public.winners   enable row level security;
alter table public.settings  enable row level security;

drop policy if exists "campanhas publicas" on public.campaigns;
create policy "campanhas publicas" on public.campaigns
  for select using (status <> 'draft' or public.is_admin());
drop policy if exists "admin campanhas" on public.campaigns;
create policy "admin campanhas" on public.campaigns
  for all using (public.is_admin()) with check (public.is_admin());

-- Pedidos: ninguém lê direto (nem comprador). Comprador usa as
-- funções my_orders/create_order; só o admin acessa a tabela.
drop policy if exists "admin pedidos" on public.orders;
create policy "admin pedidos" on public.orders
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ganhadores publicos" on public.winners;
create policy "ganhadores publicos" on public.winners for select using (true);
drop policy if exists "admin ganhadores" on public.winners;
create policy "admin ganhadores" on public.winners
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "config publicas" on public.settings;
create policy "config publicas" on public.settings for select using (true);
drop policy if exists "admin config" on public.settings;
create policy "admin config" on public.settings
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- estatísticas públicas das campanhas ----------
create or replace view public.campaign_stats as
select
  c.*,
  coalesce(sum(o.qty) filter (where o.status = 'paid'), 0)::int as sold_paid,
  coalesce(sum(o.qty) filter (where o.status = 'pending' and o.expires_at > now()), 0)::int as sold_pending,
  count(distinct o.phone) filter (where o.status = 'paid')::int as buyers_paid,
  (select min(n) from public.orders o2, unnest(o2.numbers) as n
    where o2.campaign_id = c.id and o2.status = 'paid') as lowest_paid_number,
  (select o3.buyer_name from public.orders o3, unnest(o3.numbers) as n
    where o3.campaign_id = c.id and o3.status = 'paid'
    order by n asc limit 1) as lowest_holder
from public.campaigns c
left join public.orders o on o.campaign_id = c.id
where c.status <> 'draft' or public.is_admin()
group by c.id;
grant select on public.campaign_stats to anon, authenticated;

-- ---------- expira reservas vencidas ----------
create or replace function public.expire_orders()
returns void
language sql security definer set search_path = public
as $$
  update public.orders
     set status = 'cancelled'
   where status = 'pending' and expires_at < now();
$$;

-- ---------- compra: gera números aleatórios únicos no servidor ----------
create or replace function public.create_order(
  p_campaign_id uuid,
  p_qty integer,
  p_buyer_name text,
  p_phone text,
  p_email text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_campaign public.campaigns;
  v_taken integer[];
  v_numbers integer[] := '{}';
  v_candidate integer;
  v_code text;
  v_access text := '';
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_order public.orders;
  v_floor integer := 0;
  v_progress double precision;
  v_start_frac double precision;
  v_curve double precision;
  i integer;
begin
  perform public.expire_orders();

  select * into v_campaign from public.campaigns where id = p_campaign_id for update;
  if not found or v_campaign.status <> 'active' then
    raise exception 'Esta campanha não está aceitando compras.';
  end if;
  if v_campaign.type = 'menor_cota' then
    if v_campaign.starts_at is not null and now() < v_campaign.starts_at then
      raise exception 'As vendas ainda não abriram. Aguarde o horário de início!';
    end if;
    if v_campaign.ends_at is not null and now() > v_campaign.ends_at then
      raise exception 'O horário de vendas já encerrou.';
    end if;
  end if;
  if p_qty < v_campaign.min_quotas then
    raise exception 'A compra mínima é de % cotas.', v_campaign.min_quotas;
  end if;
  if length(regexp_replace(p_phone, '\D', '', 'g')) < 10 then
    raise exception 'Informe um WhatsApp válido com DDD.';
  end if;

  -- Liberação gradual: piso mínimo desce com o tempo da janela,
  -- então números bem baixinhos só saem perto do encerramento.
  if v_campaign.type = 'menor_cota' and coalesce(v_campaign.low_release,'normal') <> 'off'
     and v_campaign.starts_at is not null and v_campaign.ends_at is not null
     and v_campaign.ends_at > v_campaign.starts_at then
    v_progress := least(1, greatest(0,
      extract(epoch from (now() - v_campaign.starts_at)) /
      extract(epoch from (v_campaign.ends_at - v_campaign.starts_at))));
    if v_campaign.low_release = 'suave' then v_start_frac := 0.10; v_curve := 1.5;
    elsif v_campaign.low_release = 'forte' then v_start_frac := 0.50; v_curve := 2.5;
    else v_start_frac := 0.25; v_curve := 2; end if;
    v_floor := floor(v_campaign.total_quotas * v_start_frac * power(1 - v_progress, v_curve))::int;
  end if;

  select coalesce(array_agg(n), '{}') into v_taken
    from public.orders o, unnest(o.numbers) as n
   where o.campaign_id = p_campaign_id and o.status in ('paid','pending');

  if p_qty > v_campaign.total_quotas - coalesce(array_length(v_taken, 1), 0) then
    raise exception 'Não há cotas suficientes disponíveis nesta campanha.';
  end if;

  while v_floor > 0 and (
    (v_campaign.total_quotas - v_floor) -
    (select count(*) from unnest(v_taken) as n where n >= v_floor)
  ) < p_qty loop
    v_floor := v_floor / 2;
  end loop;

  while coalesce(array_length(v_numbers, 1), 0) < p_qty loop
    v_candidate := v_floor + floor(random() * (v_campaign.total_quotas - v_floor))::int;
    if not (v_candidate = any(v_taken)) and not (v_candidate = any(v_numbers)) then
      v_numbers := array_append(v_numbers, v_candidate);
    end if;
  end loop;
  select array_agg(n order by n) into v_numbers from unnest(v_numbers) as n;

  for i in 1..6 loop
    v_access := v_access || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
  end loop;
  v_code := 'GP' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));

  insert into public.orders (code, access_code, campaign_id, buyer_name, phone, email,
                             numbers, qty, total_cents, status, expires_at)
  values (v_code, v_access, p_campaign_id, trim(p_buyer_name),
          regexp_replace(p_phone, '\D', '', 'g'), nullif(trim(coalesce(p_email,'')), ''),
          v_numbers, p_qty, p_qty * v_campaign.price_cents, 'pending',
          now() + interval '15 minutes')
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id, 'code', v_order.code, 'access_code', v_order.access_code,
    'campaign_id', v_order.campaign_id, 'campaign_title', v_campaign.title,
    'buyer_name', v_order.buyer_name, 'phone', v_order.phone,
    'numbers', to_jsonb(v_order.numbers), 'qty', v_order.qty,
    'total_cents', v_order.total_cents, 'status', v_order.status,
    'created_at', v_order.created_at, 'expires_at', v_order.expires_at
  );
end;
$$;
grant execute on function public.create_order(uuid, integer, text, text, text) to anon, authenticated;

-- ---------- consulta do comprador (WhatsApp + código de acesso) ----------
create or replace function public.my_orders(p_phone text, p_access_code text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.expire_orders();
  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
    into v_result
    from (
      select o.id, o.code, o.access_code, o.campaign_id, c.title as campaign_title,
             c.total_quotas, o.buyer_name, o.phone, o.email, o.numbers, o.qty,
             o.total_cents, o.status, o.created_at, o.expires_at, o.paid_at
        from public.orders o
        join public.campaigns c on c.id = o.campaign_id
       where o.phone = regexp_replace(p_phone, '\D', '', 'g')
         and o.access_code = upper(trim(p_access_code))
    ) t;
  return v_result;
end;
$$;
grant execute on function public.my_orders(text, text) to anon, authenticated;

-- ---------- ranking de compradores (só cotas pagas) ----------
create or replace function public.campaign_ranking(p_campaign_id uuid)
returns table (name text, quotas bigint)
language sql security definer set search_path = public
as $$
  select split_part(o.buyer_name, ' ', 1) || ' ' ||
         coalesce(substr(split_part(o.buyer_name, ' ', 2), 1, 1), '') as name,
         sum(o.qty)::bigint as quotas
    from public.orders o
   where o.campaign_id = p_campaign_id and o.status = 'paid'
   group by o.phone, o.buyer_name
   order by quotas desc
   limit 10;
$$;
grant execute on function public.campaign_ranking(uuid) to anon, authenticated;

-- ---------- menores cotas pagas (ranking ao vivo da Menor Cota) ----------
create or replace function public.lowest_quotas(p_campaign_id uuid, p_limit integer default 10)
returns table (number integer, name text)
language sql security definer set search_path = public
as $$
  select n as number,
         split_part(o.buyer_name, ' ', 1) || ' ' ||
         coalesce(substr(split_part(o.buyer_name, ' ', 2), 1, 1), '') as name
    from public.orders o, unnest(o.numbers) as n
   where o.campaign_id = p_campaign_id and o.status = 'paid'
   order by n asc
   limit greatest(1, least(p_limit, 50));
$$;
grant execute on function public.lowest_quotas(uuid, integer) to anon, authenticated;

-- ---------- campanhas de exemplo (edite/exclua no painel) ----------
insert into public.campaigns (title, prize, description, price_cents, total_quotas, min_quotas, draw_date, status)
select 'Relâmpago R$ 1.000 no Pix', 'R$ 1.000,00 no Pix',
       E'Exemplo de campanha — edite ou exclua no painel administrador.\n\n🎯 Sorteio pela Loteria Federal na data marcada.\n💸 Prêmio pago via Pix em até 24h após o sorteio.',
       50, 10000, 10, now() + interval '7 days', 'active'
where not exists (select 1 from public.campaigns);

insert into public.campaigns (title, prize, description, price_cents, total_quotas, min_quotas, draw_date, status)
select 'Pix de R$ 500 toda semana', 'R$ 500,00 no Pix',
       'Segunda campanha de exemplo, com cota ainda menor para começar.',
       25, 5000, 20, now() + interval '14 days', 'active'
where (select count(*) from public.campaigns) = 1;

insert into public.campaigns (title, prize, prizes, description, price_cents, total_quotas, min_quotas, draw_date, type, starts_at, ends_at, status)
select 'Menor Cota Relâmpago R$ 300', 'R$ 300,00 no Pix',
       '["R$ 300,00 no Pix","R$ 100,00 no Pix","R$ 50,00 no Pix"]'::jsonb,
       E'🏆 SORTEIO DE MENOR COTA\n\n⏰ Vendas só dentro do horário (ex.: 12h às 14h).\n🥇 Ao encerrar, ganha o dono do MENOR número entre as cotas pagas (ex.: 0017).\n💸 Prêmio pago via Pix após a apuração.',
       50, 10000, 10, now() + interval '2 hours', 'menor_cota',
       now() - interval '5 minutes', now() + interval '2 hours', 'active'
where not exists (select 1 from public.campaigns where type = 'menor_cota');
