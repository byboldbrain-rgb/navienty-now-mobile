create table now.push_registration_health (
 user_id uuid references auth.users(id) on delete cascade,
 platform text not null check(platform in ('android','ios')),
 outcome text not null check(outcome in ('registered','permission_denied','permission_pending','token_failed','subscription_failed','setup_failed','project_missing')),
 seen_at timestamptz not null default now(),
 primary key(user_id,platform)
);
alter table now.push_registration_health enable row level security;
revoke all on now.push_registration_health from public,anon,authenticated;
create function now.report_push_registration(p_platform text,p_outcome text) returns void
language sql security definer set search_path='' as $$
 insert into now.push_registration_health as h(user_id,platform,outcome)
 values(auth.uid(),p_platform,p_outcome)
 on conflict(user_id,platform) do update set outcome=excluded.outcome,seen_at=now()
 where h.outcome<>excluded.outcome or h.seen_at<now()-interval '1 hour';
$$;
revoke all on function now.report_push_registration(text,text) from public,anon;
grant execute on function now.report_push_registration(text,text) to authenticated;
create view now.push_registration_summary as
 select platform,outcome,count(*) as sessions from now.push_registration_health
 where seen_at>=now()-interval '7 days' group by 1,2;
revoke all on now.push_registration_summary from public,anon,authenticated;
grant select on now.push_registration_summary to service_role;
select cron.schedule('now-purge-push-diagnostics','45 2 * * *','delete from now.push_registration_health where seen_at<now()-interval ''7 days''');
