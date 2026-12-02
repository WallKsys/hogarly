-- Hogarly: esquema inicial. Diseño: docs/superpowers/specs/2026-12-02-hogarly-design.md
--
-- Convenciones
--   * Los montos son enteros en la unidad mínima de la moneda (centavos para ARS).
--   * Los reintegros tienen monto negativo.
--   * Un pagador es siempre un miembro; el fondo común es un miembro kind = 'fund'.
--   * Las tablas de dinero no admiten escritura directa: se escribe por funciones (RPC).
--   * Las FK compuestas (household_id, id) impiden mezclar datos de dos hogares.


create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.member_kind       as enum ('person', 'fund');
create type public.member_role       as enum ('admin', 'member');
create type public.member_status     as enum ('active', 'inactive');
create type public.visibility        as enum ('open', 'private');
create type public.card_counting     as enum ('purchase_date', 'closing_date', 'due_date');
create type public.split_mode        as enum ('household_rule', 'assigned_to_member', 'ask_always');
create type public.split_basis       as enum ('equal', 'percentage');
create type public.split_scope       as enum ('common', 'partial', 'personal');
create type public.statement_status  as enum ('estimated', 'confirmed');
create type public.occurrence_status as enum ('pending', 'confirmed', 'skipped');
create type public.payment_status    as enum ('pending', 'confirmed', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------------
-- Reglas de fecha
--   {"kind":"day_of_month","day":25}
--   {"kind":"week_of_month","week":"1".."4"|"last","weekday":1..7}   1 = lunes
--   {"kind":"manual"}
-- Semana 1 = días 1-7, 2 = 8-14, 3 = 15-21, 4 = 22-28, last = últimos 7 días.
-- ---------------------------------------------------------------------------
create function private.is_date_rule(r jsonb, allow_manual boolean)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    case r->>'kind'
      when 'day_of_month'  then (r->>'day') ~ '^([1-9]|[12][0-9]|3[01])$'
      when 'week_of_month' then (r->>'week') ~ '^([1-4]|last)$' and (r->>'weekday') ~ '^[1-7]$'
      when 'manual'        then allow_manual
      else false
    end, false);
$$;

create function private.month_start(d date)
returns date language sql immutable set search_path = '' as $$
  select make_date(extract(year from d)::int, extract(month from d)::int, 1);
$$;

-- Fecha que da la regla en el mes de p_month. NULL si la regla es manual.
create function private.resolve_date_rule(r jsonb, p_month date)
returns date language plpgsql immutable set search_path = '' as $$
declare
  first_day date := private.month_start(p_month);
  last_day  date := (private.month_start(p_month) + interval '1 month')::date - 1;
  base      date;
  wd        int;
begin
  if r->>'kind' = 'day_of_month' then
    return least(first_day + (r->>'day')::int - 1, last_day);
  elsif r->>'kind' = 'week_of_month' then
    wd := (r->>'weekday')::int;
    if r->>'week' = 'last' then
      base := last_day - 6;
    else
      base := first_day + ((r->>'week')::int - 1) * 7;
    end if;
    return base + ((wd - extract(isodow from base)::int + 7) % 7);
  end if;
  return null;
end $$;

-- Primera fecha de la regla posterior a d. El vencimiento de un resumen es
-- private.next_occurrence(due_rule, closes_on).
create function private.next_occurrence(r jsonb, d date)
returns date language sql immutable set search_path = '' as $$
  select case
    when private.resolve_date_rule(r, d) > d then private.resolve_date_rule(r, d)
    else private.resolve_date_rule(r, (private.month_start(d) + interval '1 month')::date)
  end;
$$;

-- Última fecha de la regla en d o antes.
create function private.last_occurrence(r jsonb, d date)
returns date language sql immutable set search_path = '' as $$
  select case
    when private.resolve_date_rule(r, d) <= d then private.resolve_date_rule(r, d)
    else private.resolve_date_rule(r, (private.month_start(d) - interval '1 month')::date)
  end;
$$;

-- ---------------------------------------------------------------------------
-- Hogar y miembros
-- ---------------------------------------------------------------------------
create table public.households (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (length(btrim(name)) between 1 and 60),
  currency_code      char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  currency_exponent  smallint not null check (currency_exponent between 0 and 3),
  time_zone          text not null,
  period_rule        jsonb not null check (private.is_date_rule(period_rule, false)),
  card_counting      public.card_counting not null default 'purchase_date',
  default_visibility public.visibility not null default 'open',
  settlement_enabled boolean not null default true,
  split_basis        public.split_basis not null default 'equal',
  created_at         timestamptz not null default now()
);

