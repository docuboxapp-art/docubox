-- List only sessions whose Docubox deadlines have not passed, even when
-- the enforcement RPC has not yet recorded an expiration.
create or replace function public.list_docubox_my_sessions()
returns table (id uuid, user_agent text, is_current boolean, last_active_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with account as (
    select
      u.id,
      case
        when coalesce(u.is_super_admin, false) or r.role_key = 'DOCUBOX_SUPER_ADMIN'
          then least(900, coalesce(p.session_lock_minutes, 45) * 60)
        else coalesce(p.session_lock_minutes, 45) * 60
      end as inactivity_seconds,
      case
        when coalesce(u.is_super_admin, false) or staff.user_id is not null
          then interval '4 hours'
        else interval '8 hours'
      end as maximum_age
    from auth.users u
    left join public.user_profiles p on p.id = u.id
    left join public.platform_staff staff on staff.user_id = u.id
      and staff.status = 'active' and (staff.valid_until is null or staff.valid_until > now())
    left join public.platform_roles r on r.id = staff.role_id
    where u.id = (select auth.uid())
  )
  select
    s.id,
    s.user_agent,
    s.id::text = (select auth.jwt()->>'session_id'),
    coalesce(a.last_user_activity_at, s.created_at),
    s.created_at
  from account
  join auth.sessions s on s.user_id = account.id
  left join public.docubox_session_activity a on a.session_id = s.id and a.user_id = s.user_id
  where (s.not_after is null or s.not_after > now())
    and a.absolute_expired_at is null
    and a.inactivity_expired_at is null
    and s.created_at + account.maximum_age > now()
    and coalesce(a.last_user_activity_at, s.created_at)
      + make_interval(secs => account.inactivity_seconds) > now()
  order by 3 desc, 4 desc
  limit 50
$$;

revoke all on function public.list_docubox_my_sessions() from public, anon;
grant execute on function public.list_docubox_my_sessions() to authenticated;
