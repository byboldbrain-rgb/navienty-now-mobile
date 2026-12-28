create table now.wb_20261228 (
 uid uuid primary key references auth.users(id) on delete cascade,
 key_id uuid unique not null default gen_random_uuid(), arm text not null check(arm in ('send','control')),
 segment text not null, shop uuid not null, due timestamptz not null, title text not null,body text not null,
 enrolled timestamptz not null default now(), outcome text, checked timestamptz,
 check(due>=timestamptz '2026-12-28 12:00+02' and due<=timestamptz '2027-01-03 22:00+02'));
alter table now.wb_20261228 enable row level security;
revoke all on now.wb_20261228 from public,anon,authenticated;
-- Do not replay a dated audience in other environments or on a later deploy.
do $launch$ begin
if (now() at time zone 'Africa/Cairo')::date=date '2026-12-28' and now()<timestamptz '2026-12-28 11:50+02' and exists(select from now.orders limit 1) then
with pool as materialized (
 select w.*,gen_random_uuid() lottery from now.winback_candidates_v1(now()) w
 where not exists(select from now.orders o where o.user_id=w.customer and o.created_at>=timestamptz '2026-12-28 00:00+02')
), randomized as (
 select *,case when (row_number() over(order by segment,lottery))%5=3 then 'control' else 'send' end arm from pool
), plan as (
 select *, (row_number() over(partition by arm order by send_at,lottery)-1)%7 day_offset from randomized
)
insert into now.wb_20261228(uid,arm,segment,shop,due,title,body)
select customer,arm,segment,store_id,send_at+day_offset*interval '1 day',title,body from plan;

 if (select count(*) from now.wb_20261228 where arm='send')<>216 or (select count(*) from now.wb_20261228 where arm='control')<>54 then raise exception 'cohort changed';end if;
end if;end $launch$;

create function now.wb_check_20261228(k uuid,at_time timestamptz) returns text language plpgsql stable security definer set search_path='' as $$
declare r now.wb_20261228; midnight timestamptz:=date_trunc('day',at_time at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
begin
 select * into r from now.wb_20261228 where key_id=k;
 if not found or r.arm<>'send' then return 'control';end if;
 if at_time<r.due or at_time>=r.due+interval '10 minutes' then return 'expired';end if;
 if exists(select from now.orders o where o.user_id=r.uid and (o.created_at>=midnight or (o.created_at>=r.enrolled and o.status not in ('cancelled','awaiting_whatsapp_send')))) then return 'already_ordered';end if;
 if not exists(select from now.get_customer_notification_delivery_policy(r.uid,'offers') where enabled and defer_until is null)
 or exists(select from now.customer_notification_preferences where user_id=r.uid and marketing_opted_out_at is not null) then return 'preferences';end if;
 if not exists(select from now.customer_push_subscriptions where user_id=r.uid and is_active and platform in ('ios','android')) then return 'no_device';end if;
 if not exists(select from now.stores s join now.store_service_areas sa on s.id=sa.store_id join now.service_areas a on sa.service_area_id=a.id
 where s.id=r.shop and s.is_active and not s.is_manually_closed and sa.is_available and a.is_active and a.code='el-hadaba'
 and (s.free_delivery_enabled or coalesce(sa.delivery_fee,a.default_delivery_fee) between 0 and 25)
 and (now.get_store_open_status(s.id,at_time)->>'is_open_now')::boolean
 and (now.get_store_open_status(s.id,at_time+make_interval(mins=>greatest(85,coalesce(sa.estimated_delivery_minutes,a.default_estimated_delivery_minutes,85))))->>'is_open_now')::boolean)
 then return 'availability';end if;
 if exists(select from now.customer_notification_outbox x where x.user_id=r.uid and x.resource_type='campaign' and x.resource_id<>k
 and (greatest(x.created_at,x.sent_at)>at_time-interval '3 hours' or (x.template_key='winback_v1' and x.created_at>=r.enrolled)))
 or (select count(*) from now.customer_notification_outbox x where x.user_id=r.uid and x.resource_type='campaign' and x.resource_id<>k
 and greatest(x.created_at,x.sent_at)>=midnight)>=3 then return 'contact_limit';end if;
 return 'ok';
end $$;
revoke all on function now.wb_check_20261228(uuid,timestamptz) from public,anon,authenticated;

create function now.wb_guard_20261228() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from now.wb_20261228 where uid=new.user_id and key_id=new.resource_id and arm='send')
 or now.wb_check_20261228(new.resource_id,now())<>'ok' then return null;end if;
 return new;