create table public.household_members (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  kind               public.member_kind not null default 'person',
  user_id            uuid references auth.users(id) on delete set null,
  guardian_member_id uuid,
  display_name       text not null check (length(btrim(display_name)) between 1 and 40),
  role               public.member_role not null default 'member',
  status             public.member_status not null default 'active',
  -- Partes iguales: 1 participa, 0 no. Porcentajes: 0 a 100, los activos suman 100.
  split_weight       numeric(5,2) not null default 1 check (split_weight between 0 and 100),
  visibility         public.visibility not null default 'open',
  notifications_enabled boolean not null default true,
  created_at         timestamptz not null default now(),
  left_at            timestamptz,
  unique (household_id, id),
  foreign key (household_id, guardian_member_id)
    references public.household_members (household_id, id),
  check (guardian_member_id is distinct from id),
  check (kind <> 'fund' or (user_id is null and role = 'member'
                            and split_weight = 0 and visibility = 'open')),
  -- Activo: o tiene usuario, o tiene un responsable registrado.
  check (status = 'inactive' or user_id is not null or guardian_member_id is not null),
  -- Sin usuario no hay configuración propia de privacidad ni rol de administrador.
  check (status = 'inactive' or user_id is not null
         or (visibility = 'open' and role = 'member'))
);
create unique index household_members_one_household_per_user
  on public.household_members (user_id) where user_id is not null and status = 'active';
create unique index household_members_one_fund
  on public.household_members (household_id) where kind = 'fund';
create index household_members_guardian_idx on public.household_members (household_id, guardian_member_id);

-- Se controla al final de la transacción: permite cambiar varios miembros juntos.
create function private.check_household_split()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hh    uuid;
  basis public.split_basis;
  total numeric;
  bad   boolean;
begin
  if tg_table_name = 'households' then
    hh := new.id;
  elsif tg_op = 'DELETE' then
    hh := old.household_id;
  else
    hh := new.household_id;
  end if;

  select h.split_basis into basis from public.households h where h.id = hh;
  if not found then return null; end if;

  select coalesce(sum(m.split_weight), 0), coalesce(bool_or(m.split_weight not in (0, 1)), false)
    into total, bad
    from public.household_members m
   where m.household_id = hh and m.kind = 'person' and m.status = 'active';

  if basis = 'percentage' and total <> 100 then
    raise exception 'Los porcentajes suman % y deben sumar 100', total using errcode = 'check_violation';
  elsif basis = 'equal' and (bad or total = 0) then
    raise exception 'En partes iguales cada miembro participa o no, y participa al menos uno'
      using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger members_split_total
  after insert or delete or update of split_weight, status, kind on public.household_members
  deferrable initially deferred for each row execute function private.check_household_split();
create constraint trigger households_split_total
  after update of split_basis on public.households
  deferrable initially deferred for each row execute function private.check_household_split();

