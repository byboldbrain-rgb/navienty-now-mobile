CREATE OR REPLACE FUNCTION now.journey_dashboard_v1(p_days integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t timestamptz; result jsonb;
begin
 if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') or auth.uid() is not null then
   perform now.assert_admin_permission('manage_finance');
 end if;
 if p_days is null or p_days not in (1,7,30) then raise exception 'invalid_period'; end if;
 t:=((now() at time zone 'Africa/Cairo')::date-(p_days-1))::timestamp at time zone 'Africa/Cairo';
 with e as materialized (select * from now.journey_resolved where ts>=t),
 -- Frequency and recency share one lifetime order history. Do not restrict it to the dashboard window.
 segment_orders as (
   select user_id,coalesce(order_group_id,id) oid,min(created_at) placed
   from now.orders
   where user_id is not null and status not in ('cancelled','awaiting_whatsapp_send')
   group by 1,2
 ),
 segment_buyers as (
   select user_id,
     case when count(*)>=5 then 'vip' when count(*)>=2 then 'repeat' else 'first' end tier,
     case when max(placed)<=now()-interval '720 hours' then 'lost'
          when max(placed)<=now()-interval '336 hours' then 'inactive'
          when max(placed)<=now()-interval '168 hours' then 'risk'
          else 'active' end recency
   from segment_orders group by user_id
 ),
 segment_counts as (
   select tier,recency,count(*) n from segment_buyers group by tier,recency
 ),
 first_visits as (select visitor,(min(ts) at time zone 'Africa/Cairo')::date first_day from now.journey_resolved where ts>=now()-interval '90 days' group by visitor),
 retention as (select n,count(*) cohort,count(*) filter(where exists (
   select from now.journey_resolved r where r.visitor=f.visitor
    and r.ts>=((first_day+n)::timestamp at time zone 'Africa/Cairo')
    and r.ts<((first_day+n+1)::timestamp at time zone 'Africa/Cairo')
 )) returned from first_visits f cross join unnest(array[1,7,30]) n
 where first_day+n >= (t at time zone 'Africa/Cairo')::date - 1
 and first_day+n < (now() at time zone 'Africa/Cairo')::date group by n),
 live as (select distinct on(visitor) visitor,screen,kind from now.journey_resolved
   where ts>now()-interval '75 seconds' order by visitor,ts desc),
 active as (select * from live where kind<>'away'),
 purchases as materialized (
   select user_id,coalesce(order_group_id,id) oid,min(created_at) bought,
     bool_and(status::text='delivered') delivered,
     sum(total_amount) filter(where status::text='delivered') revenue
   from now.orders where created_at>=t and status::text not in ('cancelled','awaiting_whatsapp_send')
   group by 1,2),
 visits as (select visitor,sid,min(ts) started,max(ts) last_seen,
    bool_or(kind='failure') failed,
    (array_agg(insight_label order by ts desc) filter(where kind='feedback'))[1] reason,
    (array_agg(insight_value order by ts desc) filter(where kind='quote' and insight_value is not null))[1] fee,
    max(ts) filter(where kind='quote' and insight_value is not null) quoted,
    bool_or(kind='add') added,min(ts) filter(where kind='cart') cart_at,bool_or(kind='cart') cart,bool_or(kind='checkout') checkout,
    bool_or(kind='attempt') attempted,bool_or(kind='sent') sent,
    (array_agg(cart_value order by ts desc) filter(where cart_value is not null))[1] amount,
    min(ts) filter(where kind in ('add','cart','checkout')) cart_time
    from e group by visitor,sid),
 sessions as (select *,lead(started) over(partition by visitor order by started) next_start from visits),
 journey as (select *, exists(select from purchases p where p.user_id=s.visitor and p.bought>=s.cart_at and p.bought<=s.last_seen+interval '30 minutes' and (next_start is null or p.bought<next_start)) after_cart, exists(select from purchases p where p.user_id=s.visitor
    and p.bought>=s.started and p.bought<=s.last_seen+interval '30 minutes' and (next_start is null or p.bought<next_start)) as purchased
    from sessions s),
 abandoned as (select * from journey j where amount>0 and cart_time is not null and not purchased and not sent
    and last_seen<now()-interval '30 minutes' and not exists(select from e n where n.visitor=j.visitor and n.ts>j.last_seen and n.cart_value is not null)
    and not exists(select from purchases p where p.user_id=j.visitor and p.bought>=cart_time)),
 people as (select visitor,bool_or(guest) guest,bool_or(added) added,bool_or(cart) cart,bool_or(checkout) checkout,bool_or(after_cart) after_cart,bool_or(purchased) bought
    from journey join (select distinct visitor,sid,guest from e) a using(visitor,sid) group by visitor),
 stores as (select s.name_ar name,count(distinct visitor) filter(where kind='store') views,
 count(distinct visitor) filter(where kind='add') adds from e join now.stores s on s.id=e.store_id where kind in ('store','add') group by s.id order by views desc,adds desc limit 10),
 products as (select p.name_ar name,count(distinct visitor) filter(where kind='product') views,
 count(distinct visitor) filter(where kind='add') adds from e join now.products p on p.id=e.product_id where kind in ('product','add') group by p.id order by views desc,adds desc limit 10), 
 reasons as (
   select coalesce(j.reason,case when j.failed then 'failed' when j.checkout then 'checkout' else 'unknown' end) code,count(*) n
   from abandoned j group by 1 order by 2 desc),
 fees as (
   select case when fee=0 then 'free' when fee<=25 then 'low' when fee<=50 then 'medium' else 'high' end band,
     count(*) n,count(*) filter(where exists(select from purchases p where p.user_id=j.visitor
       and p.bought>=j.quoted and p.bought<=j.last_seen+interval '30 minutes'
       and (j.next_start is null or p.bought<j.next_start))) buyers
   from journey j where fee is not null and cart_time is not null and
     (last_seen<now()-interval '30 minutes' or next_start is not null)
   group by 1 order by min(fee)),
 opens as materialized (
   select outbox_id,user_id,campaign_id,occurred_at
   from now.customer_notification_events
   where occurred_at>=t and event_type='opened' and campaign_id is not null and outbox_id is not null
   ),
 attributed as (
   select p.*,o.outbox_id from purchases p cross join lateral (
     select outbox_id from opens where user_id=p.user_id and occurred_at<=p.bought
       and occurred_at>=p.bought-interval '24 hours' order by occurred_at desc,outbox_id limit 1
   ) o),
 campaigns as (
   select coalesce((select max(c.title) from now.scheduled_customer_campaigns c where c.campaign_key=o.campaign_id),o.campaign_id) name,count(distinct o.outbox_id) opened,count(a.oid) orders,
     coalesce(sum(a.revenue) filter(where a.delivered),0) revenue
   from (select distinct outbox_id,campaign_id from opens) o left join attributed a using(outbox_id)
   group by o.campaign_id order by 3 desc,2 desc,1),
 viewed as (select visitor,product_id,min(ts) seen from e where kind='product' and product_id is not null group by 1,2),
 sold as (select o.user_id,i.product_id,max(o.created_at) bought from now.orders o join now.order_items i on i.order_id=o.id
   where o.created_at>=t and o.status not in ('cancelled','awaiting_whatsapp_send') group by 1,2),
 gaps as (
   select p.name_ar name,count(*) views,count(s.bought) buyers
   from viewed v join now.products p on p.id=v.product_id
   left join sold s on s.user_id=v.visitor and s.product_id=v.product_id and s.bought>=v.seen
   group by p.id,p.name_ar having count(*)>count(s.bought) order by count(*)-count(s.bought) desc,count(*) desc limit 10),
 terms as (
   select lower(trim(properties->>'query')) word,search_session_id::text token,
     event_name='search_zero_results' missed from now.analytics_events
   where created_at>=t and event_name in ('search_performed','search_zero_results')
   union all select insight_label,'r:'||sid::text,insight_value=0 from e where kind='lookup'),
 keywords as (select word,count(distinct token) n,count(distinct token) filter(where missed) misses
   from terms where word ~ '^[a-zء-غف-ي ]{2,36}$' group by word having count(distinct token)>=3
   order by 3 desc,2 desc limit 15)
 select jsonb_build_object(
 'reasons',(select jsonb_agg(reasons) from reasons),
 'fees',(select jsonb_agg(fees) from fees),
 'campaigns',(select jsonb_agg(campaigns) from campaigns),
 'gaps',(select jsonb_agg(gaps) from gaps),
 'keywords',(select jsonb_agg(keywords) from keywords),
 'segments',jsonb_build_object(
   'groups',coalesce((select jsonb_agg(segment_counts order by tier,recency) from segment_counts),'[]'::jsonb),
   'noOrders',(select count(*) from people v where not exists(select from segment_buyers b where b.user_id=v.visitor)),
   'hesitant',(select count(distinct a.visitor) from abandoned a where exists(
      select from e where e.visitor=a.visitor and e.kind='add' and e.ts<=a.last_seen
      and not exists(select from purchases p where p.user_id=a.visitor and p.bought>=e.ts)
   ))
 ),
 'startup',(select round(percentile_cont(0.5) within group(order by startup_ms)) from e),
 'retention',(select jsonb_object_agg(n,round(100.0*returned/cohort,1)) from retention),
 'since',t,'live',(select count(*) from active),
 'screens',(select jsonb_object_agg(screen,n) from (select screen,count(*) n from active group by screen) x),
 'visitors',count(*),'guests',count(*) filter(where guest),
 'returning',count(*) filter(where exists(select from now.journey_resolved l where l.visitor=people.visitor and l.ts<t)),
 'sessions',(select count(*) from journey),
 'avgSeconds',(select coalesce(round(avg(extract(epoch from (last_seen-started)))),0) from journey),
 'added',count(*) filter(where added),'cart',count(*) filter(where cart),
 'checkout',count(*) filter(where checkout),'buyers',count(*) filter(where bought),
 'cartBuyers',count(*) filter(where after_cart),
 'abandoned',(select count(*) from abandoned),'lost',(select coalesce(sum(amount),0) from abandoned),
 'failures',(select count(*) from e where kind='failure'),
 'orders',(select count(*) from purchases),'delivered',(select count(*) from purchases where delivered),
 'revenue',(select coalesce(sum(revenue),0) from purchases),
 'stores',(select jsonb_agg(stores) from stores),'products',(select jsonb_agg(products) from products),
 'errors',(select count(*) from now.mobile_client_error_events where created_at>=t),
 'searches',(select count(*) from e where kind='lookup')+(select count(*) from now.analytics_events where created_at>=t and event_name='search_performed'),
 'emptySearches',(select count(*) from e where kind='lookup' and insight_value=0)+(select count(*) from now.analytics_events where created_at>=t and event_name='search_zero_results'),
 'notifications',(select jsonb_object_agg(event_type,n) from (select event_type,count(*) n from now.customer_notification_events where occurred_at>=t and campaign_id is not null group by event_type) x)
 ) into result from people;
 return result;
end $function$
;