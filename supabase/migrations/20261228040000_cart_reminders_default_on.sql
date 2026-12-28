-- Only backfill untouched settings that predate the first reminder switch.
alter table now.customer_notification_preferences alter column cart_reminders_since set default now();
drop trigger reset_cart_reminders on now.customer_notification_preferences;
create trigger reset_cart_reminders before insert or update on now.customer_notification_preferences
 for each row execute function now.reset_cart_reminders();
update now.customer_notification_preferences set cart_reminders_since=now()
 where offers_enabled and marketing_opted_out_at is null and cart_reminders_since is null
 and updated_at < timestamptz '2026-12-28 00:04:00+00';

-- No row means default offers settings. A row with a null timestamp means disabled.
CREATE OR REPLACE FUNCTION now.recoverable_carts(at_time timestamp with time zone, only_user uuid DEFAULT NULL::uuid, ignore_outbox uuid DEFAULT NULL::uuid)
 RETURNS TABLE(uid uuid, cart_event uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with clock as (select (at_time at time zone 'Africa/Cairo')::time local_time,
   date_trunc('day',at_time at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' midnight),
 activity as (
   select visitor,max(ts) last_seen,max(ts) filter(where kind='sent') submitted
   from now.journey_resolved where ts between at_time-interval '3 hours' and at_time
   and (only_user is null or visitor=only_user) group by visitor
   having max(ts) between at_time-interval '60 minutes' and at_time-interval '30 minutes'
 )
 select a.visitor,b.id from activity a cross join clock
 left join now.customer_notification_preferences p on p.user_id=a.visitor
 cross join lateral (
   select e.id,e.ts,e.cart_value,e.guest from now.journey_resolved e
   where e.visitor=a.visitor and e.ts between at_time-interval '3 hours' and at_time
     and e.cart_value is not null order by e.ts desc,e.id desc limit 1
 ) b
 where local_time>=time '12:00' and local_time<time '22:30'
 and (p.user_id is null or (p.cart_reminders_since<=b.ts and p.offers_enabled and p.marketing_opted_out_at is null))
 and (p.user_id is null or not p.quiet_hours_enabled or case when p.quiet_hours_start<p.quiet_hours_end
   then local_time<p.quiet_hours_start or local_time>=p.quiet_hours_end
   else local_time>=p.quiet_hours_end and local_time<p.quiet_hours_start end)
 and not b.guest and b.cart_value>0 and (a.submitted is null or a.submitted<b.ts)
 and exists(select from now.customer_push_subscriptions s where s.user_id=a.visitor and s.is_active)
 and not exists(select from now.orders o where o.user_id=a.visitor and o.created_at>=least(midnight,b.ts))
 and not exists(select from now.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and ((x.template_key='cart_recovery_v1' and x.created_at>at_time-interval '24 hours')
    or greatest(x.sent_at,x.created_at)>at_time-interval '3 hours'))
 and (select count(*) from now.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and greatest(x.sent_at,x.created_at)>=midnight)
   < case when exists(select from now.orders o where o.user_id=a.visitor and o.status='delivered') then 3 else 2 end
$function$
;