create table public.household_invitations (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email        text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  member_id    uuid,              -- perfil sin conexión que se reclama, si corresponde
  role         public.member_role not null default 'member',
  created_by_member_id uuid not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  foreign key (household_id, member_id)
    references public.household_members (household_id, id),
  foreign key (household_id, created_by_member_id)
    references public.household_members (household_id, id)
);
create unique index household_invitations_one_pending
  on public.household_invitations (household_id, email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Períodos
-- ---------------------------------------------------------------------------
create table public.billing_cycles (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  seq          integer not null,         -- consecutivo; negativo hacia atrás
  starts_on    date not null,
  ends_on      date not null,            -- inclusive
  unique (household_id, id),
  unique (household_id, seq),
  check (ends_on > starts_on)
);
create index billing_cycles_dates_idx on public.billing_cycles (household_id, starts_on, ends_on);

-- Los períodos se crean a demanda, sin depender de una tarea programada. Se
-- bloquea el hogar para que dos celulares a la vez no creen el mismo.
-- Cada uno empieza donde termina el anterior y dura al menos 15 días: con una
-- regla estable es su largo natural; tras cambiarla, resuelve el empalme.
create function private.add_cycle(p_household uuid, p_forward boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rule jsonb;
  edge public.billing_cycles;
  d    date;
begin
  select h.period_rule into rule from public.households h where h.id = p_household;
  if p_forward then
    select * into edge from public.billing_cycles c
     where c.household_id = p_household order by c.seq desc limit 1;
    d := edge.ends_on + 1;
    insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
    values (p_household, edge.seq + 1, d, private.next_occurrence(rule, d + 14) - 1);
  else
    select * into edge from public.billing_cycles c
     where c.household_id = p_household order by c.seq limit 1;
    d := edge.starts_on - 1;
    insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
    values (p_household, edge.seq - 1, private.last_occurrence(rule, d - 14), d);
  end if;
end $$;

-- Período de una fecha. Para el gasto o la primera cuota.
create function private.ensure_cycle_for_date(p_household uuid, p_date date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  found_id uuid;
  rule     jsonb;
  first_on date;
  last_on  date;
begin
  select h.period_rule into rule from public.households h where h.id = p_household for update;
  if not found then
    raise exception 'El hogar no existe' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.billing_cycles c where c.household_id = p_household) then
    insert into public.billing_cycles (household_id, seq, starts_on, ends_on)
    values (p_household, 0, private.last_occurrence(rule, p_date),
            private.next_occurrence(rule, private.last_occurrence(rule, p_date)) - 1);
  end if;
  for i in 0 .. 240 loop
    select c.id into found_id from public.billing_cycles c
     where c.household_id = p_household and p_date between c.starts_on and c.ends_on;
    if found then return found_id; end if;
    select min(c.starts_on), max(c.ends_on) into first_on, last_on
      from public.billing_cycles c where c.household_id = p_household;
    perform private.add_cycle(p_household, p_date > last_on);
  end loop;
  raise exception 'La fecha está demasiado lejos' using errcode = 'datetime_field_overflow';
end $$;

-- Período por orden. La cuota k usa el número del primero + k: avanzar por
-- fecha + 1 mes puede saltear o repetir un período cuando el inicio es móvil.
create function private.ensure_cycle_for_seq(p_household uuid, p_seq integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  found_id uuid;
  max_seq  integer;
begin
  perform 1 from public.households h where h.id = p_household for update;
  for i in 0 .. 240 loop
    select c.id into found_id from public.billing_cycles c
     where c.household_id = p_household and c.seq = p_seq;
    if found then return found_id; end if;
    select max(c.seq) into max_seq from public.billing_cycles c where c.household_id = p_household;
    if max_seq is null then
      raise exception 'El hogar no tiene períodos' using errcode = 'no_data_found';
    end if;
    perform private.add_cycle(p_household, p_seq > max_seq);
  end loop;
  raise exception 'El período está demasiado lejos' using errcode = 'datetime_field_overflow';
end $$;

-- ---------------------------------------------------------------------------
-- Categorías y medios de pago
-- ---------------------------------------------------------------------------
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 40),
  icon         text,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (household_id, id)
);
create unique index categories_active_name
  on public.categories (household_id, lower(btrim(name))) where archived_at is null;

create table public.payment_methods (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  name                text not null check (length(btrim(name)) between 1 and 40),
  payer_member_id     uuid,              -- NULL = paga quien carga (ej. efectivo)
  default_split_mode  public.split_mode not null default 'household_rule',
  assigned_member_id  uuid,              -- NULL con assigned_to_member = quien la usa
  allows_installments boolean not null default false,
  closing_rule        jsonb check (closing_rule is null or private.is_date_rule(closing_rule, true)),
  due_rule            jsonb check (due_rule is null or private.is_date_rule(due_rule, true)),
  archived_at         timestamptz,
  created_at          timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, payer_member_id)
    references public.household_members (household_id, id),
  foreign key (household_id, assigned_member_id)
    references public.household_members (household_id, id),
  check (assigned_member_id is null or default_split_mode = 'assigned_to_member'),
  check ((closing_rule is null) = (due_rule is null))
);
create index payment_methods_household_idx on public.payment_methods (household_id) where archived_at is null;

