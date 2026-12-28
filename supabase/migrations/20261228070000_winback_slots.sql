-- Preview only: no push writes or scheduled jobs. Internal rows never go to the client.
create or replace function now.winback_candidates_v1(p_at timestamptz)
returns table(customer uuid,segment text,send_at timestamptz,personal boolean,title text,body text,store_id uuid)
language sql stable security definer set search_path='' set jit=off as $fn$
with recursive day_info as (
 select (p_at at time zone 'Africa/Cairo')::date+
   case when (p_at at time zone 'Africa/Cairo')::time>=time '21:50' then 1 else 0 end d
), history as materialized (
 select o.user_id u,coalesce(o.order_group_id,o.id) oid,min(o.created_at) placed,
  bool_and(o.status='delivered') done,bool_and(coalesce(a.code='el-hadaba' and a.is_active,false)) local_order
 from now.orders o left join now.service_areas a on a.id=o.service_area_id
 where o.user_id is not null and o.created_at<=p_at and o.status not in ('cancelled','awaiting_whatsapp_send')
 group by 1,2
), stats as (
 select u,count(*) n,max(placed) recent from history group by u
 having (array_agg(local_order and done order by placed desc,oid))[1]
), audience as materialized (
 select s.u,case
   when recent<=p_at-interval '720 hours' and n>=5 then 'vip_lost'
   when recent<=p_at-interval '720 hours' then 'lost'
   when recent<=p_at-interval '336 hours' then 'inactive'
   when recent<=p_at-interval '168 hours' then 'risk'
   when n=1 and recent<=p_at-interval '72 hours' then 'second' end bucket,
   p.quiet_hours_enabled quiet,p.quiet_hours_start qs,p.quiet_hours_end qe
 from stats s left join now.customer_notification_preferences p on p.user_id=s.u
 where coalesce(p.offers_enabled,true) and p.marketing_opted_out_at is null
 and exists(select from now.customer_push_subscriptions x where x.user_id=s.u and x.is_active and x.platform in ('ios','android'))
 and not exists(select from now.customer_notification_outbox x where x.user_id=s.u and x.resource_type='campaign'
   and x.template_key='winback_v1' and greatest(x.sent_at,x.created_at)>p_at-interval '7 days')
), restaurant as materialized (
 select h.u,h.oid,h.placed,o.id order_id,s.id shop,s.name_ar restaurant_name
 from history h join now.orders o on o.user_id=h.u and coalesce(o.order_group_id,o.id)=h.oid and o.status='delivered'
 join now.stores s on s.id=o.store_id and s.is_active and not s.is_manually_closed
 join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
 join now.store_service_areas sa on sa.store_id=s.id and sa.service_area_id=o.service_area_id and sa.is_available
 where h.done and h.local_order
), favorite as materialized (
 select distinct on(u) u,shop,restaurant_name from restaurant
 group by u,shop,restaurant_name order by u,count(distinct oid) desc,max(placed) desc,shop
), dishes as materialized (
 select distinct on(r.u) r.u,p.name_ar dish from restaurant r join favorite f using(u,shop)
 join now.order_items i on i.order_id=r.order_id join now.products p on p.id=i.product_id and p.store_id=r.shop
 where p.is_available and p.is_active and not p.is_age_restricted and not p.requires_prescription and length(p.name_ar)<=40
 group by r.u,p.id,p.name_ar order by r.u,count(distinct r.oid) desc,max(r.placed) desc,p.id
), times as (
 select u,placed,extract(hour from placed at time zone 'Africa/Cairo')::int hr from history where done and local_order
), peaks as materialized (
 select distinct on(u) u,hr from times where hr between 12 and 22
 group by u,hr having count(*)>=2 order by u,count(*) desc,max(placed) desc,hr
), windows as materialized (
 select k, (d+time '12:00'+k*interval '30 minutes') at time zone 'Africa/Cairo' scheduled,
   time '12:00'+k*interval '30 minutes' tm, d
 from day_info cross join generate_series(0,20) k
), demand as (
 select hr,count(*) popularity from times group by hr
), people as materialized (
 select a.*,f.shop,f.restaurant_name,dishes.dish,peaks.hr,
   row_number() over(order by peaks.hr is null, coalesce(a.quiet,false) desc,
     a.bucket='vip_lost' desc, a.u) seq
 from audience a join favorite f using(u) left join dishes using(u) left join peaks using(u)
 where a.bucket is not null
), shop_hours as materialized (
 select shop,w.* from (select distinct shop from people) shops cross join windows w
 where scheduled>=p_at+interval '10 minutes'
 and (now.get_store_open_status(shop,scheduled)->>'is_open_now')::boolean
), contacts as materialized (
 select x.user_id,max(greatest(x.sent_at,x.created_at)) last_contact,
   count(*) filter(where (greatest(x.sent_at,x.created_at) at time zone 'Africa/Cairo')::date=d) day_count
 from now.customer_notification_outbox x cross join day_info
 where x.resource_type='campaign' and greatest(x.sent_at,x.created_at)>=p_at-interval '24 hours'
 group by x.user_id
), choices as materialized (
 select p.seq,h.k,h.scheduled,coalesce(p.hr=12+h.k/2,false) tailored,coalesce(popularity,0) popularity
 from people p join shop_hours h using(shop)
 left join demand m on m.hr=12+h.k/2 left join contacts c on c.user_id=p.u
 where (not coalesce(quiet,false) or case when qs<qe then tm<qs or tm>=qe else tm>=qe and tm<qs end)
 and (c.last_contact is null or c.last_contact<=scheduled-interval '3 hours')
 and coalesce(c.day_count,0)<3
), allocation(seq,loads,chosen) as (
 select 0::bigint,'{}'::jsonb,null::int
 union all
 select p.seq,case when pick.k is null then a.loads else
   jsonb_set(a.loads,array[pick.k::text],to_jsonb(pick.used+1)) end,pick.k
 from allocation a join people p on p.seq=a.seq+1
 left join lateral (
   select c.k,coalesce((a.loads->>c.k::text)::int,0) used
   from choices c where c.seq=p.seq and coalesce((a.loads->>c.k::text)::int,0)<15
   order by c.tailored desc,coalesce((a.loads->>c.k::text)::int,0)/sqrt(1+c.popularity),c.popularity desc,c.k limit 1
 ) pick on true
)
select u,bucket,scheduled,tailored,
 case bucket when 'vip_lost' then 'وحشتنا يا صاحب الذوق 💚' when 'lost' then 'نرجع للأكلة اللي بتحبها؟ 😋'
 when 'inactive' then 'ناكل إيه؟ عندنا اقتراح 👀' when 'risk' then 'اختيارك لسه في بالنا 😋' else 'الجولة التانية؟ 👀' end,
 case when bucket='risk' and dish is not null then dish||' من '||restaurant_name||'… نكرّرها؟'
 when bucket='vip_lost' then 'في منيو '||restaurant_name||'، هتروح للمعتاد ولا تجرّب حاجة جديدة؟'
 when bucket='lost' then 'افتح منيو '||restaurant_name||' وشوف إيه فاتك'
 when bucket='second' then 'جرّبت '||restaurant_name||' قبل كده، هتكرّر نفس الطلب ولا تجرّب حاجة جديدة؟'
 when bucket='risk' then 'إيه رأيك نطلب من '||restaurant_name||' تاني؟'
 else 'جرّب تبص على منيو '||restaurant_name||' وشوف إيه يفتح نفسك' end,shop
from allocation a join people using(seq) join choices c using(seq) where c.k=a.chosen
$fn$;