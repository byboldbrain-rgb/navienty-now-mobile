-- Only analytics readers resolve the handoff. Original events remain intact.
create table now.journey_handoffs (
 guest_id uuid not null, guest_sid uuid not null,
 account_id uuid not null, account_sid uuid not null,
 opened uuid not null references now.journey_log(id) on delete cascade,
 linked_at timestamptz not null default clock_timestamp(),
 primary key(guest_id,guest_sid), unique(account_id,account_sid)
);
alter table now.journey_handoffs enable row level security;
revoke all on now.journey_handoffs from public,anon,authenticated;
create view now.journey_resolved with (security_invoker=true) as
 select e.id,coalesce(h.account_id,e.visitor) visitor,coalesce(h.account_sid,e.sid) sid,
 e.kind,e.screen,e.store_id,e.product_id,e.cart_value,e.startup_ms,
 (e.guest and h.account_id is null) guest,e.platform,e.ts
 from now.journey_log e left join now.journey_handoffs h
 on e.guest and h.guest_id=e.visitor and h.guest_sid=e.sid and e.ts<=h.linked_at;
revoke all on now.journey_resolved from public,anon,authenticated;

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
 insert into now.journey_log(id,visitor,sid,kind,screen,store_id,product_id,cart_value,startup_ms,guest,platform)
 select e.id,u,e.sid,e.kind,e.screen,e.store_id,e.product_id,
   case when e.kind in ('add','cart','basket','checkout') then least(9999999,greatest(e.amount,0)) end,
   case when e.kind='open' and e.startup_ms between 0 and 120000 then e.startup_ms end,
   coalesce((auth.jwt()->>'is_anonymous')::boolean,false),e.platform
 from jsonb_to_recordset(p_events) as e(id uuid,sid uuid,kind text,screen text,store_id uuid,product_id uuid,amount numeric,startup_ms int,platform text)
 where e.kind in ('open','screen','pulse','away','store','product','add','basket','cart','checkout','attempt','failure','sent')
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
 count(distinct visitor) filter(where kind='add') adds from e join now.products p on p.id=e.product_id where kind in ('product','add') group by p.id order by views desc,adds desc limit 10)
 select jsonb_build_object(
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
 'searches',(select count(*) from now.analytics_events where created_at>=t and event_name='search_performed'),
 'emptySearches',(select count(*) from now.analytics_events where created_at>=t and event_name='search_zero_results'),
 'notifications',(select jsonb_object_agg(event_type,n) from (select event_type,count(*) n from now.customer_notification_events where occurred_at>=t and campaign_id is not null group by event_type) x)
 ) into result from people;
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION now.journey_alerts_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with periods as (
 select i,now()-i*interval '1 day'-interval '150 minutes' lo,
 now()-i*interval '1 day'-interval '30 minutes' hi
 from generate_series(0,7) i
), visits as (
 select p.i,p.hi,e.visitor,min(e.ts) started,
 min(e.ts) filter(where kind in ('cart','add','checkout') and cart_value>0) cart_at
 from periods p join now.journey_resolved e on e.ts>=p.lo and e.ts<p.hi
 where e.kind<>'away' group by p.i,p.hi,e.visitor
), stats as (
 select v.*,exists(select from now.orders o where o.user_id=v.visitor
   and o.created_at>=v.started and o.created_at<v.hi+interval '30 minutes'
   and o.status not in ('cancelled','awaiting_whatsapp_send')) bought,
 exists(select from now.orders o where o.user_id=v.visitor and o.created_at>=v.cart_at
   and o.created_at<v.hi+interval '30 minutes'
   and o.status not in ('cancelled','awaiting_whatsapp_send')) converted,
 (select e.cart_value from now.journey_resolved e where e.visitor=v.visitor
    and e.ts>=v.cart_at and e.ts<v.hi+interval '30 minutes' and e.cart_value is not null
    order by e.ts desc limit 1) balance,
 (select max(e.ts) from now.journey_resolved e where e.visitor=v.visitor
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
 (select count(distinct visitor) from now.journey_resolved where kind='failure' and ts>=now()-interval '1 hour') failed_users,
 (select count(distinct coalesce(order_group_id,id)) from now.orders where payment_status='failed' and updated_at>=now()-interval '1 hour') failed_payments,
 (select count(distinct visitor) from now.journey_resolved where kind='checkout' and ts>=now()-interval '150 minutes' and ts<now()-interval '30 minutes') checkouts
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
$function$
;