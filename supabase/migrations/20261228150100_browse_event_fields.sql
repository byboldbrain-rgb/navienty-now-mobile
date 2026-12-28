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
 from jsonb_to_recordset(p_events) as e(id uuid,sid uuid,kind text,screen text,store_id uuid,product_id uuid,amount numeric,startup_ms int,platform text,detail text,store_totals jsonb,browse_area uuid)
 where e.kind in ('menu_visit','menu_miss','closed_store','minimum_blocked','minimum_clear','open','screen','pulse','away','store','product','add','basket','cart','checkout','attempt','failure','sent','quote','feedback','lookup','frame','ready','slow','dwell','page','repeat_tap')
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
