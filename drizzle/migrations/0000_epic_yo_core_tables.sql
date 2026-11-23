-- ===== Enums =====
create type public.app_role as enum ('super_admin', 'user');
create type public.account_status as enum ('active', 'suspended');
create type public.payment_status as enum ('pending', 'success', 'failed', 'abandoned');
create type public.credit_tx_type as enum ('purchase', 'reservation', 'usage', 'release', 'refund', 'admin_grant', 'admin_deduct');
create type public.job_status as enum ('queued', 'running', 'completed', 'failed', 'cancelled');
create type public.job_kind as enum ('video', 'voice', 'face', 'effects', 'stream');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- ===== profiles =====
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  country text,
  preferred_currency text not null default 'NGN' check (preferred_currency in ('NGN', 'USD')),
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, country, preferred_currency) on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- ===== user_roles =====
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_super_admin(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(_user_id, 'super_admin')
$$;

-- Super Admin seats: max two, only the database owner can add or remove them.
create or replace function public.guard_user_roles()
returns trigger language plpgsql set search_path = public as $$
declare _count int;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Role rows cannot be modified';
  end if;
  if (tg_op = 'INSERT' and new.role = 'super_admin') or (tg_op = 'DELETE' and old.role = 'super_admin') then
    if current_user in ('anon', 'authenticated', 'service_role') then
      raise exception 'Super Admin roles can only be changed by the database owner';
    end if;
  end if;
  if tg_op = 'INSERT' and new.role = 'super_admin' then
    perform pg_advisory_xact_lock(hashtext('epic_yo_super_admin_seats'));
    select count(*) into _count from public.user_roles where role = 'super_admin';
    if _count >= 2 then
      raise exception 'Only two Super Admin accounts are allowed';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger user_roles_guard before insert or update or delete on public.user_roles
  for each row execute function public.guard_user_roles();

create policy "Users view own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Super admins view all profiles" on public.profiles for select to authenticated using (public.is_super_admin(auth.uid()));
create policy "Users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create policy "Users view own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);
create policy "Super admins view all roles" on public.user_roles for select to authenticated using (public.is_super_admin(auth.uid()));

-- ===== credit_balances =====
create table public.credit_balances (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  reserved bigint not null default 0 check (reserved >= 0),
  lifetime_purchased bigint not null default 0 check (lifetime_purchased >= 0),
  lifetime_used bigint not null default 0 check (lifetime_used >= 0),
  updated_at timestamptz not null default now()
);
grant select on public.credit_balances to authenticated;
grant all on public.credit_balances to service_role;
alter table public.credit_balances enable row level security;
create trigger credit_balances_updated_at before update on public.credit_balances for each row execute function public.set_updated_at();
create policy "Users view own balance" on public.credit_balances for select to authenticated using (auth.uid() = user_id);
create policy "Super admins view all balances" on public.credit_balances for select to authenticated using (public.is_super_admin(auth.uid()));

