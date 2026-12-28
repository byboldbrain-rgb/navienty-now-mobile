alter table now.customer_notification_preferences add column cart_reminders_since timestamptz;

create function now.reset_cart_reminders() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.offers_enabled or new.marketing_opted_out_at is not null then new.cart_reminders_since:=null; end if;
 return new;
end $$;
create trigger reset_cart_reminders before update on now.customer_notification_preferences
 for each row execute function now.reset_cart_reminders();

create function now.set_my_cart_reminders(p_enabled boolean) returns setof now.customer_notification_preferences
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then
   raise exception 'login_required';
 end if;
 return query update now.customer_notification_preferences p set
   cart_reminders_since=case when p_enabled then coalesce(p.cart_reminders_since,now()) end,
   updated_at=now()
 where p.user_id=auth.uid() and (not p_enabled or (p.offers_enabled and p.marketing_opted_out_at is null))
 returning p.*;
end $$;
revoke all on function now.set_my_cart_reminders(boolean) from public,anon;
grant execute on function now.set_my_cart_reminders(boolean) to authenticated;

-- Use resolved identity and the most recent basket, including zero-value clears.
create function now.recoverable_carts(at_time timestamptz, only_user uuid default null, ignore_outbox uuid default null)
returns table(uid uuid, cart_event uuid) language sql stable security definer set search_path='' as $$
 with clock as (select (at_time at time zone 'Africa/Cairo')::time local_time,
   date_trunc('day',at_time at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' midnight),
 activity as (
   select visitor,max(ts) last_seen,max(ts) filter(where kind='sent') submitted
   from now.journey_resolved where ts between at_time-interval '3 hours' and at_time
   and (only_user is null or visitor=only_user) group by visitor
   having max(ts) between at_time-interval '60 minutes' and at_time-interval '30 minutes'
 )
 select a.visitor,b.id from activity a cross join clock
 join now.customer_notification_preferences p on p.user_id=a.visitor
 cross join lateral (
   select e.id,e.ts,e.cart_value,e.guest from now.journey_resolved e
   where e.visitor=a.visitor and e.ts between at_time-interval '3 hours' and at_time
     and e.cart_value is not null order by e.ts desc,e.id desc limit 1
 ) b
 where local_time>=time '12:00' and local_time<time '22:30'
 and p.cart_reminders_since<=b.ts and p.offers_enabled and p.marketing_opted_out_at is null
 and (not p.quiet_hours_enabled or case when p.quiet_hours_start<p.quiet_hours_end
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
$$;
revoke all on function now.recoverable_carts(timestamptz,uuid,uuid) from public,anon,authenticated;

-- Recheck on every claim, including retries after temporary delivery errors.
create function now.guard_cart_claim() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.created_at<now()-interval '5 minutes' or not exists (
   select from now.recoverable_carts(now(),new.user_id,new.id) c where c.cart_event=new.resource_id
 ) then return null; end if;
 return new;
end $$;
create trigger guard_cart_claim before update of status on now.customer_notification_outbox
 for each row when (new.template_key='cart_recovery_v1' and new.status='processing')
 execute function now.guard_cart_claim();

create function now.queue_cart_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare n integer; campaign text:='cart_recovery_'||to_char(now() at time zone 'Africa/Cairo','YYYYMMDD');
begin
 if not pg_try_advisory_xact_lock(hashtext('now.queue_cart_reminders')) then return 0; end if;
 update now.customer_notification_outbox x set status='failed',attempt_count=6,
   delivery_disposition='superseded',updated_at=now(),locked_at=null
 where x.template_key='cart_recovery_v1' and x.attempt_count<6 and
 (x.status in ('failed','pending') or (x.status='processing' and x.locked_at<now()-interval '5 minutes'))
 and (x.created_at<now()-interval '5 minutes' or not exists(
   select from now.recoverable_carts(now(),x.user_id,x.id) c where c.cart_event=x.resource_id));
 if (now() at time zone 'Africa/Cairo')::time not between time '12:00' and time '22:30' then return 0; end if;
 insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,
   status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
 select uid,'campaign',cart_event,'cart_recovery_v1','نكمل الطلب؟ 🛒','لسه في حاجات في سلتك، دوس هنا وراجعها على راحتك',
   jsonb_build_object('type','navigation','url','/cart','source','cart_recovery','campaignId',campaign),
   'pending',0,now(),'offers','offers',campaign,'cart_recovery_v1'
 from now.recoverable_carts(now()) on conflict(resource_type,resource_id,event_key) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function now.queue_cart_reminders() from public,anon,authenticated;
select cron.schedule('navienty_now_cart_recovery_v1','* * * * *','select now.queue_cart_reminders()');