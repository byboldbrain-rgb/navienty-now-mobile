alter table now.journey_log add column insight_value numeric, add column insight_label text;
create or replace view now.journey_resolved with (security_invoker=true) as
 SELECT e.id,
    COALESCE(h.account_id, e.visitor) AS visitor,
    COALESCE(h.account_sid, e.sid) AS sid,
    e.kind,
    e.screen,
    e.store_id,
    e.product_id,
    e.cart_value,
    e.startup_ms,
    e.guest AND h.account_id IS NULL AS guest,
    e.platform,
    e.ts,e.insight_value,e.insight_label
   FROM now.journey_log e
     LEFT JOIN now.journey_handoffs h ON e.guest AND h.guest_id = e.visitor AND h.guest_sid = e.sid AND e.ts <= h.linked_at;
CREATE OR REPLACE FUNCTION now.record_journey_v1(p_events jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := auth.uid();
begin
 if u is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events)>32
    or pg_column_size(p_events)>24000 then raise exception 'invalid_batch'; end if;
 if (select count(*) from now.journey_log where visitor=u and ts>now()-interval '1 minute')>180 then raise exception 'rate_limit'; end if;
 insert into now.journey_log(id,visitor,sid,kind,screen,store_id,product_id,cart_value,startup_ms,guest,platform,insight_value,insight_label)
 select e.id,u,e.sid,e.kind,e.screen,e.store_id,e.product_id,
   case when e.kind in ('add','cart','basket','checkout') then least(9999999,greatest(e.amount,0)) end,
   case when e.kind='open' and e.startup_ms between 0 and 120000 then e.startup_ms end,
   coalesce((auth.jwt()->>'is_anonymous')::boolean,false),e.platform,
   case when e.kind in ('quote','lookup') and e.amount between 0 and 100000 then round(e.amount,2) end,
   case when e.kind='feedback' and e.detail in ('delivery','total','time','payment','later','other') then e.detail
        when e.kind='lookup' and e.detail ~ '^[a-zء-غف-ي ]{2,36}$' then trim(e.detail) end
 from jsonb_to_recordset(p_events) as e(id uuid,sid uuid,kind text,screen text,store_id uuid,product_id uuid,amount numeric,startup_ms int,platform text,detail text)
 where e.kind in ('open','screen','pulse','away','store','product','add','basket','cart','checkout','attempt','failure','sent','quote','feedback','lookup')
 and e.screen in ('home','restaurants','mart','books','care','other','store','product','cart','checkout','tracking','search','request')
 and e.platform in ('ios','android','web','other')
 on conflict(id) do nothing;
 -- A fresh signed-in open must carry both random values from the guest open.
 if (auth.jwt()->>'is_anonymous')::boolean is false then
   insert into now.journey_handoffs(guest_id,guest_sid,account_id,account_sid,opened)
   select g.visitor,g.sid,u,a.sid,g.id
   from jsonb_array_elements(p_events) x
   join now.journey_log a on a.id=(x->>'id')::uuid and a.visitor=u
     and a.kind='open' and not a.guest and a.ts>=now()-interval '1 minute'
   join now.journey_log g on g.id=(x->>'guest_open')::uuid and g.kind='open'
     and g.guest and g.sid::text=x->>'guest_sid' and g.platform=a.platform
   where x->>'kind'='open' and exists (
     select from now.journey_log l where l.visitor=g.visitor and l.sid=g.sid and l.guest
       and l.ts between now()-interval '30 minutes' and a.ts)
   on conflict do nothing;
 end if;
end $function$
;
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