CREATE FUNCTION now.cart_stages_v2(at_time timestamp with time zone, only_user uuid DEFAULT NULL::uuid, ignore_outbox uuid DEFAULT NULL::uuid)
 RETURNS TABLE(uid uuid, cart_event uuid,stage text,product_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET jit TO off
 SET search_path TO ''
AS $function$
 with clock as (select (at_time at time zone 'Africa/Cairo')::time local_time,
   date_trunc('day',at_time at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' midnight),
 activity as (
   select visitor,max(ts) last_seen,max(ts) filter(where kind='sent') submitted
   from now.journey_resolved where ts between at_time-interval '26 hours' and at_time
   and (only_user is null or visitor=only_user) group by visitor
   having count(cart_value)>0 and max(ts) between at_time-interval '26 hours' and at_time-interval '30 minutes'
 )
 select a.visitor,b.id,step.stage,left(prod.name_ar,42) from activity a cross join clock
 left join now.customer_notification_preferences p on p.user_id=a.visitor
 cross join lateral (
   select e.id,e.ts,e.cart_value,e.guest,e.product_id,e.kind from now.journey_resolved e
   where e.visitor=a.visitor and e.ts between at_time-interval '26 hours' and at_time
     and e.cart_value is not null order by e.ts desc,e.id desc limit 1
 ) b
 join now.journey_log raw on raw.id=b.id
 left join now.products prod on b.kind in ('cart','checkout','basket') and prod.id=b.product_id
   and raw.store_totals ? prod.store_id::text
 left join now.stores shop on shop.id=prod.store_id
 left join now.store_categories category on category.id=shop.category_id
 cross join lateral (select case
   when at_time-a.last_seen<interval '60 minutes' and b.ts>=at_time-interval '3 hours' then 'first'
   when b.ts>=at_time-interval '6 hours' and at_time-a.last_seen>=interval '3 hours' and at_time-a.last_seen<interval '5 hours' then 'product'
   when at_time-a.last_seen>=interval '24 hours' and shop.free_delivery_enabled is true
     and (raw.store_totals-shop.id::text)='{}'::jsonb
     then 'offer' end stage) step
 where step.stage is not null
 and (prod.id is null or (shop.is_active and not shop.is_manually_closed and prod.is_active and prod.is_available))
 and (step.stage='first' or (category.slug='restaurants' and not coalesce(prod.requires_prescription,true)
     and not coalesce(prod.is_age_restricted,true) and nullif(trim(prod.name_ar),'') is not null))
 and local_time>=time '12:00' and local_time<time '22:30'
 and (p.user_id is null or (p.cart_reminders_since<=b.ts and p.offers_enabled and p.marketing_opted_out_at is null))
 and (p.user_id is null or not p.quiet_hours_enabled or case when p.quiet_hours_start<p.quiet_hours_end
   then local_time<p.quiet_hours_start or local_time>=p.quiet_hours_end
   else local_time>=p.quiet_hours_end and local_time<p.quiet_hours_start end)
 and not b.guest and b.cart_value>0 and (a.submitted is null or a.submitted<b.ts)
 and exists(select from now.customer_push_subscriptions s where s.user_id=a.visitor and s.is_active)
 and not exists(select from now.orders o where o.user_id=a.visitor and o.created_at>=least(midnight,b.ts))
 and not exists(select from now.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and ((x.template_key='cart_recovery_v1' and ((x.created_at>at_time-interval '24 hours' and (step.stage='first' or x.resource_id is distinct from b.id)) or (x.resource_id=b.id and x.event_key='cart_recovery_v1:'||step.stage)))
    or greatest(x.sent_at,x.created_at)>at_time-interval '3 hours'))
 and (select count(*) from now.customer_notification_outbox x where x.user_id=a.visitor
   and x.id is distinct from ignore_outbox and x.resource_type='campaign'
   and greatest(x.sent_at,x.created_at)>=midnight)
   < case when exists(select from now.orders o where o.user_id=a.visitor and o.status='delivered') then 3 else 2 end
$function$
;
revoke all on function now.cart_stages_v2(timestamptz,uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION now.recoverable_carts(at_time timestamp with time zone, only_user uuid DEFAULT NULL::uuid, ignore_outbox uuid DEFAULT NULL::uuid)
 RETURNS TABLE(uid uuid, cart_event uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select c.uid,c.cart_event from now.cart_stages_v2(at_time,only_user,ignore_outbox)c $function$;
CREATE OR REPLACE FUNCTION now.guard_cart_claim()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.created_at<now()-interval '5 minutes' or not exists (
   select from now.cart_stages_v2(now(),new.user_id,new.id) c where c.cart_event=new.resource_id
      and new.event_key=case when c.stage='first' then 'cart_recovery_v1' else 'cart_recovery_v1:'||c.stage end
      and (c.stage<>'product' or new.title=c.product_name||' لسه في بالك؟ 👀')
 ) then return null; end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION now.queue_cart_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n integer; campaign text:='cart_recovery_'||to_char(now() at time zone 'Africa/Cairo','YYYYMMDD');
begin
 if not pg_try_advisory_xact_lock(hashtext('now.queue_cart_reminders')) then return 0; end if;
 update now.customer_notification_outbox x set status='failed',attempt_count=6,
   delivery_disposition='superseded',updated_at=now(),locked_at=null
 where x.template_key='cart_recovery_v1' and x.attempt_count<6 and
 (x.status in ('failed','pending') or (x.status='processing' and x.locked_at<now()-interval '5 minutes'))
 and (x.created_at<now()-interval '5 minutes' or not exists(
   select from now.cart_stages_v2(now(),x.user_id,x.id) c where c.cart_event=x.resource_id and x.event_key=case when c.stage='first' then 'cart_recovery_v1' else 'cart_recovery_v1:'||c.stage end));
 if (now() at time zone 'Africa/Cairo')::time not between time '12:00' and time '22:30' then return 0; end if;
 insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,
   status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
 select uid,'campaign',cart_event,case when stage='first' then 'cart_recovery_v1' else 'cart_recovery_v1:'||stage end,
   case stage when 'first' then 'نسيت حاجة ولا بتشوّقنا؟ 👀'
     when 'product' then product_name||' لسه في بالك؟ 👀'
     else 'التوصيل علينا من المطعم ده 🛵' end,
   case stage when 'first' then 'سلتك لسه مستنياك 🛒 دوس هنا وكمّل طلبك'
     when 'product' then 'سيبك من الحيرة 😋 ارجع لسلتك وراجع طلبك'
     else 'افتح سلتك وشوف التوصيل المجاني قبل ما تأكّد طلبك' end,
   jsonb_build_object('type','navigation','url','/cart','source','cart_recovery','campaignId',campaign||'_'||stage,'recoveryStage',stage),
   'pending',0,now(),'offers','offers',campaign||'_'||stage,'cart_recovery_v1'
 from now.cart_stages_v2(now()) on conflict(resource_type,resource_id,event_key) do nothing;
 get diagnostics n=row_count;
 return n;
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
    (array_agg(kind order by ts desc,id desc) filter(where kind in ('minimum_blocked','minimum_clear','checkout')))[1] minimum_state,
    (array_agg(case when kind='closed_store' then 'closed_tap'
      when kind='lookup' and insight_value=0 then 'empty_lookup'
      when kind='product' then 'product_exit' end order by ts desc,id desc)
      filter(where kind in ('closed_store','lookup','product','store'))) [1] browse_signal,
    (array_agg(cart_value order by ts desc,id desc) filter(where cart_value>0 and kind in ('cart','checkout','basket','add')))[1] value,
    (array_agg(insight_label order by ts desc) filter(where kind='feedback'))[1] reason,
    (array_agg(insight_value order by ts desc) filter(where kind='quote' and insight_value is not null))[1] fee,
    max(ts) filter(where kind='quote' and insight_value is not null) quoted,
    bool_or(kind='add') added,min(ts) filter(where kind='cart') cart_at,bool_or(kind='cart') cart,bool_or(kind='checkout') checkout,
    bool_or(kind='attempt') attempted,bool_or(kind='sent') sent,
    (array_agg(cart_value order by ts desc) filter(where cart_value is not null))[1] amount,
    min(ts) filter(where kind in ('add','cart','checkout')) cart_time
    from e group by visitor,sid),
 last_pages as (
   select distinct on (visitor,sid) visitor,sid,screen
   from e where kind='page' order by visitor,sid,ts desc,id desc
 ), exits as (
   select l.screen,count(*) n from last_pages l join visits v using(visitor,sid)
   where v.last_seen<now()-interval '30 minutes' group by l.screen
 ), page_stats as (
   select e.screen,count(*) filter(where kind='page') views,
     count(distinct visitor) filter(where kind='page') visitors,
     coalesce(max(x.n),0) exits,
     round(sum(insight_value) filter(where kind='dwell')/1000/nullif(count(*) filter(where kind='page'),0),1) seconds,
     round(percentile_cont(0.9) within group(order by insight_value) filter(where kind='frame')) frame_ms,
     round(percentile_cont(0.9) within group(order by insight_value) filter(where kind='ready')) ready_ms,
     count(*) filter(where kind='ready') samples,
     count(*) filter(where kind='slow') slow,
     count(*) filter(where kind='repeat_tap') bursts,
     count(distinct visitor) filter(where kind='repeat_tap') affected
   from e left join exits x using(screen)
   where kind in ('page','dwell','frame','ready','slow','repeat_tap')
   group by e.screen having count(*) filter(where kind='page')>0
 ), paths as (
   select insight_label origin,screen destination,count(*) transitions,count(distinct visitor) visitors
   from e where kind='page' and insight_label is not null group by 1,2 order by 3 desc,1,2 limit 12
 ),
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
 -- Preserve legacy reasons for clients that have not updated.
 reasons as (
   select coalesce(case when j.reason in ('delivery','total','time','payment','later','other') then j.reason
     when j.reason is not null then 'other' end,case when j.failed then 'failed' when j.checkout then 'checkout' else 'unknown' end) code,count(*) n
   from abandoned j group by 1 order by 2 desc),
 loss_cases as (
   select visitor,amount,reason is not null reported,
     coalesce(reason,case when failed then 'failed'
       when minimum_state='minimum_blocked' then 'blocked'
       when checkout then 'checkout' when fee>0 then 'fee_seen' else 'unknown' end) code
   from abandoned
 ), loss_groups as (
   select reported,code,count(distinct visitor) visitors,count(*) carts,sum(amount) amount
   from loss_cases group by 1,2
 ), browsing as (
   select browse_signal code,count(distinct j.visitor) visitors from journey j
   where next_start is null and last_seen<now()-interval '30 minutes'
     and browse_signal is not null and cart_time is null and not sent and not purchased
     and not exists(select from journey k where k.visitor=j.visitor and (k.cart_time is not null or k.amount>0))
     and not exists(select from purchases p where p.user_id=j.visitor and p.bought>=j.started)
   group by 1
 ),
 cart_sample as (
   select j.*,a.visitor is not null is_abandoned
   from journey j left join abandoned a using(visitor,sid)
   where j.value is not null and j.cart_time is not null and (j.last_seen<now()-interval '30 minutes' or j.next_start is not null)
 ), outcomes as materialized (
   select c.*,exists(select from purchases p where p.user_id=c.visitor and p.bought>=c.cart_time
     and p.bought<=c.last_seen+interval '30 minutes' and (c.next_start is null or p.bought<c.next_start)) converted,
     exists(select from purchases p where p.user_id=c.visitor and p.bought>=c.quoted
     and p.bought<=c.last_seen+interval '30 minutes' and (c.next_start is null or p.bought<c.next_start)) after_fee
   from cart_sample c
 ), basket_bands as (
   select case when value<150 then 0 when value<250 then 1 when value<400 then 2 else 3 end band,
     count(*) n,count(*) filter(where converted) buyers,count(*) filter(where is_abandoned) abandoned
   from outcomes group by 1 order by 1
 ), fees as (
   select case when fee=0 then 'free' when fee<=25 then 'low' when fee<=50 then 'medium' else 'high' end band,
     count(*) n,count(*) filter(where after_fee) buyers,count(*) filter(where is_abandoned) abandoned,
     count(*) filter(where is_abandoned and reason='delivery') delivery_reason
   from outcomes where fee is not null group by 1 order by min(fee)
 ), spending as (
   select coalesce(b.tier,b.recency) segment,count(distinct p.user_id) customers,count(*) orders,
     round(sum(p.revenue)/count(distinct p.user_id),2) per_customer,round(avg(p.revenue),2) per_order
   from purchases p join segment_buyers b on b.user_id=p.user_id where p.delivered
   group by grouping sets ((b.tier),(b.recency))
 ), changes as (
   select h.*,lag(changed_at) over w prev_at,lead(changed_at) over w next_at
   from now.catalog_price_changes h where changed_at>=t-interval '7 days'
   window w as(partition by product_id,variant_id order by changed_at,id)
 ), windows as (
   select h.*,floor(extract(epoch from least(interval '168 hours',now()-changed_at,changed_at-prev_at,next_at-changed_at))/86400)::int days
   from changes h where changed_at>=t
 ), sales_lines as materialized (
   select i.product_id,i.product_variant_id,o.created_at,i.line_total,i.quantity
   from now.orders o join now.order_items i on i.order_id=o.id
   where o.created_at>=t-interval '7 days' and o.status='delivered' and exists(select from windows where days>=1)
 ), comparisons as (
   select w.id,w.changed_at,w.days,w.old_price,w.new_price,concat_ws(' · ',s.name_ar,p.name_ar,v.name_ar) name,
     coalesce(sum(l.line_total) filter(where l.created_at<w.changed_at),0) before_sales,
     coalesce(sum(l.line_total) filter(where l.created_at>=w.changed_at),0) after_sales,
     coalesce(sum(l.quantity) filter(where l.created_at<w.changed_at),0) before_qty,
     coalesce(sum(l.quantity) filter(where l.created_at>=w.changed_at),0) after_qty
   from windows w join now.products p on p.id=w.product_id join now.stores s on s.id=p.store_id
   left join now.product_variants v on v.id=w.variant_id
   left join sales_lines l on l.product_id=w.product_id and l.product_variant_id is not distinct from w.variant_id
    and l.created_at>=w.changed_at-w.days*interval '24 hours' and l.created_at<w.changed_at+w.days*interval '24 hours'
   where w.days>=1 group by w.id,w.changed_at,w.days,w.old_price,w.new_price,s.name_ar,p.name_ar,v.name_ar
   order by abs(coalesce(sum(l.line_total),0)) desc,w.id desc limit 10
 ),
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
 recovery as (
   select coalesce(x.data->>'recoveryStage','first') stage,
    count(distinct x.id) sent,count(distinct x.id) filter(where op.outbox_id is not null) opened,
    count(a.oid) orders,coalesce(sum(a.revenue) filter(where a.delivered),0) revenue
   from now.customer_notification_outbox x
   left join (select distinct outbox_id from opens) op on op.outbox_id=x.id
   left join attributed a on a.outbox_id=x.id
   where x.template_key='cart_recovery_v1' and x.status='sent' and x.sent_at>=t
   group by 1
 ),
 campaigns as (
   select coalesce((select max(c.title) from now.scheduled_customer_campaigns c where c.campaign_key=o.campaign_id),o.campaign_id) name,count(distinct o.outbox_id) opened,count(a.oid) orders,
     coalesce(sum(a.revenue) filter(where a.delivered),0) revenue
   from (select distinct outbox_id,campaign_id from opens) o left join attributed a using(outbox_id)
   group by o.campaign_id order by 3 desc,2 desc,1),
 viewed as (select visitor,product_id,min(ts) seen from e where kind='product' and product_id is not null group by 1,2),
 sold as (select o.user_id,i.product_id,max(o.created_at) bought from now.orders o join now.order_items i on i.order_id=o.id
   where o.created_at>=t and o.status not in ('cancelled','awaiting_whatsapp_send') group by 1,2),
 gaps as (
   select concat_ws(' · ',(select name_ar from now.stores where id=p.store_id),p.name_ar) name,p.base_price price,count(*) views,count(s.bought) buyers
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
 'pageStats',(select jsonb_agg(page_stats order by views desc,screen) from page_stats),
 'paths',(select jsonb_agg(paths order by transitions desc,origin,destination) from paths),
 'reasons',(select jsonb_agg(reasons) from reasons),
 'lossInsights',jsonb_build_object(
   'groups',(select jsonb_agg(loss_groups order by amount desc,code) from loss_groups),
   'browse',(select jsonb_agg(browsing order by visitors desc,code) from browsing),
   'failedVisitors',(select count(distinct visitor) from e where kind='failure'),
   'failedPayments',(select count(distinct coalesce(order_group_id,id)) from now.orders where payment_status='failed' and updated_at>=t)
 ),
 'basketBands',(select jsonb_agg(basket_bands order by band) from basket_bands),
 'spending',(select jsonb_agg(spending) from spending),
 'priceChanges',(select count(*) from windows),
 'comparisons',(select jsonb_agg(comparisons) from comparisons),
 'fees',(select jsonb_agg(fees) from fees),
 'cartRecovery',(select jsonb_agg(recovery) from recovery),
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

create function now.invalidate_my_cart_snapshot() returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,true) then return; end if;
 insert into now.customer_notification_preferences as p(user_id,cart_reminders_since)
 values(auth.uid(),clock_timestamp()) on conflict(user_id) do update
 set cart_reminders_since=clock_timestamp() where p.cart_reminders_since is not null
 and p.offers_enabled and p.marketing_opted_out_at is null;
end $$;
revoke all on function now.invalidate_my_cart_snapshot() from public,anon;
grant execute on function now.invalidate_my_cart_snapshot() to authenticated;
