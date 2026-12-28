alter table now.journey_log add column store_totals jsonb;
-- Accept only bounded UUID-to-amount maps matching the measured cart total.
create function now.checked_store_totals_v1(m jsonb,total numeric) returns jsonb
language plpgsql immutable strict set search_path='' as $$
declare n int; valid boolean; subtotal numeric;
begin
 if jsonb_typeof(m)<>'object' or pg_column_size(m)>2048 then return null; end if;
 select count(*),bool_and(key ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and jsonb_typeof(value)='number'
   and case when jsonb_typeof(value)='number' then value::numeric between 0 and 9999999 else false end),
   sum(case when jsonb_typeof(value)='number' then value::numeric end)
 into n,valid,subtotal from jsonb_each(m);
 if n between 1 and 12 and valid and abs(subtotal-total)<=0.07 then return m;end if;
 return null;
end $$;
revoke all on function now.checked_store_totals_v1(jsonb,numeric) from public,anon,authenticated;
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
 insert into now.journey_log(id,visitor,sid,kind,screen,store_id,product_id,cart_value,startup_ms,guest,platform,insight_value,insight_label,store_totals)
 select e.id,u,e.sid,e.kind,e.screen,e.store_id,e.product_id,
   case when e.kind in ('add','cart','basket','checkout') then least(9999999,greatest(e.amount,0)) end,
   case when e.kind='open' and e.startup_ms between 0 and 120000 then e.startup_ms end,
   coalesce((auth.jwt()->>'is_anonymous')::boolean,false),e.platform,
   case when e.kind in ('frame','ready','dwell') and e.amount between 0 and 120000 then round(e.amount)
        when e.kind in ('quote','lookup') and e.amount between 0 and 100000 then round(e.amount,2) end,
   case when e.kind='page' and e.detail in ('home','restaurants','mart','books','care','other','store','product','cart','checkout','tracking','search','request','account','login','signup','notification-settings','journey-dashboard','location-picker','orders','promo') then e.detail
        when e.kind='feedback' and e.detail in ('delivery','total','time','payment','later','other') then e.detail
        when e.kind='lookup' and e.detail ~ '^[a-zء-غف-ي ]{2,36}$' then trim(e.detail) end,
   case when e.kind in ('basket','cart','checkout') then now.checked_store_totals_v1(e.store_totals,e.amount) end
 from jsonb_to_recordset(p_events) as e(id uuid,sid uuid,kind text,screen text,store_id uuid,product_id uuid,amount numeric,startup_ms int,platform text,detail text,store_totals jsonb)
 where e.kind in ('open','screen','pulse','away','store','product','add','basket','cart','checkout','attempt','failure','sent','quote','feedback','lookup','frame','ready','slow','dwell','page','repeat_tap')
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
create function now.restaurant_performance_v1(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path='' set jit=off as $$
declare result jsonb; local_now timestamp:=now() at time zone 'Africa/Cairo'; start_day date; shift_days int;
begin
 if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') or auth.uid() is not null then
   perform now.assert_admin_permission('manage_finance');
 end if;
 if p_days is null or p_days not in (1,7,30) then raise exception 'invalid_period'; end if;
 start_day:=local_now::date-(p_days-1);
 shift_days:=case when p_days=30 then 30 else 7 end;
 with periods as (
   select i,(start_day-i*shift_days)::timestamp at time zone 'Africa/Cairo' lo,
     (local_now-i*shift_days*interval '1 day') at time zone 'Africa/Cairo' hi
   from generate_series(0,1) i
 ), shops as materialized (
   select s.id,s.name_ar,s.is_active,s.average_preparation_minutes estimate from now.stores s
   join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
 ), events as materialized (
   select p.i,p.hi,e.id,e.visitor,e.sid,e.ts,e.kind,e.store_id,e.product_id,e.cart_value
   from periods p join now.journey_resolved e on e.ts>=p.lo and e.ts<p.hi
 ), orders as materialized (
   select p.i,o.id,o.user_id,o.store_id,o.created_at,o.status,o.total_amount,
     case when o.out_for_delivery_at>o.preparing_at then extract(epoch from o.out_for_delivery_at-o.preparing_at)/60 end minutes
   from periods p join now.orders o on o.created_at>=p.lo and o.created_at<p.hi
   join shops s on s.id=o.store_id where o.status not in ('cancelled','awaiting_whatsapp_send')
 ), sales as (
   select i,store_id,count(*) delivered,sum(total_amount) sales,round(avg(total_amount),2) avg_ticket,
   round(avg(minutes),1) dispatch_min,count(minutes) timed from orders where status='delivered' group by 1,2
 ), visits as (
   select i,store_id,visitor,ts first_seen from events where kind='store'
 ), traffic as (
   select v.i,v.store_id,count(distinct v.visitor) visitors,count(distinct o.user_id) buyers
   from visits v left join orders o on o.i=v.i and o.store_id=v.store_id
     and o.user_id=v.visitor and o.created_at>=v.first_seen and o.created_at<v.first_seen+interval '24 hours'
   group by 1,2
 ), last_cart as (
   select distinct on(i,visitor) i,visitor,id,hi,ts,cart_value from events
   where cart_value is not null and kind in ('basket','cart','checkout') order by i,visitor,ts desc,id desc
 ), carts as (
   select c.*,m.key::uuid store_id,m.value::numeric amount from last_cart c join now.journey_log raw using(id)
   cross join lateral jsonb_each_text(raw.store_totals) m
   where c.cart_value>0 and m.value::numeric>0
 ), cart_stats as (
   select c.i,c.store_id,count(*) samples,count(*) filter(where abandoned) abandoned,
     coalesce(sum(amount) filter(where abandoned),0) lost from (
     select x.*,not exists(select from events e where e.i=x.i and e.visitor=x.visitor
       and (e.ts>x.hi-interval '30 minutes'))
       and not exists(select from orders o where o.i=x.i and o.user_id=x.visitor and o.store_id=x.store_id and o.created_at>=x.ts) abandoned
     from carts x
   ) c group by 1,2
 ), viewed as (
   select p.store_id,p.id,p.name_ar name,count(distinct e.visitor) n from events e join now.products p on p.id=e.product_id
   where e.i=0 and e.kind='product' group by 1,2,3
 ), sold as (
   select o.store_id,l.product_id,max(l.product_name_ar_snapshot) name,sum(l.quantity) n
   from orders o join now.order_items l on l.order_id=o.id where o.i=0 and o.status='delivered'
   group by 1,2,case when l.product_id is null then l.product_name_ar_snapshot end
 ), metrics as (
   select p.i,s.id,s.name_ar,s.is_active,s.estimate,coalesce(a.delivered,0) delivered,coalesce(a.sales,0) sales,
    a.avg_ticket,a.dispatch_min,a.timed,coalesce(v.visitors,0) visitors,coalesce(v.buyers,0) buyers,
    round(100.0*v.buyers/nullif(v.visitors,0),1) conversion,c.samples,c.abandoned,c.lost
   from periods p cross join shops s left join sales a on a.i=p.i and a.store_id=s.id
   left join traffic v on v.i=p.i and v.store_id=s.id left join cart_stats c on c.i=p.i and c.store_id=s.id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name_ar,'estimate',m.estimate,
   'current',to_jsonb(m)-array['i','id','name_ar','is_active','estimate'],
   'previous',to_jsonb(b)-array['i','id','name_ar','is_active','estimate'],
   'viewed',(select jsonb_agg(t) from (select name,n from viewed where store_id=m.id order by n desc,name limit 5)t),
   'sold',(select jsonb_agg(t) from (select name,n from sold where store_id=m.id order by n desc,name limit 5)t)
 ) order by m.sales desc,m.name_ar),'[]'::jsonb) into result
 from metrics m join metrics b on b.id=m.id and b.i=1 where m.i=0 and
 (m.is_active or m.delivered+b.delivered+m.visitors+b.visitors>0 or m.samples is not null or b.samples is not null);
 return result;
end $$;
revoke all on function now.restaurant_performance_v1(integer) from public,anon;
grant execute on function now.restaurant_performance_v1(integer) to authenticated;
