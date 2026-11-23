create table public.integration_secrets (
  name text primary key check (name in ('RUNPOD_API_KEY','RUNPOD_POD_ID','GPU_STREAM_URL','GPU_STREAM_SECRET','RUNPOD_ENDPOINT_ID','RUNPOD_WEBHOOK_SECRET')),
  ciphertext text not null check (length(ciphertext) between 10 and 4096),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
revoke all on public.integration_secrets from public, anon, authenticated;
grant all on public.integration_secrets to service_role;
alter table public.integration_secrets enable row level security;
comment on table public.integration_secrets is 'AES-GCM encrypted integration keys; server-only (service_role), written after a Super Admin check.';