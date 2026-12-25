-- Allow the JoyAI WebSocket endpoint to use the existing encrypted integration store.
-- The original allow-list predates JoyAI and rejects JOYAI_WS_URL during every upsert.
alter table public.integration_secrets
  drop constraint if exists integration_secrets_name_check;

alter table public.integration_secrets
  add constraint integration_secrets_name_check
  check (name in (
    'RUNPOD_API_KEY',
    'RUNPOD_POD_ID',
    'GPU_STREAM_URL',
    'GPU_STREAM_SECRET',
    'RUNPOD_ENDPOINT_ID',
    'RUNPOD_WEBHOOK_SECRET',
    'JOYAI_WS_URL'
  ));
