-- Bound index creation and catalog changes on a busy instance.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE INDEX form_send_schedules_ready_time_idx
  ON public.form_send_schedules (scheduled_at)
  WHERE status IN ('scheduled', 'retrying') AND next_retry_at IS NULL;

CREATE INDEX form_send_schedules_retry_time_idx
  ON public.form_send_schedules (next_retry_at)
  WHERE status IN ('scheduled', 'retrying') AND next_retry_at IS NOT NULL;

CREATE INDEX form_send_schedules_expired_claim_idx
  ON public.form_send_schedules (claim_expires_at)
  WHERE status = 'processing' AND claim_expires_at IS NOT NULL;

CREATE INDEX case_invitation_dispatch_expiry_idx
  ON public.case_participant_invitations (expires_at, not_before)
  WHERE revoked_at IS NULL AND attempt_count < 8
    AND delivery_status IN ('pending', 'retrying', 'failed', 'sending');

CREATE INDEX case_invitation_codes_dispatch_idx
  ON public.case_invitation_codes (invitation_id)
  WHERE attempt_count < 8 AND delivery_status IN ('pending', 'retrying', 'failed', 'sending');

-- Keep link and access-code eligibility together while allowing each branch
-- to use its own queue index. The cron can stop at the first eligible case.
CREATE FUNCTION case_runtime_private.case_dispatch_candidates()
RETURNS TABLE (id uuid, owner_user_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
  SELECT c.id, c.owner_user_id
  FROM (
    SELECT i.case_file_id
    FROM public.case_participant_invitations AS i
    WHERE i.revoked_at IS NULL AND i.not_before <= now() AND i.expires_at > now()
      AND i.attempt_count < 8
      AND i.delivery_status IN ('pending', 'retrying', 'failed', 'sending')
      AND (
        i.delivery_status IN ('pending', 'retrying')
        OR (i.delivery_status = 'failed' AND COALESCE(i.first_attempt_at, now()) > now() - interval '23 hours')
        OR (i.delivery_status = 'sending' AND i.claim_expires_at < now())
      )
    UNION ALL
    SELECT i.case_file_id
    FROM public.case_invitation_codes AS k
    JOIN public.case_participant_invitations AS i ON i.id = k.invitation_id
    WHERE i.revoked_at IS NULL AND i.not_before <= now() AND i.expires_at > now()
      AND i.delivery_status = 'sent' AND k.attempt_count < 8
      AND k.delivery_status IN ('pending', 'retrying', 'failed', 'sending')
      AND (k.delivery_status <> 'sending' OR k.claim_expires_at < now())
  ) AS pending
  JOIN public.case_launches AS l ON l.case_file_id = pending.case_file_id
  JOIN public.case_files AS c ON c.id = l.case_file_id
  WHERE c.status NOT IN ('sealed', 'cancelled')
    AND public.case_actor_eligible(c.workspace_id, c.owner_user_id, c.owner_user_id, 'member');
$$;

REVOKE ALL ON FUNCTION case_runtime_private.case_dispatch_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION case_runtime_private.case_dispatch_candidates() TO service_role;

CREATE OR REPLACE FUNCTION public.case_dispatch_due(p_limit integer DEFAULT 4)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(due) ORDER BY due.id), '[]'::jsonb)
  FROM (
    SELECT DISTINCT item.id, item.owner_user_id
    FROM case_runtime_private.case_dispatch_candidates() AS item
    ORDER BY item.id
    LIMIT GREATEST(1, LEAST(p_limit, 4))
  ) AS due;
$$;

CREATE OR REPLACE FUNCTION case_runtime_private.dispatch_due_invitations()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  config record;
  stamp text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM case_runtime_private.case_dispatch_candidates()) THEN
    RETURN;
  END IF;

  SELECT c.url, s.decrypted_secret INTO config
  FROM case_runtime_private.dispatch_config AS c
  JOIN vault.decrypted_secrets AS s ON s.id = c.secret_id
  WHERE c.singleton;

  IF config.url IS NOT NULL THEN
    stamp := floor(extract(epoch FROM now()))::bigint::text;
    PERFORM net.http_post(
      url := config.url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-docubox-cron-timestamp', stamp,
        'x-docubox-cron-signature', encode(extensions.hmac(stamp, config.decrypted_secret, 'sha256'), 'hex')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  END IF;
END;
$$;

DO $migration$
DECLARE
  dispatch_job_id bigint;
BEGIN
  SELECT jobid INTO STRICT dispatch_job_id
  FROM cron.job WHERE jobname = 'form-launch-dispatch';

  PERFORM cron.alter_job(job_id := dispatch_job_id, command := $command$
    SELECT net.http_post(
      url := config.dispatch_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-docubox-cron-timestamp', floor(extract(epoch FROM now()))::bigint::text,
        'x-docubox-cron-signature', encode(extensions.hmac(
          floor(extract(epoch FROM now()))::bigint::text,
          secret.decrypted_secret, 'sha256'), 'hex')
      ),
      body := '{}'::jsonb
    )
    FROM public.form_dispatch_config AS config
    JOIN vault.decrypted_secrets AS secret ON secret.id = config.secret_id
    WHERE EXISTS (
      SELECT 1 FROM public.form_send_schedules
      WHERE status IN ('scheduled', 'retrying') AND next_retry_at IS NULL AND scheduled_at <= now()
      UNION ALL
      SELECT 1 FROM public.form_send_schedules
      WHERE status IN ('scheduled', 'retrying') AND next_retry_at <= now()
      UNION ALL
      SELECT 1 FROM public.form_send_schedules
      WHERE status = 'processing' AND claim_expires_at <= now()
    );
  $command$);
END;
$migration$;
