alter table now.products add column if not exists variant_title_ar text default 'اختر الحجم';

-- Extend the live catalog projection without replacing other catalog updates.
do $migration$
declare
  definition text := pg_get_functiondef('now.get_store_catalog(uuid,uuid)'::regprocedure);
  marker text := '''unit_label_ar'',';
begin
  if position('p.variant_title_ar' in definition) = 0 then
    if array_length(string_to_array(definition, marker), 1) <> 2 then
      raise exception 'Expected a single product projection in get_store_catalog';
    end if;
    execute replace(definition, marker,
      '''variant_title_ar'', coalesce(nullif(btrim(p.variant_title_ar), ''''), ''اختر الحجم''), ' || marker);
  end if;
end $migration$;
