-- Match the precedence used by now.create_whatsapp_order for each store.
create function now.list_cart_minimums(p_service_area_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(sa.store_id::text,
    coalesce(sa.minimum_order_amount, a.default_minimum_order_amount, 0)), '{}'::jsonb)
  from now.service_areas a
  join now.store_service_areas sa on sa.service_area_id=a.id and sa.is_available
  join now.stores s on s.id=sa.store_id and s.is_active
  join now.store_categories c on c.id=s.category_id and c.is_active
  where a.is_active and a.id=coalesce(p_service_area_id,
    (select default_service_area_id from now.app_settings where singleton))
$$;
revoke all on function now.list_cart_minimums(uuid) from public;
grant execute on function now.list_cart_minimums(uuid) to anon, authenticated, service_role;
