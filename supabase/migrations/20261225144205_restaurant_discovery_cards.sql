create table now.restaurant_cards (
  id uuid primary key default gen_random_uuid(),
  title_ar text not null check (length(trim(title_ar)) between 1 and 80),
  image_url text check (image_url like 'https://%'),
  show_title boolean not null default true,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  min_price numeric(12,2) check (min_price >= 0),
  max_price_exclusive numeric(12,2) check (max_price_exclusive > 0),
  discounted_only boolean not null default false,
  name_contains text,
  meals_only boolean not null default true,
  check (min_price < max_price_exclusive)
);
alter table now.restaurant_cards enable row level security;
revoke all on now.restaurant_cards from public, anon, authenticated;
grant select on now.restaurant_cards to anon, authenticated;
grant all on now.restaurant_cards to service_role;
create policy active_restaurant_cards on now.restaurant_cards for select
  to anon, authenticated using (is_active);

insert into now.restaurant_cards (title_ar,image_url,max_price_exclusive,sort_order)
values ('أقل من 120 ج','https://bazookaegy.com/public/uploads/meals/s_1738171934559242.jpg',120,10);

create function now.restaurant_card_meals(p_card_id uuid, p_area_id uuid default null, p_offset integer default 0)
returns table(product_id uuid, store_id uuid, restaurant text, title text, image_url text,
  price numeric, variant_name text)
language sql stable security definer set search_path = '' as $$
  with eligible as materialized (
    select (s->>'id')::uuid id, s->>'name_ar' restaurant
    from jsonb_array_elements(now.list_stores(p_area_id,'restaurants')) s
    where (s->>'is_manually_closed')::boolean is false
  ), matches as (
    select p.id, p.store_id, e.restaurant, p.name_ar, p.image_url,
      choice.amount, choice.variant_name,
      row_number() over (partition by p.store_id order by (p.image_url is null),p.sort_order,p.id) as position
    from now.restaurant_cards c
    cross join eligible e
    join now.products p on p.store_id=e.id and p.is_active and p.is_available
    join now.catalog_categories cc on cc.id=p.catalog_category_id and cc.store_id=e.id and cc.is_active
    join lateral (
      select a.amount, v.name_ar::text variant_name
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
  )
  select m.id,m.store_id,m.restaurant,m.name_ar::text,m.image_url::text,m.amount::numeric,m.variant_name
  from matches m order by m.position,m.store_id,m.id
  limit 30 offset greatest(0,coalesce(p_offset,0))
$$;
revoke all on function now.restaurant_card_meals(uuid,uuid,integer) from public;
grant execute on function now.restaurant_card_meals(uuid,uuid,integer) to anon, authenticated, service_role;
