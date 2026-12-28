alter table now.stores
  add column exclusive_label_ar text check (char_length(exclusive_label_ar) <= 60),
  add column discount_label_ar text default 'خصم حتى {percent}٪' check (char_length(discount_label_ar) <= 70),
  add column minimum_label_ar text default 'الحد الأدنى' check (char_length(minimum_label_ar) <= 40);
alter table now.store_service_areas
  add column distance_km numeric(7,2) check (distance_km >= 0 and distance_km < 100000);
comment on column now.stores.discount_label_ar is 'Shown for active discounts only. {percent} is calculated from menu prices. NULL hides badge.';
comment on column now.store_service_areas.distance_km is 'Restaurant distance to the service area in km when coordinates are unavailable.';
do $migration$
declare
  original text := pg_get_functiondef('now.get_store_catalog(uuid,uuid)'::regprocedure);
  needle text := $needle$'rating_avg', s.rating_avg,$needle$;
begin
  if strpos(original,needle)=0 then raise exception 'Unexpected store catalog definition'; end if;
  execute replace(original,needle,needle || $fields$
      'rating_count', s.rating_count,
      'restaurant_header', case when sc.slug = 'restaurants' then jsonb_build_object(
        'minimum', coalesce(ssa.minimum_order_amount,sa.default_minimum_order_amount,0),
        'minimumLabel', nullif(btrim(s.minimum_label_ar),''),
        'distanceKm', ssa.distance_km,
        'exclusiveLabel', nullif(btrim(s.exclusive_label_ar),''),
        'discountLabel', nullif(btrim(s.discount_label_ar),'')
      ) end,$fields$);
end $migration$;
