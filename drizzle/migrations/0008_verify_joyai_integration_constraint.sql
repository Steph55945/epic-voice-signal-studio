DO $$
DECLARE
  constraint_definition text;
BEGIN
  SELECT pg_get_constraintdef(c.oid)
    INTO constraint_definition
  FROM pg_constraint c
  WHERE c.conrelid = 'public.integration_secrets'::regclass
    AND c.conname = 'integration_secrets_name_check';

  IF constraint_definition IS NULL THEN
    RAISE EXCEPTION 'integration_secrets_name_check is missing';
  END IF;

  IF constraint_definition NOT LIKE '%RUNPOD_API_KEY%'
     OR constraint_definition NOT LIKE '%RUNPOD_POD_ID%'
     OR constraint_definition NOT LIKE '%GPU_STREAM_URL%'
     OR constraint_definition NOT LIKE '%GPU_STREAM_SECRET%'
     OR constraint_definition NOT LIKE '%RUNPOD_ENDPOINT_ID%'
     OR constraint_definition NOT LIKE '%RUNPOD_WEBHOOK_SECRET%'
     OR constraint_definition NOT LIKE '%JOYAI_WS_URL%' THEN
    RAISE EXCEPTION 'integration_secrets_name_check does not preserve the full RunPod allow-list and JoyAI';
  END IF;
END $$;