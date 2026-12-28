do $migration$
declare
  src text := pg_get_functiondef('now.list_stores(uuid,text)'::regprocedure);
  marker text := $m$'rating_count', s.rating_count,$m$;
begin
  if strpos(src,marker)=0 or strpos(src,'end as pct')=0 or strpos(src,'''percent'', max(pct)')=0 then
    raise exception 'Unknown list_stores format';
  end if;
  src := replace(src,marker,marker || $extra$
        'exclusive_label_ar', nullif(btrim(s.exclusive_label_ar),''),
        'discount_label_ar', nullif(btrim(s.discount_label_ar),''),$extra$);
  -- Keep the existing rounded percentage for legacy clients.
  src := replace(src,'end as pct', $pct$end as pct,
            case when prices.price > 0 and prices.original > prices.price
              then floor(100 * (prices.original - prices.price) / prices.original)::int
              else 0 end as display_pct$pct$);
  execute replace(src,'''percent'', max(pct)', '''percent'', max(pct), ''displayPercent'', max(display_pct)');
end $migration$;
