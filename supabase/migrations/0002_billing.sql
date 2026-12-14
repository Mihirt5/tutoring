-- Billing state is writable only with the server's service-role credentials.
create table public.billing_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('sandbox', 'live')),
  customer_id text unique not null,
  blocked boolean not null default false,
  primary key (user_id, environment)
);
alter table public.billing_accounts enable row level security;
create policy "billing_accounts: read own" on public.billing_accounts
  for select using (auth.uid() = user_id);

create table public.billing_events (
  event_id text primary key,
  environment text not null check (environment in ('sandbox', 'live')),
  event_type text not null,
  customer_id text,
  created_at timestamptz not null default now()
);
alter table public.billing_events enable row level security;

create table public.feature_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('sandbox', 'live')),
  feature text not null,
  period text not null,
  used integer not null default 0,
  primary key (user_id, environment, feature, period)
);
alter table public.feature_usage enable row level security;

revoke all on public.billing_accounts, public.billing_events, public.feature_usage from anon, authenticated;
grant select on public.billing_accounts to authenticated;
grant select, insert, update on public.billing_accounts, public.billing_events, public.feature_usage to service_role;

-- Atomic quota enforcement; concurrent requests cannot overspend the allowance.
create function public.claim_feature_usage(p_user uuid, p_environment text, p_feature text, p_period text, p_limit integer)
returns boolean language plpgsql security invoker set search_path = public as $$
declare claimed integer;
begin
  if p_limit < 1 then return false; end if;
  insert into public.feature_usage(user_id, environment, feature, period, used)
    values (p_user, p_environment, p_feature, p_period, 1)
  on conflict (user_id, environment, feature, period) do update
    set used = feature_usage.used + 1 where feature_usage.used < p_limit
  returning used into claimed;
  return claimed is not null;
end;
$$;
revoke all on function public.claim_feature_usage(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_feature_usage(uuid, text, text, text, integer) to service_role;
