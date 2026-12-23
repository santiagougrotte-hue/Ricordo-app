-- Cartoncito de sellos: un QR general, igual en todas las cajas. El cliente pide el sello y se confirma en el panel. La web deja de ser tienda y pasa a ser la tarjeta del cliente.
create table stamp_settings (
  id              boolean primary key default true check (id),
  min_order       int  not null default 25000 check (min_order >= 0),          -- desde qué monto el pedido suma sello
  gift_half       text not null default 'una salsa de tomate de regalo',       -- viene con el 2.º pedido
  gift_full       text not null default 'otra salsa de tomate de regalo',      -- viene con el 4.º pedido
  gift_friends    text not null default 'una lasaña de regalo',                -- cada 2 amigos que compraron
  gift_newcomer   text not null default 'una salsa de tomate de regalo'        -- 1.er pedido del amigo recomendado
);
insert into stamp_settings default values;

create table stamp_cards (
  id           uuid primary key default gen_random_uuid(),
  token        text not null unique,            -- llave de la tarjeta (queda en el celular del cliente)
  ref_code     text not null unique,            -- código corto para recomendar
  name         text not null,
  phone        text not null unique,            -- normalizado
  referred_by  uuid references stamp_cards(id) on delete set null check (referred_by <> id),
  created_at   timestamptz not null default now()
);
create index stamp_cards_referred_idx on stamp_cards (referred_by);

-- Un ticket = un pedido = un sello. Llegan desde la app de gestión (order_ref único) o se crean al
-- confirmar un escaneo sin pedido cargado.
create table stamp_tickets (
  id             uuid primary key default gen_random_uuid(),
  order_ref      text not null unique,
  customer_name  text not null default '',
  order_date     date not null,
  total          int  not null default 0 check (total >= 0),
  created_at     timestamptz not null default now(),
  card_id        uuid references stamp_cards(id) on delete set null,
  claimed_at     timestamptz,
  claimed_by     text check (claimed_by in ('cliente', 'panel'))
);

-- Escaneos del QR general que esperan confirmación. Uno pendiente por tarjeta, como mucho.
create table stamp_requests (
  id           uuid primary key default gen_random_uuid(),
  card_id      uuid not null references stamp_cards(id) on delete cascade,
  needs_link   boolean not null default false,       -- escaneó desde otro celular: hay que mandarle su link
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  result       text check (result in ('confirmed', 'rejected'))
);
create unique index stamp_requests_pending_idx on stamp_requests (card_id) where resolved_at is null;
create index stamp_tickets_card_idx on stamp_tickets (card_id);

-- Regalos ya entregados. Los ganados se calculan de los sellos (nunca se guardan dos verdades).
create table stamp_gifts (
  card_id       uuid not null references stamp_cards(id) on delete cascade,
  kind          text not null check (kind in ('half', 'full', 'friends')),
  n             int  not null check (n >= 1),
  delivered_at  timestamptz not null default now(),
  primary key (card_id, kind, n)
);

alter table stamp_settings enable row level security;
alter table stamp_cards enable row level security;
alter table stamp_tickets enable row level security;
alter table stamp_gifts enable row level security;
alter table stamp_requests enable row level security;

-- La tienda deja de vender: se apagan el descuento por cliente frecuente y los mails automáticos con cupón.
update store_settings set loyalty_enabled = false, reminder_enabled = false;

-- Avisos al celular del cliente (solo si los activa) para recordarle volver a pedir.
alter table stamp_cards add column last_reminded_at timestamptz;
create table stamp_push (
  endpoint    text primary key check (endpoint like 'https://%'),
  card_id     uuid not null references stamp_cards(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index stamp_push_card_idx on stamp_push (card_id);
alter table stamp_push enable row level security;