create table public.payment_cards (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  payment_method_id  uuid not null,
  holder_member_id   uuid not null,
  label              text,
  split_mode         public.split_mode,  -- NULL = hereda del medio
  assigned_member_id uuid,
  archived_at        timestamptz,
  unique (household_id, id),
  unique (payment_method_id, id),
  foreign key (household_id, payment_method_id)
    references public.payment_methods (household_id, id),
  foreign key (household_id, holder_member_id)
    references public.household_members (household_id, id),
  foreign key (household_id, assigned_member_id)
    references public.household_members (household_id, id),
  check (assigned_member_id is null or split_mode = 'assigned_to_member')
);
create index payment_cards_method_idx on public.payment_cards (payment_method_id) where archived_at is null;

-- Un resumen por cuenta y por período.
create table public.card_statements (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households(id) on delete cascade,
  payment_method_id uuid not null,
  cycle_id          uuid not null,
  closes_on         date not null,
  due_on            date not null,
  status            public.statement_status not null default 'estimated',
  unique (household_id, id),
  unique (payment_method_id, cycle_id),
  unique (payment_method_id, closes_on),
  foreign key (household_id, payment_method_id)
    references public.payment_methods (household_id, id),
  foreign key (household_id, cycle_id)
    references public.billing_cycles (household_id, id),
  check (due_on > closes_on)
);
create index card_statements_cycle_idx on public.card_statements (household_id, cycle_id);

-- ---------------------------------------------------------------------------
-- Compras, movimientos y repartos
-- ---------------------------------------------------------------------------
-- Una compra agrupa sus cuotas (el installment_group_id de la especificación).
-- El id lo genera el celular: reenviar la misma compra no la duplica.
create table public.purchases (
  id                   uuid primary key,
  household_id         uuid not null references public.households(id) on delete cascade,
  payment_method_id    uuid not null,
  purchased_on         date not null,
  first_installment    smallint not null default 1,
  installment_count    smallint not null default 1 check (installment_count between 1 and 120),
  statement_shift      smallint not null default 0 check (statement_shift in (0, 1)),
  created_by_member_id uuid not null,
  created_at           timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, payment_method_id)
    references public.payment_methods (household_id, id),
  foreign key (household_id, created_by_member_id)
    references public.household_members (household_id, id),
  check (first_installment between 1 and installment_count)
);
create index purchases_method_date_idx on public.purchases (payment_method_id, purchased_on);

create table public.transactions (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households(id) on delete cascade,
  purchase_id           uuid not null,
  cycle_id              uuid not null,
  statement_id          uuid,
  category_id           uuid not null,
  payment_method_id     uuid not null,
  card_id               uuid,
  paid_by_member_id     uuid not null,   -- en un reintegro, quien lo recibió
  concept               text check (concept is null or length(concept) <= 120),
  purchased_on          date not null,
  amount_minor          bigint not null,
  is_refund             boolean not null default false,
  refund_of_purchase_id uuid,
  installment_number    smallint not null default 1,
  installment_count     smallint not null default 1,
  scope                 public.split_scope not null,
  visibility            public.visibility not null,
  created_by_member_id  uuid not null,
  created_at            timestamptz not null default now(),
  updated_by_member_id  uuid,
  updated_at            timestamptz,
  deleted_by_member_id  uuid,
  deleted_at            timestamptz,
  unique (household_id, id),
  unique (purchase_id, installment_number),
  foreign key (household_id, purchase_id)           references public.purchases (household_id, id),
  foreign key (household_id, cycle_id)              references public.billing_cycles (household_id, id),
  foreign key (household_id, statement_id)          references public.card_statements (household_id, id),
  foreign key (household_id, category_id)           references public.categories (household_id, id),
  foreign key (household_id, payment_method_id)     references public.payment_methods (household_id, id),
  foreign key (payment_method_id, card_id)          references public.payment_cards (payment_method_id, id),
  foreign key (household_id, paid_by_member_id)     references public.household_members (household_id, id),
  foreign key (household_id, refund_of_purchase_id) references public.purchases (household_id, id),
  foreign key (household_id, created_by_member_id)  references public.household_members (household_id, id),
  foreign key (household_id, updated_by_member_id)  references public.household_members (household_id, id),
  foreign key (household_id, deleted_by_member_id)  references public.household_members (household_id, id),
  check (case when is_refund then amount_minor < 0 else amount_minor > 0 end),
  check (refund_of_purchase_id is null or is_refund),
  check (not is_refund or installment_count = 1),
  check (installment_number between 1 and installment_count),
  check (scope <> 'common' or visibility = 'open'),
  check ((deleted_at is null) = (deleted_by_member_id is null))
);
create index transactions_cycle_idx    on public.transactions (household_id, cycle_id, purchased_on desc) where deleted_at is null;
create index transactions_category_idx on public.transactions (household_id, category_id) where deleted_at is null;
create index transactions_payer_idx    on public.transactions (household_id, paid_by_member_id) where deleted_at is null;
create index transactions_refund_idx   on public.transactions (refund_of_purchase_id) where refund_of_purchase_id is not null;
create index transactions_statement_idx on public.transactions (statement_id) where statement_id is not null;

