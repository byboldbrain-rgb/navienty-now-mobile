do $test$
declare r jsonb; n integer;
begin
 foreach n in array array[1,7,30] loop
 r:=now.journey_dashboard_v1(n);
 if not (r ?& array['priceChanges','comparisons','spending','basketBands','fees','gaps']) then raise exception 'missing panel'; end if;
 if exists(select from jsonb_array_elements(nullif(r->'basketBands','null')) x where (x->>'buyers')::int+(x->>'abandoned')::int>(x->>'n')::int)
 or exists(select from jsonb_array_elements(nullif(r->'fees','null')) x where (x->>'delivery_reason')::int>(x->>'abandoned')::int)
 then raise exception 'invalid denominator';end if;
 if (select coalesce(sum((x->>'orders')::int),0) from jsonb_array_elements(nullif(r->'spending','null')) x where x->>'segment' in ('first','repeat','vip'))<>(r->>'delivered')::int then raise exception 'double counted delivered orders'; end if;
 end loop;
 if has_table_privilege('authenticated','now.catalog_price_changes','select') or has_table_privilege('anon','now.catalog_price_changes','insert') then raise exception 'access';end if;
end $test$;