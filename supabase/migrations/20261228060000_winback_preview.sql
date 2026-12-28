-- Preview only: no push writes or scheduled jobs. Internal rows never go to the client.
create function now.winback_candidates_v1(p_at timestamptz)
returns table(customer uuid,segment text,send_at timestamptz,personal boolean,title text,body text,store_id uuid)
language sql stable security definer set search_path='' set jit=off as $fn$
with day_info as (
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
), fallback as (
 select hr from times where hr between 12 and 22 group by hr order by count(*) desc,hr limit 1
), slots as materialized (
 select a.*,f.shop,f.restaurant_name,dishes.dish,peaks.hr is not null tailored,
   (d+make_time(coalesce(peaks.hr,(select hr from fallback),18),0,0)) at time zone 'Africa/Cairo' scheduled
 from audience a join favorite f using(u) left join dishes using(u) left join peaks using(u) cross join day_info
 where a.bucket is not null
), store_hours as materialized (
 select shop,scheduled,(now.get_store_open_status(shop,scheduled)->>'is_open_now')::boolean opened
 from (select distinct shop,scheduled from slots) distinct_slots
), eligible as (
 select *, (scheduled at time zone 'Africa/Cairo')::time tm from slots join store_hours using(shop,scheduled)
 where scheduled>=p_at+interval '10 minutes'
 and opened
 and not exists(select from now.customer_notification_outbox x where x.user_id=slots.u and x.resource_type='campaign'
  and greatest(x.sent_at,x.created_at)>scheduled-interval '3 hours')
 and (select count(*) from now.customer_notification_outbox x where x.user_id=slots.u and x.resource_type='campaign'
   and (greatest(x.sent_at,x.created_at) at time zone 'Africa/Cairo')::date=(scheduled at time zone 'Africa/Cairo')::date)<3
)
select u,bucket,scheduled,tailored,
 case bucket when 'vip_lost' then 'وحشتنا اختياراتك 💚' when 'lost' then 'بقالنا كتير متجمعناش 👋'
 when 'inactive' then 'فاكر الطعم ده؟ 😋' when 'risk' then 'نكررها تاني؟ 👀' else 'إيه رأيك في المرة التانية؟ 😋' end,
 case when bucket='risk' and dish is not null then 'نفسك في '||dish||' من '||restaurant_name||'؟ افتح المنيو واختار'
 when bucket='vip_lost' then 'نرجع لأكلاتك المفضلة من '||restaurant_name||' ولا نجرّب حاجة جديدة؟'
 when bucket='lost' then 'لو محتار تاكل إيه، بص على منيو '||restaurant_name||' واختار اللي على بالك'
 when bucket='second' then 'تطلب نفس اختيارك من '||restaurant_name||' ولا تغيّر المرة دي؟'
 else 'إيه رأيك في أكلة من '||restaurant_name||' النهارده؟' end,shop
from eligible where not coalesce(quiet,false) or case when qs<qe then tm<qs or tm>=qe else tm>=qe and tm<qs end
$fn$;
revoke all on function now.winback_candidates_v1(timestamptz) from public,anon,authenticated;

create function now.winback_preview_v1() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') or auth.uid() is not null then
   perform now.assert_admin_permission('manage_finance');
 end if;
 with w as materialized (select * from now.winback_candidates_v1(now())),
 groups as (select segment,count(*) n,count(*) filter(where personal) tailored,
   (array_agg(title order by send_at,body))[1] title,(array_agg(body order by send_at,body))[1] body
   from w group by segment),
 slots as (select to_char(send_at at time zone 'Africa/Cairo','DD/MM HH24:MI') slot,count(*) n from w group by 1)
 select jsonb_build_object('total',(select count(*) from w),'groups',coalesce((select jsonb_agg(groups order by n desc) from groups),'[]'::jsonb),
 'slots',coalesce((select jsonb_agg(slots order by slot) from slots),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function now.winback_preview_v1() from public,anon;
grant execute on function now.winback_preview_v1() to authenticated;