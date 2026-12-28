begin;
do $check$
declare d integer; report jsonb; amount numeric; n int;
 u uuid:=gen_random_uuid(); a uuid; b uuid; r jsonb; prior jsonb;
begin
 foreach d in array array[1,7,30] loop
  report:=now.restaurant_performance_v1(d);
  select count(*),coalesce(sum(o.total_amount),0) into n,amount from now.orders o join now.stores s on s.id=o.store_id
  join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
  where o.status='delivered' and o.created_at>=((now() at time zone 'Africa/Cairo')::date-(d-1))::timestamp at time zone 'Africa/Cairo' and o.created_at<now();
  if (select sum((x->'current'->>'sales')::numeric) from jsonb_array_elements(report)x)<>amount or
    (select sum((x->'current'->>'delivered')::int) from jsonb_array_elements(report)x)<>n then raise exception 'sales mismatch';end if;
  if exists(select from jsonb_array_elements(report)x where (x->'current'->>'buyers')::int>(x->'current'->>'visitors')::int) then raise exception 'invalid conversion'; end if;
 end loop;
 if has_function_privilege('anon','now.restaurant_performance_v1(integer)','execute') then raise exception 'unexpected grant';end if;
 a:=(report->0->>'id')::uuid; b:=(report->1->>'id')::uuid;
 if a is null or b is null then raise exception 'need two stores';end if;
 if now.checked_store_totals_v1(jsonb_build_object(a,150),100) is not null then raise exception 'invalid snapshot accepted';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'is_anonymous',true)::text,true);
 perform now.record_journey_v1(jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sid',gen_random_uuid(),'kind','cart','screen','cart','platform','ios','amount',150,'store_totals',jsonb_build_object(a,100,b,50))));
 update now.journey_log set ts=ts-interval '40 minutes' where visitor=u;
 perform set_config('request.jwt.claims','{}',true);
 r:=now.restaurant_performance_v1(30);
 for d in 0..1 loop
  if (r->d->'current'->>'lost')::numeric-coalesce((report->d->'current'->>'lost')::numeric,0) is distinct from (case when d=0 then 100 else 50 end)::numeric then raise exception 'split mismatch';end if;
 end loop;
end $check$;
rollback;
