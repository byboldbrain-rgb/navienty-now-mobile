-- Extend the existing store response without changing visibility or ordering.
CREATE OR REPLACE FUNCTION now.list_stores(p_service_area_id uuid DEFAULT NULL::uuid, p_category_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'now', 'pg_temp'
AS $function$
declare
  v_service_area_id uuid;
  v_result jsonb;
begin
  v_service_area_id := p_service_area_id;

  if v_service_area_id is null then
    select default_service_area_id
    into v_service_area_id
    from now.app_settings
    where singleton = true;
  end if;

  if v_service_area_id is null then
    raise exception using
      errcode = '22023',
      message = 'service_area_required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'category_id', sc.id,
        'category_slug', sc.slug,
        'category_name_ar', sc.name_ar,
        'category_subtitle_ar', sc.subtitle_ar,
        'slug', s.slug,
        'name_ar', s.name_ar,
        'name_en', s.name_en,
        'short_description_ar', s.short_description_ar,
        'short_description_en', s.short_description_en,
        'icon', s.icon,
        'logo_url', s.logo_url,
        'cover_image_url', s.cover_image_url,
        'rating_avg', s.rating_avg,
        'rating_count', s.rating_count,
        'delivery_time_label_ar', s.delivery_time_label_ar,
        'is_featured', s.is_featured,
        'menu_discount', case when sc.slug = 'restaurants' then (
        select case when max(pct) > 0 then
          jsonb_build_object('percent', max(pct), 'uniform', min(pct) = max(pct))
        end
        from (
          select case
              when prices.price >= 0 and prices.original > prices.price then
                least(case when prices.price = 0 then 100 else 99 end, round(100 * (prices.original - prices.price) / prices.original))::int
              else 0
            end as pct
          from now.products p
          join now.catalog_categories cc on cc.id = p.catalog_category_id and cc.is_active
          left join now.product_variants v on v.product_id = p.id and v.is_active
          cross join lateral (
            select case when v.id is null then p.base_price else v.price end as price,
                   case when v.id is null then p.compare_at_price else v.compare_at_price end as original
          ) prices
          where p.store_id = s.id and p.is_active and p.is_available
            and (v.id is null or v.is_available)
        ) menu_prices
      ) end,
        'is_manually_closed',
          coalesce(
            (now.get_store_open_status(s.id, now()) ->> 'is_closed')::boolean,
            s.is_manually_closed
          ) or not now.service_area_accepts_orders_at(v_service_area_id, now()),
        'is_manual_override_closed', s.is_manually_closed,
        'manual_closed_note_ar', s.manual_closed_note_ar,
        'delivery_fee', ssa.delivery_fee,
        'minimum_order_amount', ssa.minimum_order_amount,
        'estimated_delivery_minutes', ssa.estimated_delivery_minutes
      )
      order by
        s.is_featured desc,
        s.sort_order,
        s.name_ar
    ),
    '[]'::jsonb
  )
  into v_result
  from now.stores as s
  join now.store_categories as sc
    on sc.id = s.category_id
  join now.store_service_areas as ssa
    on ssa.store_id = s.id
  where
    ssa.service_area_id = v_service_area_id
    and ssa.is_available = true
    and s.is_active = true
    and sc.is_active = true
    and (
      p_category_slug is null
      or sc.slug = p_category_slug
    );

  return v_result;
end;
$function$
;