end $$;
create trigger wb_guard_20261228 before update of status on now.customer_notification_outbox for each row
 when (new.campaign_id='wb_hadaba_20261228' and new.status='processing') execute function now.wb_guard_20261228();

create function now.wb_run_20261228() returns void language plpgsql security definer set search_path='' as $$
declare r now.wb_20261228; reason text;
begin
 if not pg_try_advisory_xact_lock(hashtext('wb_hadaba_20261228')) then return;end if;
 for r in select * from now.wb_20261228 where arm='send' and outcome is null and due<=now() order by due for update skip locked loop
  reason:=now.wb_check_20261228(r.key_id,now());
  if reason='ok' then
   insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
   values(r.uid,'campaign',r.key_id,'wb_hadaba_20261228',r.title,r.body,jsonb_build_object('type','navigation','url','/store/'||r.shop::text,'source','winback','campaignId','wb_hadaba_20261228'),'pending',0,now(),'offers','offers','wb_hadaba_20261228','winback_v1')
   on conflict(resource_type,resource_id,event_key) do nothing;
   reason:='queued';
  end if;
  update now.wb_20261228 set outcome=reason,checked=now() where uid=r.uid;
 end loop;
 with stopped as (update now.customer_notification_outbox x set status='failed',delivery_disposition='superseded',attempt_count=6,locked_at=null,updated_at=now()
 where campaign_id='wb_hadaba_20261228' and attempt_count<6 and (status in ('pending','failed') or (status='processing' and locked_at<now()-interval '5 minutes'))
 and now.wb_check_20261228(x.resource_id,now())<>'ok' returning resource_id)
 update now.wb_20261228 w set outcome='stopped_'||now.wb_check_20261228(w.key_id,now()) from stopped where w.key_id=stopped.resource_id;
 if now()>=timestamptz '2027-01-03 22:30+02' then perform cron.unschedule('wb_hadaba_20261228');end if;
end $$;
revoke all on function now.wb_run_20261228() from public,anon,authenticated;
create function now.wb_report_20261228() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') or auth.uid() is not null then
   perform now.assert_admin_permission('manage_finance');
 end if;
 with cohort as (
 select w.uid,w.arm,w.due,(w.due at time zone 'Africa/Cairo')::date d,w.outcome,
   x.sent_at is not null and x.delivery_disposition='ticketed' as sent,x.first_opened_at is not null as opened
 from now.wb_20261228 w left join now.customer_notification_outbox x on x.resource_id=w.key_id and x.event_key='wb_hadaba_20261228' and x.resource_type='campaign'
 ), buys as (
 select c.uid,coalesce(o.order_group_id,o.id) oid,bool_and(o.status='delivered') delivered,sum(o.total_amount) amount
 from cohort c join now.orders o on c.uid=o.user_id and o.created_at>=c.due and o.created_at<c.due+interval '24 hours' and o.created_at<=now()
 where o.status not in ('cancelled','awaiting_whatsapp_send') group by 1,2
 ), per_person as (
 select c.*,b.orders,b.sales from cohort c cross join lateral
 (select count(*) orders,coalesce(sum(amount) filter(where delivered),0) sales from buys where uid=c.uid) b
 ), daily as (
 select d,arm,count(*) assigned,count(*) filter(where due<=now()) started,count(*) filter(where sent) sent,
 count(*) filter(where opened) opened,count(*) filter(where orders>0) buyers,sum(orders) orders,sum(sales) sales,
 round(100.0*count(*) filter(where orders>0)/nullif(count(*) filter(where due<=now()),0),1) conversion
 from per_person group by 1,2
 ), finished as (
 select arm,count(*) n,avg((orders>0)::int) rate,avg(sales) revenue from per_person where due+interval '24 hours'<=now() group by arm
 )
 select jsonb_build_object('days',(select jsonb_agg(daily order by d desc,arm desc) from daily),
 'lift',(select jsonb_build_object('points',round(100*(s.rate-c.rate),2),'sales',round(s.n*(s.revenue-c.revenue),2),'send',s.n,'control',c.n)
 from finished s cross join finished c where s.arm='send' and c.arm='control'),
 'skips',(select jsonb_object_agg(outcome,n) from (select outcome,count(*) n from cohort where outcome<>'queued' group by outcome) z))
 into result;
 return result;
end $$;
revoke all on function now.wb_report_20261228() from public,anon;
grant execute on function now.wb_report_20261228() to authenticated;
do $schedule$ begin
if exists(select from now.wb_20261228) then
 perform cron.schedule('wb_hadaba_20261228','* * * * *','select now.wb_run_20261228()');
end if;end $schedule$;