create or replace function now.journey_alerts_v1() returns jsonb
language sql stable security invoker set search_path='' as $fn$
with periods as (
 select i,now()-i*interval '1 day'-interval '150 minutes' lo,
 now()-i*interval '1 day'-interval '30 minutes' hi
 from generate_series(0,7) i
), visits as (
 select p.i,p.hi,e.visitor,min(e.ts) started,
 min(e.ts) filter(where kind in ('cart','add','checkout') and cart_value>0) cart_at
 from periods p join now.journey_log e on e.ts>=p.lo and e.ts<p.hi
 where e.kind<>'away' group by p.i,p.hi,e.visitor
), stats as (
 select v.*,exists(select from now.orders o where o.user_id=v.visitor
   and o.created_at>=v.started and o.created_at<v.hi+interval '30 minutes'
   and o.status not in ('cancelled','awaiting_whatsapp_send')) bought,
 exists(select from now.orders o where o.user_id=v.visitor and o.created_at>=v.cart_at
   and o.created_at<v.hi+interval '30 minutes'
   and o.status not in ('cancelled','awaiting_whatsapp_send')) converted,
 (select e.cart_value from now.journey_log e where e.visitor=v.visitor
    and e.ts>=v.cart_at and e.ts<v.hi+interval '30 minutes' and e.cart_value is not null
    order by e.ts desc limit 1) balance,
 (select max(e.ts) from now.journey_log e where e.visitor=v.visitor
   and e.ts>=v.started and e.ts<v.hi+interval '30 minutes') last_seen
 from visits v
), k as (
 select count(*) filter(where i=0) visitors,count(*) filter(where i=0 and bought) buyers,
 count(*) filter(where i=0 and cart_at is not null) carts,
 count(*) filter(where i=0 and not converted and balance>0 and last_seen<=hi) abandoned,
 count(*) filter(where i>0) base_visitors,count(*) filter(where i>0 and bought) base_buyers,
 count(*) filter(where i>0 and cart_at is not null) base_carts,
 count(*) filter(where i>0 and not converted and balance>0 and last_seen<=hi) base_abandoned,
 count(distinct i) filter(where i>0) base_days from stats
), metrics as (
 select k.*,
 (select count(distinct coalesce(order_group_id,id)) from now.orders where created_at>=now()-interval '150 minutes'
   and status not in ('cancelled','awaiting_whatsapp_send')) orders,
 (select count(distinct visitor) from now.journey_log where kind='failure' and ts>=now()-interval '1 hour') failed_users,
 (select count(distinct coalesce(order_group_id,id)) from now.orders where payment_status='failed' and updated_at>=now()-interval '1 hour') failed_payments,
 (select count(distinct visitor) from now.journey_log where kind='checkout' and ts>=now()-interval '150 minutes' and ts<now()-interval '30 minutes') checkouts
 from k
)
select to_jsonb(m) || jsonb_build_object('alerts',array_remove(array[
 case when visitors>=100 and buyers=0 then 'no_conversion' end,
 case when checkouts>=10 and orders=0 then 'checkout_no_orders' end,
 case when failed_users>=3 then 'submission_errors' end,
 case when failed_payments>=3 then 'payment_errors' end,
 case when base_days>=3 and visitors>=50 and base_visitors>=150 and base_buyers>=10
   and 2*buyers*base_visitors<visitors*base_buyers then 'conversion_drop' end,
 case when base_days>=3 and carts>=20 and base_carts>=60
   and abandoned::numeric/nullif(carts,0)-base_abandoned::numeric/nullif(base_carts,0)>=0.20 then 'abandonment_spike' end
],null)) from metrics m
$fn$;
revoke all on function now.journey_alerts_v1() from public,anon,authenticated;
