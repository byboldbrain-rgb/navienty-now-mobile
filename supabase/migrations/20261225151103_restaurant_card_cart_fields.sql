create or replace function now.restaurant_card_groups(p_card_id uuid, p_area_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$

  with eligible as materialized (
    select (s->>'id')::uuid id, s as info, ord
    from jsonb_array_elements(now.list_stores(p_area_id,'restaurants')) with ordinality as listed(s,ord)
    where (s->>'is_manually_closed')::boolean is false
  ), matches as (
    select p.id, p.store_id, p.name_ar, p.image_url, p.icon, p.description_ar, p.is_age_restricted, choice.variant_id,
      choice.amount, choice.original, choice.variant_name,
      row_number() over (partition by p.store_id order by (p.image_url is null),p.sort_order,p.id) as position
    from now.restaurant_cards c
    cross join eligible e
    join now.products p on p.store_id=e.id and p.is_active and p.is_available
    join now.catalog_categories cc on cc.id=p.catalog_category_id and cc.store_id=e.id and cc.is_active
    join lateral (
      select a.amount, a.original, v.id variant_id, v.name_ar::text variant_name
      from (values(1)) seed(n)
      left join now.product_variants v on v.product_id=p.id and v.is_active
      cross join lateral (
        select case when v.id is null then p.base_price else v.price end amount,
               case when v.id is null then p.compare_at_price else v.compare_at_price end original
      ) a
      where (v.id is null or v.is_available) and a.amount > 0
        and (c.min_price is null or a.amount >= c.min_price)
        and (c.max_price_exclusive is null or a.amount < c.max_price_exclusive)
        and (not c.discounted_only or a.original > a.amount)
      order by a.amount, v.id limit 1
    ) choice on true
    where c.id=p_card_id and c.is_active
      and (c.name_contains is null or strpos(lower(p.name_ar),lower(trim(c.name_contains)))>0)
      and (not c.meals_only or (
        cc.name_ar !~ 'إضاف|اضاف|مشروب|قهوة|عصائر|عصير|ميلك شيك|كوكتيل|فراب|سمو[ثذز]|شاي|صودا|^(ال)?صوص|ديبينج|آيس (ماتشا|كوفي|شوكلت)'
        and p.name_ar !~ '^(إضافة|اضافة|صوص |مياه |بيبسي|كوكاكولا|سبرايت|فانتا)'
      ))
  ), grouped as (
    select m.store_id, jsonb_agg(jsonb_build_object(
      'id',m.id,'title',m.name_ar,'image',m.image_url,'variant',m.variant_name,'variantId',m.variant_id,
      'description',m.description_ar,'icon',m.icon,'ageRestricted',m.is_age_restricted,
      'price',m.amount,'original',case when m.original>m.amount then m.original end
    ) order by m.position) meals
    from matches m group by m.store_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'name',e.info->>'name_ar','logo',e.info->>'logo_url',
    'rating',e.info->'rating_avg','reviews',e.info->'rating_count',
    'icon',e.info->>'icon','minimumOrder',e.info->'minimum_order_amount',
    'fee',e.info->'delivery_fee','time',coalesce(nullif(e.info->>'delivery_time_label_ar',''),
      (e.info->>'estimated_delivery_minutes') || ' دقيقة'),
    'cuisines',coalesce((select jsonb_agg(distinct rc.name_ar)
      from now.store_restaurant_cuisines link
      join now.restaurant_cuisines rc on rc.id=link.cuisine_id
      where link.store_id=e.id and link.is_active and rc.is_active),'[]'::jsonb),
    'meals',g.meals
  ) order by e.ord),'[]'::jsonb)
  from eligible e join grouped g on g.store_id=e.id
$$;
revoke all on function now.restaurant_card_groups(uuid,uuid) from public;
grant execute on function now.restaurant_card_groups(uuid,uuid) to anon, authenticated, service_role;
