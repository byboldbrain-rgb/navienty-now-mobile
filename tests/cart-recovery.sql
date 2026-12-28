begin;
create temp table customer_notification_preferences as select * from now.customer_notification_preferences with no data;
create temp table customer_notification_outbox as select * from now.customer_notification_outbox with no data;
create temp table customer_push_subscriptions as select * from now.customer_push_subscriptions with no data;
create temp table orders as select * from now.orders with no data;
create temp table journey_resolved as select * from now.journey_resolved with no data;alter table customer_notification_outbox alter column id set default gen_random_uuid(),alter column created_at set default timestamptz '2026-12-28 14:00+02',add unique(resource_type,resource_id,event_key);

create function pg_temp.reset_cart_reminders() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.offers_enabled or new.marketing_opted_out_at is not null then new.cart_reminders_since:=null; end if;
 return new;
end $$;
create trigger reset_cart_reminders before update on pg_temp.customer_notification_preferences
 for each row execute function pg_temp.reset_cart_reminders();

create function pg_temp.set_my_cart_reminders(p_enabled boolean) returns setof pg_temp.customer_notification_preferences
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then
   raise exception 'login_required';
 end if;
 return query update pg_temp.customer_notification_preferences p set
   cart_reminders_since=case when p_enabled then coalesce(p.cart_reminders_since,(timestamptz '2026-12-28 14:00+02')) end,
   updated_at=(timestamptz '2026-12-28 14:00+02')
 where p.user_id=auth.uid() and (not p_enabled or (p.offers_enabled and p.marketing_opted_out_at is null))
 returning p.*;
end $$;
revoke all on function pg_temp.set_my_cart_reminders(boolean) from public,anon;
grant execute on function pg_temp.set_my_cart_reminders(boolean) to authenticated;

-- Use resolved identity and the most recent basket, including zero-value clears.
-- Only backfill untouched settings that predate the first reminder switch.
alter table pg_temp.customer_notification_preferences alter column cart_reminders_since set default timestamptz '2026-12-28 12:00+02';
drop trigger reset_cart_reminders on pg_temp.customer_notification_preferences;
create trigger reset_cart_reminders before insert or update on pg_temp.customer_notification_preferences
 for each row execute function pg_temp.reset_cart_reminders();
update pg_temp.customer_notification_preferences set cart_reminders_since=now()
 where offers_enabled and marketing_opted_out_at is null and cart_reminders_since is null
 and updated_at < timestamptz '2026-12-28 00:04:00+00';

