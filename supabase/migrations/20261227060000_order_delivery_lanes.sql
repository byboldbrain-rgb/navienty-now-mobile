-- The existing minute worker remains the safety net while order wakes run independently.
create index if not exists order_push_ready on now.customer_notification_outbox(next_attempt_at,created_at)
 where resource_type='order' and status in ('processing','pending','failed') and attempt_count<6;

create or replace function now.claim_push_lane(p_orders boolean,p_limit int default 25)
returns setof now.customer_notification_outbox language sql security definer set search_path='' as $$
 with candidates as (
  select id from now.customer_notification_outbox
  where (resource_type='order')=p_orders and attempt_count<6 and
    ((status in ('pending','failed') and next_attempt_at<=now()) or
      (status='processing' and locked_at<now()-interval '5 minutes'))
  order by created_at,id for update skip locked limit greatest(1,least(100,p_limit))
 )
 update now.customer_notification_outbox o set status='processing',attempt_count=o.attempt_count+1,
 locked_at=now(),updated_at=now() from candidates c where c.id=o.id returning o.*;
$$;
revoke all on function now.claim_push_lane(boolean,int) from public,anon,authenticated;
grant execute on function now.claim_push_lane(boolean,int) to service_role;

alter table now.customer_notification_outbox drop constraint customer_notification_outbox_disposition_check,
 add constraint customer_notification_outbox_disposition_check check(delivery_disposition in
 ('ticketed','skipped_no_subscription','skipped_preference','deferred_quiet_hours','no_new_targets','failed','superseded'));

create or replace function now.check_order_push(p_id uuid,p_attempt int) returns boolean
language plpgsql security definer set search_path='' as $$
declare msg now.customer_notification_outbox%rowtype;
begin
 select * into msg from now.customer_notification_outbox where id=p_id and status='processing'
   and attempt_count=p_attempt and resource_type='order' for update;
 if not found then return false; end if;
 if exists(select from now.orders o where o.id=msg.resource_id and o.user_id=msg.user_id and
   case when msg.event_key='delay:eta' then o.status in ('confirmed','preparing','out_for_delivery')
   else o.status=msg.data->>'status' end) then return true; end if;
 update now.customer_notification_outbox set status='sent',delivery_disposition='superseded',
   locked_at=null,last_error=null,updated_at=now() where id=p_id;
 return false;
end $$;
revoke all on function now.check_order_push(uuid,int) from public,anon,authenticated;
grant execute on function now.check_order_push(uuid,int) to service_role;

create function now.order_push_retry_schedule() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='failed' and new.attempt_count<6 then
   new.next_attempt_at:=now()+make_interval(secs=>(array[5,15,45,120,300])[greatest(1,new.attempt_count)]);
 end if;
 return new;
end $$;
create trigger order_push_retry before update of status on now.customer_notification_outbox
for each row when (new.resource_type='order' and new.status='failed') execute function now.order_push_retry_schedule();

-- Private aggregate dashboard, no customer identifiers or notification bodies.
create view now.order_push_health with (security_invoker=true) as
with receipts as (
 select t.outbox_id,count(*) filter(where t.status='ok') ok,count(*) filter(where t.status='error') errors,
 count(*) filter(where t.status='pending') waiting from now.customer_notification_tickets t
 where t.created_at>=now()-interval '7 days' group by t.outbox_id
)
select date_trunc('hour',o.created_at at time zone 'Africa/Cairo') hour_cairo,o.event_key,
 count(*) total,count(*) filter(where o.delivery_disposition='ticketed') ticketed,
 count(*) filter(where o.delivery_disposition='skipped_no_subscription') missing_device,
 count(*) filter(where o.delivery_disposition='superseded') stale_skipped,
 count(*) filter(where o.delivery_disposition='skipped_preference') opted_out,
 count(*) filter(where o.status='failed') failed,count(*) filter(where o.status in ('pending','processing')) queued,
 count(*) filter(where o.attempt_count>1) retried,
 count(*) filter(where o.first_opened_at is not null) opened,
 coalesce(sum(r.ok),0) receipts_ok,coalesce(sum(r.errors),0) receipts_error,coalesce(sum(r.waiting),0) receipts_pending,
 round((percentile_cont(.5) within group(order by extract(epoch from o.sent_at-o.created_at))
 filter(where o.delivery_disposition='ticketed'))::numeric,2) p50_sec,
 round((percentile_cont(.95) within group(order by extract(epoch from o.sent_at-o.created_at))
 filter(where o.delivery_disposition='ticketed'))::numeric,2) p95_sec
 from now.customer_notification_outbox o left join receipts r on r.outbox_id=o.id
 where o.resource_type='order' and o.created_at>=now()-interval '7 days'
 group by 1,2 order by 1 desc,2;
revoke all on now.order_push_health from public,anon,authenticated;
grant select on now.order_push_health to service_role;
create table now.order_live_devices(
 token text primary key check(token ~ '^[a-f0-9]{32,256}$'),
 order_id uuid not null references now.orders(id) on delete cascade,
 user_id uuid not null,
 expires_at timestamptz not null default now()+interval '8 hours'
);
alter table now.order_live_devices enable row level security;
revoke all on now.order_live_devices from public,anon,authenticated;
grant select,delete on now.order_live_devices to service_role;
create function now.bind_order_activity(p_order uuid,p_token text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from now.orders where id=p_order and user_id=auth.uid()
    and status in ('waiting_confirmation','confirmed','preparing','out_for_delivery')) then
    raise exception 'order_not_active'; end if;
 insert into now.order_live_devices(token,order_id,user_id) values(lower(p_token),p_order,auth.uid())
 on conflict(token) do nothing;
end $$;
revoke all on function now.bind_order_activity(uuid,text) from public,anon;
grant execute on function now.bind_order_activity(uuid,text) to authenticated;
select cron.schedule('purge-ended-order-activities','13 * * * *','delete from now.order_live_devices where expires_at<now()');
