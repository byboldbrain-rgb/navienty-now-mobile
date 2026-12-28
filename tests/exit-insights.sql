begin;
do $test$
declare
  r jsonb; baseline jsonb; v uuid; sid uuid; d int; kinds text[]; batch jsonb; k text;
  expected text; a numeric; b numeric;
begin
  for d in 1..6 loop
    kinds:=case d when 1 then array['cart','quote','minimum_blocked','failure','feedback']
      when 2 then array['cart','quote','minimum_blocked']
      when 3 then array['cart','minimum_blocked','minimum_clear','checkout']
      when 4 then array['cart','checkout','failure']
      when 5 then array['cart','quote','basket']
      else array['closed_store'] end;
    expected:=(array['price','blocked','checkout','failed','unknown','closed_tap'])[d];
    baseline:=now.journey_dashboard_v1(7);
    v:=gen_random_uuid();sid:=gen_random_uuid();batch:='[]';
    foreach k in array kinds loop
      batch:=batch||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sid',sid,'kind',k,
       'screen','cart','platform','ios','amount',case k when 'cart' then 123 when 'checkout' then 123 when 'quote' then 25 when 'basket' then 0 end,'detail','price'));
    end loop;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'is_anonymous',true)::text,true);
    perform now.record_journey_v1(batch);
    update now.journey_log set ts=ts-interval '40 minutes' where visitor=v;
    perform set_config('request.jwt.claims','{}',true);
    r:=now.journey_dashboard_v1(7);
    if d<=4 then
      select coalesce(sum((x->>'amount')::numeric),0) into a from jsonb_array_elements(nullif(baseline#>'{lossInsights,groups}','null')) x where x->>'code'=expected;
      select coalesce(sum((x->>'amount')::numeric),0) into b from jsonb_array_elements(nullif(r#>'{lossInsights,groups}','null')) x where x->>'code'=expected and (x->>'reported')::boolean=(d=1);
      if b-a<>123 then raise exception 'bad attribution %',expected;end if;
    elsif r->'lost'<>baseline->'lost' then raise exception 'unexpected loss';end if;
    if d=6 and not exists(select from jsonb_array_elements(nullif(r#>'{lossInsights,browse}','null')) x where x->>'code'=expected) then raise exception 'missing browse signal';end if;
  end loop;
  foreach d in array array[1,7,30] loop
    r:=now.journey_dashboard_v1(d);
    select coalesce(sum((x->>'amount')::numeric),0),coalesce(sum((x->>'carts')::numeric),0) into a,b
      from jsonb_array_elements(nullif(r#>'{lossInsights,groups}','null')) x;
    if a<>(r->>'lost')::numeric or b<>(r->>'abandoned')::numeric then raise exception 'totals mismatch';end if;
  end loop;
end $test$;
rollback;
