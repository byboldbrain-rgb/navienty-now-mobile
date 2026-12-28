alter table now.journey_log add column browse_area uuid, add column menu_key text;
create function now.menu_key_v1(q text) returns text language sql immutable strict set search_path='' as $$
 select md5(translate(lower(regexp_replace(trim(q),'[[:space:]ـ]+','','g')),'أإآى','اااي'))
$$;
revoke all on function now.menu_key_v1(text) from public,anon,authenticated;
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
 insert into now.journey_log(id,visitor,sid,kind,screen,store_id,product_id,cart_value,startup_ms,guest,platform,insight_value,insight_label,store_totals,browse_area,menu_key)
 select e.id,u,e.sid,e.kind,e.screen,e.store_id,e.product_id,
   case when e.kind in ('add','cart','basket','checkout') then least(9999999,greatest(e.amount,0)) end,
   case when e.kind='open' and e.startup_ms between 0 and 120000 then e.startup_ms end,
   coalesce((auth.jwt()->>'is_anonymous')::boolean,false),e.platform,
   case when e.kind in ('frame','ready','dwell') and e.amount between 0 and 120000 then round(e.amount)
        when e.kind in ('quote','lookup') and e.amount between 0 and 100000 then round(e.amount,2) end,
   case when e.kind='page' and e.detail in ('home','restaurants','mart','books','care','other','store','product','cart','checkout','tracking','search','request','account','login','signup','notification-settings','journey-dashboard','location-picker','orders','promo') then e.detail
        when e.kind='feedback' and e.detail in ('delivery','total','time','payment','later','other','price','minimum','closed','missing') then e.detail
        when e.kind='lookup' and e.detail ~ '^[a-zء-غف-ي ]{2,36}$' then trim(e.detail) end,
   case when e.kind in ('basket','cart','checkout') then now.checked_store_totals_v1(e.store_totals,e.amount) end,
   case when e.kind in ('product','menu_visit','menu_miss') then e.browse_area end,
   case when e.kind='menu_miss' and e.detail ~ '^[a-zء-غف-ي ]{3,36}$' and not exists(
     select from now.products m join now.stores s on s.id=m.store_id join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
     join now.store_service_areas a on a.store_id=s.id and a.service_area_id=e.browse_area and a.is_available
     where (e.store_id is null or m.store_id=e.store_id) and s.is_active and m.is_active and m.is_available
       and now.menu_key_v1(e.detail) in (now.menu_key_v1(m.name_ar),now.menu_key_v1(m.name_en))
       and (not exists(select from now.product_variants v where v.product_id=m.id) or exists(select from now.product_variants v where v.product_id=m.id and v.is_active and v.is_available))
   ) then now.menu_key_v1(e.detail) end
 from jsonb_to_recordset(p_events) as e(id uuid,sid uuid,kind text,screen text,store_id uuid,product_id uuid,amount numeric,startup_ms int,platform text,detail text,store_totals jsonb)
 where e.kind in ('closed_store','minimum_blocked','minimum_clear','open','screen','pulse','away','store','product','add','basket','cart','checkout','attempt','failure','sent','quote','feedback','lookup','frame','ready','slow','dwell','page','repeat_tap')
 and e.screen in ('home','restaurants','mart','books','care','other','store','product','cart','checkout','tracking','search','request','account','login','signup','notification-settings','journey-dashboard','location-picker','orders','promo')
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
create index journey_browse_v1 on now.journey_log(ts,visitor) where browse_area is not null;
create function now.browse_candidates_v1(t timestamptz,only_uid uuid default null,ignore_id uuid default null)
returns table(uid uuid,eid uuid,stage text,shop uuid,meal uuid,restaurant text,item text,picture text)
language sql stable security definer set search_path='' set jit=off as $$
with clock as (
 select (t at time zone 'Africa/Cairo')::time lt,date_trunc('day',t at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' midnight
), signals as materialized (
 select l.* from now.journey_log l join now.service_areas a on a.id=l.browse_area and a.code='el-hadaba' and a.is_active
 cross join clock where not l.guest and l.browse_area is not null and l.ts between t-interval '7 days' and t-interval '45 minutes'
 and (only_uid is null or l.visitor=only_uid) and lt>=time '12:00' and lt<time '22:30'
 and (l.ts>=t-interval '3 hours' or l.menu_key is not null)
), people as materialized (
 select u.visitor,coalesce(p.cart_reminders_since,'-infinity'::timestamptz) cutoff
 from (select distinct visitor from signals) u cross join clock
 left join now.customer_notification_preferences p on p.user_id=u.visitor
 where (p.user_id is null or (p.offers_enabled and p.marketing_opted_out_at is null and p.cart_reminders_since is not null))
 and (p.user_id is null or not p.quiet_hours_enabled or case when p.quiet_hours_start<p.quiet_hours_end
 then lt<p.quiet_hours_start or lt>=p.quiet_hours_end else lt>=p.quiet_hours_end and lt<p.quiet_hours_start end)
 and exists(select from now.customer_push_subscriptions z where z.user_id=u.visitor and z.is_active)
 and not exists(select from now.journey_resolved j where j.visitor=u.visitor and j.ts>t-interval '45 minutes')
 and not exists(select from now.customer_notification_outbox x where x.user_id=u.visitor and x.id is distinct from ignore_id
 and x.resource_type='campaign' and (greatest(x.sent_at,x.created_at)>t-interval '3 hours'
 or (x.template_key='browse_v1' and x.created_at>t-interval '24 hours')))
 and (select count(*) from now.customer_notification_outbox x where x.user_id=u.visitor and x.id is distinct from ignore_id
 and x.resource_type='campaign' and greatest(x.sent_at,x.created_at)>=midnight) <
 case when exists(select from now.orders o where o.user_id=u.visitor and o.status='delivered') then 3 else 2 end
), eligible as materialized (
 select l.* from signals l join people p using(visitor) cross join clock
 where l.ts>=p.cutoff and now.service_area_accepts_orders_at(l.browse_area,t)
 and not exists(select from now.orders o where o.user_id=l.visitor and o.created_at>=least(midnight,l.ts))
 and not exists(select from now.journey_resolved j where j.visitor=l.visitor and j.ts>=l.ts-interval '3 hours'
 and (j.kind in ('add','sent','attempt') or j.cart_value>0))
 and not exists(select from now.journey_log j where j.visitor=l.visitor and j.ts>l.ts and j.browse_area<>l.browse_area)
 and not exists(select from now.customer_notification_outbox x where x.template_key='browse_v1' and x.user_id=l.visitor
 and x.id is distinct from ignore_id and x.created_at>=l.ts)
), shops as materialized (
 select s.id,s.name_ar,sa.service_area_id area from now.stores s join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
 join now.store_service_areas sa on sa.store_id=s.id and sa.is_available
 where s.is_active and not s.is_manually_closed and sa.service_area_id in(select browse_area from eligible)
 and (now.get_store_open_status(s.id,t)->>'is_open_now')::boolean
 and (now.get_store_open_status(s.id,t+interval '30 minutes')->>'is_open_now')::boolean
), menu as materialized (
 select p.id,p.store_id,p.name_ar,p.name_en,p.image_url,greatest(p.created_at,p.updated_at,v.changed) changed
 from now.products p join shops s on s.id=p.store_id
 join lateral(select max(updated_at) changed from now.product_variants v where v.product_id=p.id
 having bool_or(v.is_active and v.is_available) or (count(*)=0 and p.base_price>0))v on true
 where p.is_active and p.is_available and not p.requires_prescription and not p.is_age_restricted
 and (p.catalog_category_id is null or exists(select from now.catalog_categories cc where cc.id=p.catalog_category_id and cc.is_active))
), views as (
 select visitor,store_id,product_id,(array_agg(id order by ts desc))[1] id,max(ts) last_ts,count(*) score
 from eligible where kind='product' group by 1,2,3 having max(ts)-min(ts)>=interval '5 seconds'
), visits as (
 select visitor,store_id,(array_agg(id order by ts desc))[1] id,max(ts) last_ts,
 sum(case when kind='product' then 3 else 1 end) score,count(*) over(partition by visitor) stores
 from eligible where kind in ('menu_visit','product') group by 1,2
), choices as (
 select v.visitor,v.id,'repeat' label,v.store_id,v.product_id,v.last_ts,v.score,1 priority
 from views v join menu m on m.id=v.product_id and m.store_id=v.store_id
 union all
 select l.visitor,l.id,'available',m.store_id,m.id,l.ts,1,2 from eligible l join menu m
 on (l.store_id is null or m.store_id=l.store_id) and l.menu_key in(now.menu_key_v1(m.name_ar),now.menu_key_v1(m.name_en))
 where l.kind='menu_miss'
 union all
 select v.visitor,v.id,case when v.stores>1 then 'recommend' else 'menu' end,v.store_id,null,v.last_ts,v.score,3
 from visits v where exists(select from menu m where m.store_id=v.store_id)
)
select distinct on(c.visitor) c.visitor,c.id,c.label,c.store_id,c.product_id,left(s.name_ar,42),left(m.name_ar,44),
 case when m.image_url like 'https://%' and octet_length(m.image_url)<650 then m.image_url end
 from choices c join shops s on s.id=c.store_id left join menu m on m.id=c.product_id
 order by c.visitor,c.priority,c.score desc,c.last_ts desc,c.id,c.store_id,c.product_id
$$;
revoke all on function now.browse_candidates_v1(timestamptz,uuid,uuid) from public,anon,authenticated;
create function now.guard_browse_v1() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.created_at<now()-interval '5 minutes' or not exists(
 select from now.browse_candidates_v1(now(),new.user_id,new.id)c where c.eid=new.resource_id and c.stage=new.data->>'browseStage'
 and new.data->>'url'='/store/'||c.shop::text and (new.data->>'browseMealId') is not distinct from c.meal::text
 and (new.data->>'browseImage') is not distinct from c.picture
 ) then return null;end if;
 return new;
end $$;
revoke all on function now.guard_browse_v1() from public,anon,authenticated;
create trigger guard_browse_v1 before update of status on now.customer_notification_outbox
for each row when(new.template_key='browse_v1' and new.status='processing') execute function now.guard_browse_v1();

create function now.queue_browse_v1() returns integer language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if not pg_try_advisory_xact_lock(hashtext('now.queue_browse_v1')) then return 0;end if;
 update now.customer_notification_outbox set status='failed',attempt_count=6,delivery_disposition='superseded',updated_at=now(),locked_at=null
 where template_key='browse_v1' and attempt_count<6 and created_at<now()-interval '5 minutes'
 and (status in ('pending','failed') or (status='processing' and locked_at<now()-interval '5 minutes'));
 if (now() at time zone 'Africa/Cairo')::time not between time '12:00' and time '22:30' then return 0;end if;
 insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
 select uid,'campaign',eid,'browse_v1',
 case stage when 'repeat' then item||' لسه في بالك؟ 👀' when 'available' then 'لقيناه! 😋'
 when 'recommend' then 'نفكّ الحيرة؟ 🤔' else 'ناكل إيه النهارده؟ 😋' end,
 case stage when 'repeat' then 'دوس هنا وشوف اختياراتك من '||restaurant
 when 'available' then item||' متاح دلوقتي عند '||restaurant
 when 'recommend' then 'ترشيحنا ليك النهارده '||restaurant||' 👌 شوف المنيو'
 else 'منيو '||restaurant||' على بُعد دوسة منك 👀' end,
 jsonb_strip_nulls(jsonb_build_object('type','navigation','source','browse_recovery','url','/store/'||shop::text,
 'browseStage',stage,'browseMealId',meal,'browseImage',picture,'campaignId','browse_'||stage)),
 'pending',0,now(),'offers','offers','browse_'||stage,'browse_v1'
 from now.browse_candidates_v1(now()) on conflict(resource_type,resource_id,event_key) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function now.queue_browse_v1() from public,anon,authenticated;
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
 browse_recovery as (
   select x.data->>'browseStage' stage,
    count(distinct x.id) sent,count(distinct x.id) filter(where op.outbox_id is not null) opened,
    count(a.oid) orders,coalesce(sum(a.revenue) filter(where a.delivered),0) revenue
   from now.customer_notification_outbox x
   left join (select distinct outbox_id from opens) op on op.outbox_id=x.id
   left join attributed a on a.outbox_id=x.id
   where x.template_key='browse_v1' and x.status='sent' and x.sent_at>=t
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
 'browseRecovery',(select jsonb_agg(browse_recovery) from browse_recovery),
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

-- Keep the existing single scheduler and prioritize active cart reminders.
create function now.queue_recovery_v1() returns void language plpgsql security definer set search_path='' as $$
begin
 perform now.queue_cart_reminders();
 begin
   perform now.queue_browse_v1();
 exception when others then
   raise warning 'browse queue error %',sqlstate;
 end;
end $$;
revoke all on function now.queue_recovery_v1() from public,anon,authenticated;
do $job$
declare j bigint;
begin
 select jobid into strict j from cron.job where jobname='navienty_now_cart_recovery_v1' and command='select now.queue_cart_reminders()';
 perform cron.alter_job(j,command:='select now.queue_recovery_v1()');
end $job$;