create table public.transaction_shares (
  transaction_id uuid not null,
  household_id   uuid not null references public.households(id) on delete cascade,
  member_id      uuid not null,
  amount_minor   bigint not null,
  primary key (transaction_id, member_id),
  foreign key (household_id, transaction_id)
    references public.transactions (household_id, id) on delete cascade,
  foreign key (household_id, member_id)
    references public.household_members (household_id, id)
);
create index transaction_shares_member_idx on public.transaction_shares (household_id, member_id);

-- El reparto suma exactamente el monto, y el fondo común no consume.
create function private.check_shares()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tx_id  uuid;
  amount bigint;
  total  bigint;
begin
  if tg_table_name = 'transactions' then
    tx_id := new.id;
  elsif tg_op = 'DELETE' then
    tx_id := old.transaction_id;
  else
    tx_id := new.transaction_id;
  end if;

  select t.amount_minor into amount from public.transactions t where t.id = tx_id;
  if not found then return null; end if;

  select coalesce(sum(s.amount_minor), 0) into total
    from public.transaction_shares s where s.transaction_id = tx_id;
  if total <> amount then
    raise exception 'El reparto (%) no coincide con el monto (%)', total, amount
      using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.transaction_shares s
              where s.transaction_id = tx_id
                and (case when amount < 0 then s.amount_minor > 0 else s.amount_minor < 0 end)) then
    raise exception 'Ninguna parte puede tener signo contrario al monto'
      using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.transaction_shares s
               join public.household_members m on m.id = s.member_id
              where s.transaction_id = tx_id and m.kind = 'fund') then
    raise exception 'El fondo común no puede tener parte en un gasto'
      using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger transactions_shares_total
  after insert or update of amount_minor on public.transactions
  deferrable initially deferred for each row execute function private.check_shares();
create constraint trigger transaction_shares_total
  after insert or update or delete on public.transaction_shares
  deferrable initially deferred for each row execute function private.check_shares();

-- ---------------------------------------------------------------------------
-- Gastos fijos
-- ---------------------------------------------------------------------------
create table public.recurring_expenses (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households(id) on delete cascade,
  concept              text not null check (length(btrim(concept)) between 1 and 120),
  category_id          uuid not null,
  payment_method_id    uuid not null,
  card_id              uuid,
  paid_by_member_id    uuid not null,
  estimated_minor      bigint not null check (estimated_minor > 0),
  date_rule            jsonb not null check (private.is_date_rule(date_rule, false)),
  auto_confirm         boolean not null default false,
  split_basis          public.split_basis,  -- NULL = regla vigente del hogar; si no, recurring_shares
  scope                public.split_scope not null,
  visibility           public.visibility not null,
  starts_on            date not null,
  ends_on              date,
  created_by_member_id uuid not null,
  created_at           timestamptz not null default now(),
  unique (household_id, id),
  foreign key (household_id, category_id)          references public.categories (household_id, id),
  foreign key (household_id, payment_method_id)    references public.payment_methods (household_id, id),
  foreign key (payment_method_id, card_id)         references public.payment_cards (payment_method_id, id),
  foreign key (household_id, paid_by_member_id)    references public.household_members (household_id, id),
  foreign key (household_id, created_by_member_id) references public.household_members (household_id, id),
  check (scope <> 'common' or visibility = 'open'),
  check (ends_on is null or ends_on >= starts_on),
  check (split_basis is not null or scope = 'common')
);

create table public.recurring_shares (
  recurring_id uuid not null,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id    uuid not null,
  weight       numeric(5,2) not null check (weight > 0 and weight <= 100),
  primary key (recurring_id, member_id),
  foreign key (household_id, recurring_id)
    references public.recurring_expenses (household_id, id) on delete cascade,
  foreign key (household_id, member_id)
    references public.household_members (household_id, id)
);