-- No row means default offers settings. A row with a null timestamp means disabled.
CREATE OR REPLACE FUNCTION pg_temp.recoverable_carts(at_time timestamp with time zone, only_user uuid DEFAULT NULL::uuid, ignore_outbox uuid DEFAULT NULL::uuid)
 RETURNS TABLE(uid uuid, cart_event uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with clock as (select (at_time at time zone 'Africa/Cairo')::time local_time,
   date_trunc('day',at_time at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' midnight),
 activity as (
   select visitor,max(ts) last_seen,max(ts) filter(where kind='sent') submitted
   from pg_temp.journey_resolved where ts between at_time-interval '3 hours' and at_time
   and (only_user is null or visitor=only_user) group by visitor
   having max(ts) between at_time-interval '60 minutes' and at_time-interval '30 minutes'
 )
 select a.visitor,b.id from activity a cross join clock
 left join pg_temp.customer_notification_preferences p on p.user_id=a.visitor
 cross join lateral (
   select e.id,e.ts,e.cart_value,e.guest from pg_temp.journey_resolved e
   where e.visitor=a.visitor and e.ts between at_time-interval '3 hours' and at_time
     and e.cart_value is not null order by e.ts desc,e.id desc limit 1
 ) b
 where local_time>=time '12:00' and local_time<time '22:30'
 and (p.user_id is null or (p.cart_reminders_since<=b.ts and p.offers_enabled and p.marketing_opted_out_at is null))
 and (p.user_id is null or not p.quiet_hours_enabled or case when p.quiet_hours_start<p.quiet_hours_end
   then local_time<p.quiet_hours_start or local_time>=p.quiet_hours_end
   else local_time>=p.quiet_hours_end and local_time<p.quiet_hours_start end)
 and not b.guest and b.cart_value>0 and (a.submitted is null or a.submitted<b.ts)
 and exists(select from pg_temp.customer_push_subscriptions s where s.user_id=a.visitor and s.is_active)
 and not exists(select from pg_temp.orders o where o.user_id=a.visitor and o.created_at>=least(midnight,b.ts))
 and not exists(select from pg_temp.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and ((x.template_key='cart_recovery_v1' and x.created_at>at_time-interval '24 hours')
    or greatest(x.sent_at,x.created_at)>at_time-interval '3 hours'))
 and (select count(*) from pg_temp.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and greatest(x.sent_at,x.created_at)>=midnight)
   < case when exists(select from pg_temp.orders o where o.user_id=a.visitor and o.status='delivered') then 3 else 2 end
$function$
;
revoke all on function pg_temp.recoverable_carts(timestamptz,uuid,uuid) from public,anon,authenticated;

-- Recheck on every claim, including retries after temporary delivery errors.
create function pg_temp.guard_cart_claim() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.created_at<(timestamptz '2026-12-28 14:00+02')-interval '5 minutes' or not exists (
   select from pg_temp.recoverable_carts((timestamptz '2026-12-28 14:00+02'),new.user_id,new.id) c where c.cart_event=new.resource_id
 ) then return null; end if;
 return new;
end $$;
create trigger guard_cart_claim before update of status on pg_temp.customer_notification_outbox
 for each row when (new.template_key='cart_recovery_v1' and new.status='processing')
 execute function pg_temp.guard_cart_claim();

create function pg_temp.queue_cart_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare n integer; campaign text:='cart_recovery_'||to_char((timestamptz '2026-12-28 14:00+02') at time zone 'Africa/Cairo','YYYYMMDD');
begin
 if not pg_try_advisory_xact_lock(hashtext('pg_temp.queue_cart_reminders')) then return 0; end if;
 update pg_temp.customer_notification_outbox x set status='failed',attempt_count=6,
   delivery_disposition='superseded',updated_at=(timestamptz '2026-12-28 14:00+02'),locked_at=null
 where x.template_key='cart_recovery_v1' and x.attempt_count<6 and
 (x.status in ('failed','pending') or (x.status='processing' and x.locked_at<(timestamptz '2026-12-28 14:00+02')-interval '5 minutes'))
 and (x.created_at<(timestamptz '2026-12-28 14:00+02')-interval '5 minutes' or not exists(
   select from pg_temp.recoverable_carts((timestamptz '2026-12-28 14:00+02'),x.user_id,x.id) c where c.cart_event=x.resource_id));
 if ((timestamptz '2026-12-28 14:00+02') at time zone 'Africa/Cairo')::time not between time '12:00' and time '22:30' then return 0; end if;
 insert into pg_temp.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,
   status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
 select uid,'campaign',cart_event,'cart_recovery_v1','نكمل الطلب؟ 🛒','لسه في حاجات في سلتك، دوس هنا وراجعها على راحتك',
   jsonb_build_object('type','navigation','url','/cart','source','cart_recovery','campaignId',campaign),
   'pending',0,(timestamptz '2026-12-28 14:00+02'),'offers','offers',campaign,'cart_recovery_v1'
 from pg_temp.recoverable_carts((timestamptz '2026-12-28 14:00+02')) on conflict(resource_type,resource_id,event_key) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function pg_temp.queue_cart_reminders() from public,anon,authenticated;
-- Run only in an isolated transaction with temporary relations.
do $test$
declare u uuid:=gen_random_uuid(); ev uuid:=gen_random_uuid(); t timestamptz:=timestamptz '2026-12-28 14:00+02'; n int;
begin
 insert into pg_temp.customer_notification_preferences(user_id,offers_enabled,quiet_hours_enabled) values(u,true,false);
 insert into pg_temp.customer_push_subscriptions(user_id,is_active) values(u,true);
 insert into pg_temp.journey_resolved(visitor,id,ts,kind,guest,cart_value) values(u,ev,t-interval '31 minutes','cart',false,150);
 if not exists(select from pg_temp.recoverable_carts(t)) then raise exception 'default on';end if;
 delete from pg_temp.customer_notification_preferences;
 if not exists(select from pg_temp.recoverable_carts(t)) then raise exception 'missing preferences';end if;
 insert into pg_temp.customer_notification_preferences(user_id,offers_enabled,quiet_hours_enabled) values(u,false,false);
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'offers off';end if;
 update pg_temp.customer_notification_preferences set offers_enabled=true,cart_reminders_since=null;
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'explicit disable';end if;
 update pg_temp.customer_notification_preferences set cart_reminders_since=t-interval '1 hour';
 if (select count(*) from pg_temp.recoverable_carts(t))<>1 then raise exception 'eligible'; end if;
 if exists(select from pg_temp.recoverable_carts(t-interval '2 minutes')) then raise exception 'early';end if;
 update pg_temp.journey_resolved set guest=true;
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'guest';end if;
 update pg_temp.journey_resolved set guest=false,cart_value=0;
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'empty';end if;
 update pg_temp.journey_resolved set cart_value=150;
 insert into pg_temp.orders(user_id,created_at) values(u,t-interval '3 minutes');
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'ordered';end if;
 delete from pg_temp.orders;
 update pg_temp.customer_notification_preferences set quiet_hours_enabled=true,quiet_hours_start='13:00',quiet_hours_end='15:00';
 if exists(select from pg_temp.recoverable_carts(t)) then raise exception 'quiet';end if;
 update pg_temp.customer_notification_preferences set quiet_hours_enabled=false;
 if pg_temp.queue_cart_reminders()<>1 then raise exception 'enqueue';end if;
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'duplicate';end if;
 update pg_temp.customer_notification_outbox set status='processing';
 get diagnostics n=row_count;
 if n<>1 then raise exception 'claim';end if;
 update pg_temp.customer_notification_outbox set status='pending';
 insert into pg_temp.journey_resolved(visitor,ts,kind,guest) values(u,t-interval '2 minutes','open',false);
 update pg_temp.customer_notification_outbox set status='processing';
 get diagnostics n=row_count;
 if n<>0 then raise exception 'return before claim';end if;
 perform pg_temp.queue_cart_reminders();
 if not exists(select from pg_temp.customer_notification_outbox where delivery_disposition='superseded') then raise exception 'stale queue';end if;
end $test$;
rollback;