-- A recent success can prove health. Resolve any remaining jobs in one history scan.
CREATE OR REPLACE FUNCTION task_internal.monitor_task_crons()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sent_count integer:=0;
BEGIN
  WITH required(jobname) AS (VALUES ('docubox-task-reconcile'),('docubox-task-extended'),
    ('docubox-task-custom-pipeline'),('docubox-task-form-signatures'),
    ('docubox-task-risk-signals')),
  recent AS MATERIALIZED (
    SELECT jobid, status, start_time
    FROM cron.job_run_details
    ORDER BY runid DESC LIMIT 256
  ),
  matched_jobs AS MATERIALIZED (
    SELECT required.jobname, job.jobid, job.active
    FROM required LEFT JOIN cron.job job ON job.jobname=required.jobname
  ),
  unconfirmed AS MATERIALIZED (
    SELECT jobname, jobid FROM matched_jobs
    WHERE jobid IS NOT NULL AND active IS NOT FALSE
      AND NOT EXISTS (
        SELECT 1 FROM recent run WHERE run.jobid=matched_jobs.jobid
          AND run.status='succeeded' AND run.start_time>now()-interval '90 minutes'
      )
  ),
  historical_success AS MATERIALIZED (
    SELECT DISTINCT run.jobid FROM cron.job_run_details run
    WHERE EXISTS (SELECT 1 FROM unconfirmed)
      AND run.status='succeeded'
      AND run.start_time>(SELECT now()-interval '90 minutes')
  ),
  unhealthy AS (
    SELECT jobname FROM matched_jobs WHERE jobid IS NULL OR NOT active
    UNION ALL
    SELECT jobname FROM unconfirmed
    WHERE NOT EXISTS (
      SELECT 1 FROM historical_success run WHERE run.jobid=unconfirmed.jobid
    )
  ), inserted AS (
    INSERT INTO public.notifications(user_id,workspace_id,type,title,description,priority,
      category,event_type,severity,action_url,action_label,idempotency_key)
    SELECT member.user_id,member.workspace_id,'task_automation_health',
      'Automatización de tareas sin ejecución reciente',
      'Revisa la ejecución programada '||unhealthy.jobname||'.',
      'high','SYSTEM','task.automation_failed','warning',
      '/mis-tareas/automatizaciones','Ver automatizaciones',
      'task-cron:'||unhealthy.jobname||':'||member.workspace_id::text||':'||member.user_id::text||':'||current_date::text
    FROM unhealthy CROSS JOIN public.workspace_members member
    WHERE member.status='active' AND member.role IN ('owner','admin')
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
    RETURNING id
  ) SELECT count(*) INTO sent_count FROM inserted;
  RETURN sent_count;
END;
$$;