create table public.recurring_occurrences (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households(id) on delete cascade,
  recurring_id    uuid not null,
  cycle_id        uuid not null,
  expected_on     date not null,
  estimated_minor bigint not null check (estimated_minor > 0),
  status          public.occurrence_status not null default 'pending',
  transaction_id  uuid,
  unique (recurring_id, cycle_id),
  foreign key (household_id, recurring_id)   references public.recurring_expenses (household_id, id),
  foreign key (household_id, cycle_id)       references public.billing_cycles (household_id, id),
  foreign key (household_id, transaction_id) references public.transactions (household_id, id),
  check ((status = 'confirmed') = (transaction_id is not null))
);
create index recurring_occurrences_cycle_idx on public.recurring_occurrences (household_id, cycle_id, status);

-- ---------------------------------------------------------------------------
-- Pagos entre miembros
-- ---------------------------------------------------------------------------
create table public.settlement_payments (
  id                     uuid primary key default gen_random_uuid(),
  household_id           uuid not null references public.households(id) on delete cascade,
  from_member_id         uuid not null,
  to_member_id           uuid not null,
  amount_minor           bigint not null check (amount_minor > 0),
  paid_on                date not null,
  note                   text check (note is null or length(note) <= 200),
  status                 public.payment_status not null default 'pending',
  created_by_member_id   uuid not null,
  created_at             timestamptz not null default now(),
  resolved_by_member_id  uuid,           -- quien confirmó o rechazó
  resolved_at            timestamptz,
  resolved_on_behalf     boolean not null default false,  -- responsable en nombre del receptor
  resolved_by_payer      boolean not null default false,  -- no había otro registrado
  rejection_note         text,
  unique (household_id, id),
  foreign key (household_id, from_member_id)        references public.household_members (household_id, id),
  foreign key (household_id, to_member_id)          references public.household_members (household_id, id),
  foreign key (household_id, created_by_member_id)  references public.household_members (household_id, id),
  foreign key (household_id, resolved_by_member_id) references public.household_members (household_id, id),
  check (from_member_id <> to_member_id),
  check (status not in ('confirmed', 'rejected')
         or (resolved_by_member_id is not null and resolved_at is not null))
);
create index settlement_payments_from_idx on public.settlement_payments (household_id, from_member_id, status);
create index settlement_payments_to_idx   on public.settlement_payments (household_id, to_member_id, status);

-- ---------------------------------------------------------------------------
-- Tope y avisos
-- ---------------------------------------------------------------------------
create table public.budget_configs (
  household_id uuid primary key references public.households(id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  thresholds   smallint[] not null default '{75,90,100}',
  check (cardinality(thresholds) between 1 and 5
         and 1 <= all (thresholds) and 200 >= all (thresholds))
);

create table public.push_tokens (
  token      text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- Solo la leen las funciones de servidor. dedupe_key evita repetir un aviso.
create table private.notification_outbox (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  dedupe_key text not null,
  payload    jsonb not null,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  unique (user_id, dedupe_key)
);

-- ---------------------------------------------------------------------------
-- Funciones de acceso. SECURITY DEFINER para no disparar RLS en cadena.
-- ---------------------------------------------------------------------------
create function private.my_member_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.household_members m
   where m.user_id = auth.uid() and m.status = 'active';
$$;

create function private.my_household_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select m.household_id from public.household_members m
   where m.user_id = auth.uid() and m.status = 'active';
$$;

create function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
                  where m.user_id = auth.uid() and m.status = 'active' and m.role = 'admin');
$$;

-- Yo + miembros sin conexión y fondo a mi cargo. Excluye ex miembros: su
-- responsable puede confirmar pagos, pero no ver sus gastos privados.
create function private.my_represented_ids()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}')
    from public.household_members m
   where m.status = 'active'
     and (m.id = private.my_member_id()
          or (m.user_id is null and m.guardian_member_id = private.my_member_id()));
$$;

-- Para pagos y saldos: lo anterior + ex miembros a mi cargo.
create function private.my_payable_ids()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}')
    from public.household_members m
   where m.id = private.my_member_id()
      or (m.guardian_member_id = private.my_member_id()
          and (m.user_id is null or m.status = 'inactive'));
