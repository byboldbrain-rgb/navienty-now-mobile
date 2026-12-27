alter table now.products add column option_groups jsonb not null default '[]'
  check (jsonb_typeof(option_groups)='array');
alter table now.product_variants add column group_generated boolean not null default false,
  add column group_suspended boolean not null default false;

-- Use existing variant IDs for cart identity, authoritative pricing and receipts.
create function now.sync_option_groups() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
  g jsonb; opt jsonb; combo jsonb; choices jsonb; combos jsonb := '[{"ids":[],"names":[],"extra":0}]';
  seen text[] := '{}'; lo int; hi int; n int; cnt int; key_slug text;
begin
  if new.option_groups = '[]'::jsonb and (tg_op='INSERT' or old.option_groups='[]'::jsonb) then return new; end if;
  update now.product_variants set is_active=false where product_id=new.id and group_generated and is_active;
  if new.option_groups='[]'::jsonb then
    update now.product_variants set is_active=true,group_suspended=false where product_id=new.id and group_suspended;
    return new;
  end if;
  update now.product_variants set is_active=false,group_suspended=true
    where product_id=new.id and is_active and not group_generated;

  for g in select value from jsonb_array_elements(new.option_groups) loop
    n := jsonb_array_length(g->'options');
    lo := (g->>'min')::int;
    hi := (g->>'max')::int;
    if coalesce(g->>'type','') not in ('single','multiple') or nullif(btrim(g->>'title'),'') is null
       or jsonb_typeof(g->'title') <> 'string' or coalesce(n,0)<1
       or jsonb_typeof(g->'min') is distinct from 'number' or jsonb_typeof(g->'max') is distinct from 'number'
       or lo<0 or hi<1 or hi<lo or hi>n or (g->>'type'='single' and hi<>1) then
      raise exception 'Invalid option group: title, type, min, max or options';
    end if;
    if exists(select 1 from jsonb_each(g) x where x.key in ('hint','done','badge') and jsonb_typeof(x.value)<>'string') then
      raise exception 'Option group texts must be strings';
    end if;
    for opt in select value from jsonb_array_elements(g->'options') loop
      if coalesce(opt->>'id','') !~ '^[a-z][a-z0-9]{0,31}$' or (opt->>'id')=any(seen)
        or nullif(btrim(opt->>'label'),'') is null or jsonb_typeof(opt->'label')<>'string'
        or (opt ? 'tag' and jsonb_typeof(opt->'tag') <> 'string')
        or (opt ? 'extra' and (jsonb_typeof(opt->'extra') <> 'number' or (opt->>'extra')::numeric < 0
            or round((opt->>'extra')::numeric,2) <> (opt->>'extra')::numeric)) then
        raise exception 'Invalid or repeated option id, label, tag or extra';
      end if;
      seen := array_append(seen,opt->>'id');
    end loop;

    with recursive subsets(pos,ids,names,extra) as (
      values(0::bigint,'[]'::jsonb,'[]'::jsonb,0::numeric)
      union all
      select o.i, s.ids || (o.v->'id'), s.names || (o.v->'label'),
             s.extra + coalesce((o.v->>'extra')::numeric,0)
      from subsets s cross join lateral jsonb_array_elements(g->'options') with ordinality o(v,i)
      where o.i>s.pos and jsonb_array_length(s.ids)<hi and n-o.i+jsonb_array_length(s.ids)+1>=lo
    )
    select jsonb_agg(to_jsonb(a)) into choices from (
      select ids,names,extra from subsets where jsonb_array_length(ids)>=lo limit 513
    ) a;
    cnt := jsonb_array_length(combos)*jsonb_array_length(choices);
    if cnt>512 then raise exception 'More than 512 valid combinations for this product'; end if;
    select jsonb_agg(jsonb_build_object('ids',(a->'ids')||(b->'ids'),'names',(a->'names')||(b->'names'),
      'extra',(a->>'extra')::numeric+(b->>'extra')::numeric)) into combos
      from jsonb_array_elements(combos) a cross join jsonb_array_elements(choices) b;
  end loop;

  for combo in select value from jsonb_array_elements(combos) loop
    select 'opts-' || coalesce(string_agg(value,'-' order by value collate "C"),'0') into key_slug
      from jsonb_array_elements_text(combo->'ids');
    if length(key_slug)>1500 then raise exception 'Option key too long'; end if;
    insert into now.product_variants(product_id,slug,name_ar,price,compare_at_price,group_generated)
    values(new.id,key_slug,coalesce((select string_agg(value,' + ') from jsonb_array_elements_text(combo->'names')),'بدون إضافات'),
      new.base_price+(combo->>'extra')::numeric,new.compare_at_price+(combo->>'extra')::numeric,true)
    on conflict(product_id,slug) do update set name_ar=excluded.name_ar,price=excluded.price,
      compare_at_price=excluded.compare_at_price,is_active=true,is_available=true
      where now.product_variants.group_generated;
    if not found then raise exception 'Reserved option slug already in use'; end if;
  end loop;
  return new;
end $fn$;
revoke all on function now.sync_option_groups() from public,anon,authenticated;
create trigger sync_option_groups after insert or update of option_groups,base_price,compare_at_price
on now.products for each row execute function now.sync_option_groups();

do $patch$
declare
  src text := pg_get_functiondef('now.get_store_catalog(uuid,uuid)'::regprocedure);
  cards text := pg_get_functiondef('now.restaurant_card_groups(uuid,uuid)'::regprocedure);
begin
  if position('''variant_title_ar'', ' in src)=0 or position('choice.variant_id,' in cards)=0
    or position('''variantId'',m.variant_id,' in cards)=0 then raise exception 'Unexpected catalog projection'; end if;
  execute replace(src,'''variant_title_ar'', ','''option_groups'', p.option_groups, ''variant_title_ar'', ');
  execute replace(replace(cards,'choice.variant_id,','choice.variant_id, jsonb_array_length(p.option_groups)>0 as grouped_options,'),
      '''variantId'',m.variant_id,','''variantId'',m.variant_id,''groupedOptions'',m.grouped_options,');
end $patch$;