-- ===== pricing_packages =====
create table public.pricing_packages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  credits integer not null check (credits > 0),
  price_ngn_kobo bigint not null check (price_ngn_kobo > 0),
  price_usd_cents bigint check (price_usd_cents is null or price_usd_cents > 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.pricing_packages to anon, authenticated;
grant all on public.pricing_packages to service_role;
alter table public.pricing_packages enable row level security;
create trigger pricing_packages_updated_at before update on public.pricing_packages for each row execute function public.set_updated_at();
create policy "Anyone views active packages" on public.pricing_packages for select to anon, authenticated using (is_active);
create policy "Super admins view all packages" on public.pricing_packages for select to authenticated using (public.is_super_admin(auth.uid()));

insert into public.pricing_packages (slug, name, credits, price_ngn_kobo, sort_order) values
  ('starter', 'Starter', 360, 1999900, 1),
  ('pro', 'Pro', 1200, 5999900, 2),
  ('premium', 'Premium', 2400, 11999900, 3),
  ('ultimate', 'Ultimate', 6000, 27999900, 4),
  ('creator', 'Creator', 14400, 64999900, 5);

-- ===== app_settings =====
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
grant select on public.app_settings to anon, authenticated;
grant all on public.app_settings to service_role;
alter table public.app_settings enable row level security;
create trigger app_settings_updated_at before update on public.app_settings for each row execute function public.set_updated_at();
create policy "Anyone views settings" on public.app_settings for select to anon, authenticated using (true);

insert into public.app_settings (key, value, description) values
  ('payments_enabled', 'false', 'Accept Paystack payments. Pending GPU cost testing.'),
  ('gpu_processing_enabled', 'false', 'Send processing jobs to RunPod. Pending GPU integration.');

-- ===== payments =====
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  package_id uuid references public.pricing_packages(id) on delete set null,
  provider text not null default 'paystack',
  reference text not null unique,
  currency text not null check (currency in ('NGN', 'USD')),
  amount_minor bigint not null check (amount_minor > 0),
  credits integer not null check (credits > 0),
  status public.payment_status not null default 'pending',
  provider_transaction_id text,
  channel text,
  failure_reason text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_user_idx on public.payments (user_id, created_at desc);
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
alter table public.payments enable row level security;
create trigger payments_updated_at before update on public.payments for each row execute function public.set_updated_at();
create policy "Users view own payments" on public.payments for select to authenticated using (auth.uid() = user_id);
create policy "Super admins view all payments" on public.payments for select to authenticated using (public.is_super_admin(auth.uid()));

-- ===== processing_jobs =====
create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind public.job_kind not null,
  status public.job_status not null default 'queued',
  provider text not null default 'runpod',
  provider_job_id text unique,
  estimated_minutes numeric(10, 2) not null check (estimated_minutes > 0),
  reserved_credits bigint not null default 0 check (reserved_credits >= 0),
  actual_seconds numeric(12, 3),
  charged_credits bigint not null default 0 check (charged_credits >= 0),
  unlimited boolean not null default false,
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index processing_jobs_user_idx on public.processing_jobs (user_id, created_at desc);
grant select on public.processing_jobs to authenticated;
grant all on public.processing_jobs to service_role;
alter table public.processing_jobs enable row level security;
create trigger processing_jobs_updated_at before update on public.processing_jobs for each row execute function public.set_updated_at();
create policy "Users view own jobs" on public.processing_jobs for select to authenticated using (auth.uid() = user_id);
create policy "Super admins view all jobs" on public.processing_jobs for select to authenticated using (public.is_super_admin(auth.uid()));

-- ===== credit_transactions =====
create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type public.credit_tx_type not null,
  amount bigint not null,
  balance_after bigint not null check (balance_after >= 0),
  payment_id uuid references public.payments(id) on delete set null,
  job_id uuid references public.processing_jobs(id) on delete set null,
  description text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index credit_transactions_user_idx on public.credit_transactions (user_id, created_at desc);
grant select on public.credit_transactions to authenticated;
grant all on public.credit_transactions to service_role;
alter table public.credit_transactions enable row level security;
create policy "Users view own transactions" on public.credit_transactions for select to authenticated using (auth.uid() = user_id);
create policy "Super admins view all transactions" on public.credit_transactions for select to authenticated using (public.is_super_admin(auth.uid()));

-- ===== audit_logs =====
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
grant select on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create policy "Super admins view audit logs" on public.audit_logs for select to authenticated using (public.is_super_admin(auth.uid()));

create or replace function public.write_audit(_actor uuid, _action text, _target_type text, _target_id text, _details jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (actor_id, action, target_type, target_id, details)
  values (_actor, _action, _target_type, _target_id, coalesce(_details, '{}'::jsonb));
$$;

-- ===== New user setup =====
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'user') on conflict do nothing;
  insert into public.credit_balances (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users for each row execute function public.handle_user_email_change();

-- Backfill existing accounts
insert into public.profiles (id, email, display_name)
  select id, email, split_part(email, '@', 1) from auth.users on conflict (id) do nothing;
insert into public.user_roles (user_id, role)
  select id, 'user' from auth.users on conflict do nothing;
insert into public.credit_balances (user_id)
  select id from auth.users on conflict do nothing;