$$;

create function private.household_today(p_household uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone h.time_zone)::date from public.households h where h.id = p_household;
$$;

create function private.has_share(p_transaction uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.transaction_shares s
                  where s.transaction_id = p_transaction
                    and s.member_id = any (private.my_represented_ids()));
$$;

create function private.can_see_transaction(p_transaction uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.transactions t
     where t.id = p_transaction
       and t.household_id = private.my_household_id()
       and (t.visibility = 'open'
            or t.created_by_member_id = private.my_member_id()
            or t.paid_by_member_id = any (private.my_represented_ids())
            or private.has_share(t.id)));
$$;

create function private.can_see_purchase(p_purchase uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.transactions t
                  where t.purchase_id = p_purchase and private.can_see_transaction(t.id));
$$;

create function private.can_see_recurring(p_recurring uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recurring_expenses r
     where r.id = p_recurring
       and r.household_id = private.my_household_id()
       and (r.visibility = 'open'
            or r.created_by_member_id = private.my_member_id()
            or r.paid_by_member_id = any (private.my_represented_ids())
            or exists (select 1 from public.recurring_shares s
                        where s.recurring_id = r.id
                          and s.member_id = any (private.my_represented_ids()))));
$$;

-- Abierto por completo: nadie privado y ningún gasto privado guardado. Solo
-- entonces los saldos de todos no permiten deducir gastos ajenos.
create function private.household_is_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.household_members m
                      where m.household_id = private.my_household_id()
                        and m.status = 'active' and m.visibility = 'private')
     and not exists (select 1 from public.transactions t
                      where t.household_id = private.my_household_id()
                        and t.visibility = 'private' and t.deleted_at is null);
$$;

