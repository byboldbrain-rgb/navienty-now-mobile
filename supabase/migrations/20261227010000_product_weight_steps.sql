alter table now.products add column quantity_step_grams integer
  check (quantity_step_grams between 1 and 1000000);
comment on column now.products.quantity_step_grams is
  'Grams per sale unit. NULL for pieces. Product and variant prices are per one step.';

update now.products set quantity_step_grams = 1000 where unit_label_ar = 'كيلو';

-- One shared lookup also covers search and promotional cards with partial product data.
create function now.product_weight_steps() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(id::text, quantity_step_grams), '{}'::jsonb)
  from now.products where is_active and quantity_step_grams is not null;
$$;
revoke all on function now.product_weight_steps() from public;
grant execute on function now.product_weight_steps() to anon, authenticated;

-- Keep the unit in historical receipts even if the catalog changes later.
create function now.snapshot_product_weight_step() returns trigger
language plpgsql security definer set search_path = '' as $$
declare grams integer;
begin
  select quantity_step_grams into grams from now.products where id = new.product_id;
  if grams is not null then
    new.product_name_ar_snapshot := new.product_name_ar_snapshot || ' (' ||
      case when grams < 1000 then grams::text || ' جم'
           else trim_scale(grams::numeric / 1000)::text || ' كجم' end || ')';
  end if;
  return new;
end $$;
revoke all on function now.snapshot_product_weight_step() from public, anon, authenticated;
create trigger snapshot_product_weight_step before insert on now.order_items
for each row when (new.product_id is not null) execute function now.snapshot_product_weight_step();