-- ---------------------------------------------------------------------------
-- Saldos de a pares. Positivo: p_member le debe a other_member_id.
-- Excluye períodos futuros, borrados y pagos sin confirmar.
-- ---------------------------------------------------------------------------
create function public.my_balances(p_member uuid default null)
returns table (other_member_id uuid, owed_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  me    uuid := coalesce(p_member, private.my_member_id());
  hh    uuid := private.my_household_id();
  today date;
begin
  if me is null or not (me = any (private.my_payable_ids())) then
    raise exception 'Sin acceso a ese saldo' using errcode = 'insufficient_privilege';
  end if;
  today := private.household_today(hh);

  return query
  with movements as (
    select s.member_id as debtor, t.paid_by_member_id as creditor, s.amount_minor as amount
      from public.transactions t
      join public.transaction_shares s on s.transaction_id = t.id
      join public.billing_cycles c on c.id = t.cycle_id
     where t.household_id = hh and t.deleted_at is null
       and c.starts_on <= today
       and s.member_id <> t.paid_by_member_id
       and (s.member_id = me or t.paid_by_member_id = me)
    union all
    select p.from_member_id, p.to_member_id, -p.amount_minor
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'confirmed'
       and (p.from_member_id = me or p.to_member_id = me)
  )
  select case when m.debtor = me then m.creditor else m.debtor end,
         sum(case when m.debtor = me then m.amount else -m.amount end)::bigint
    from movements m
   group by 1
  having sum(case when m.debtor = me then m.amount else -m.amount end) <> 0;
end $$;

-- ---------------------------------------------------------------------------
-- Permisos. Supabase otorga todo por defecto: se quita y se da lo mínimo.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

grant select on
  public.households, public.household_members, public.household_invitations,
  public.billing_cycles, public.categories, public.payment_methods, public.payment_cards,
  public.card_statements, public.purchases, public.transactions, public.transaction_shares,
  public.recurring_expenses, public.recurring_shares, public.recurring_occurrences,
  public.settlement_payments, public.budget_configs, public.push_tokens
to authenticated;

grant update (name, default_visibility, settlement_enabled, card_counting, time_zone)
  on public.households to authenticated;
grant insert (household_id, name, icon), update (name, icon, archived_at)
  on public.categories to authenticated;
grant insert, update, delete on public.budget_configs to authenticated;
grant insert, update, delete on public.push_tokens to authenticated;

grant execute on function
  private.my_member_id(), private.my_household_id(), private.is_admin(),
  private.my_represented_ids(), private.my_payable_ids(), private.has_share(uuid),
  private.can_see_transaction(uuid), private.can_see_purchase(uuid),
  private.can_see_recurring(uuid), private.household_is_open()
to authenticated;
grant execute on function public.my_balances(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.households            enable row level security;
alter table public.household_members     enable row level security;
alter table public.household_invitations enable row level security;
alter table public.billing_cycles        enable row level security;
alter table public.categories            enable row level security;
alter table public.payment_methods       enable row level security;
alter table public.payment_cards         enable row level security;
alter table public.card_statements       enable row level security;
alter table public.purchases             enable row level security;
alter table public.transactions          enable row level security;
alter table public.transaction_shares    enable row level security;
alter table public.recurring_expenses    enable row level security;
alter table public.recurring_shares      enable row level security;
alter table public.recurring_occurrences enable row level security;
alter table public.settlement_payments   enable row level security;
alter table public.budget_configs        enable row level security;
alter table public.push_tokens           enable row level security;
alter table private.notification_outbox  enable row level security;

create policy households_read on public.households for select to authenticated
  using (id = (select private.my_household_id()));
create policy households_admin_update on public.households for update to authenticated
  using (id = (select private.my_household_id()) and (select private.is_admin()))
  with check (id = (select private.my_household_id()));

create policy members_read on public.household_members for select to authenticated
  using (household_id = (select private.my_household_id()));

create policy invitations_admin_read on public.household_invitations for select to authenticated
  using (household_id = (select private.my_household_id()) and (select private.is_admin()));

create policy cycles_read on public.billing_cycles for select to authenticated
  using (household_id = (select private.my_household_id()));

create policy categories_read on public.categories for select to authenticated
  using (household_id = (select private.my_household_id()));
create policy categories_admin_insert on public.categories for insert to authenticated
  with check (household_id = (select private.my_household_id()) and (select private.is_admin()));
create policy categories_admin_update on public.categories for update to authenticated
  using (household_id = (select private.my_household_id()) and (select private.is_admin()))
  with check (household_id = (select private.my_household_id()));

create policy methods_read on public.payment_methods for select to authenticated
  using (household_id = (select private.my_household_id()));
create policy cards_read on public.payment_cards for select to authenticated
  using (household_id = (select private.my_household_id()));
create policy statements_read on public.card_statements for select to authenticated
  using (household_id = (select private.my_household_id()));

create policy purchases_read on public.purchases for select to authenticated
  using (household_id = (select private.my_household_id()) and private.can_see_purchase(id));
create policy transactions_read on public.transactions for select to authenticated
  using (household_id = (select private.my_household_id())
         and (visibility = 'open' or private.can_see_transaction(id)));
create policy shares_read on public.transaction_shares for select to authenticated
  using (household_id = (select private.my_household_id())
         and private.can_see_transaction(transaction_id));

create policy recurring_read on public.recurring_expenses for select to authenticated
  using (household_id = (select private.my_household_id())
         and (visibility = 'open' or private.can_see_recurring(id)));
create policy recurring_shares_read on public.recurring_shares for select to authenticated
  using (household_id = (select private.my_household_id())
         and private.can_see_recurring(recurring_id));
create policy occurrences_read on public.recurring_occurrences for select to authenticated
  using (household_id = (select private.my_household_id())
         and private.can_see_recurring(recurring_id));

create policy payments_read on public.settlement_payments for select to authenticated
  using (household_id = (select private.my_household_id())
         and (from_member_id = any ((select private.my_payable_ids())::uuid[])
              or to_member_id = any ((select private.my_payable_ids())::uuid[])
              or created_by_member_id = (select private.my_member_id())
              or (select private.household_is_open())));

create policy budget_read on public.budget_configs for select to authenticated
  using (household_id = (select private.my_household_id()));
create policy budget_admin_write on public.budget_configs for all to authenticated
  using (household_id = (select private.my_household_id()) and (select private.is_admin()))
  with check (household_id = (select private.my_household_id()) and (select private.is_admin()));

create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Realtime solo avisa "algo cambió"; la app vuelve a consultar bajo RLS.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.transactions, public.settlement_payments, public.recurring_occurrences;
  end if;
end $$;

-- Supabase otorga permisos a anon y authenticated sobre lo que se cree después: se quitan.
-- El permiso de PUBLIC sobre funciones no se puede quitar por esquema: cada función nueva
-- lleva su propio revoke, y una prueba lo controla.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
