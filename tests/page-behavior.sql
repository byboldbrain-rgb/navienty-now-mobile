-- Synthetic session, rolled back even after successful assertions.
begin;
do $qa$
declare u uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); j jsonb; p jsonb;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'is_anonymous',true)::text,true);
 perform now.record_journey_v1((select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'sid',s,'kind',k,'screen',scr,'platform','ios','detail',d,'amount',a) order by i)
 from (values(1,'page','home','/private',null::int),(2,'dwell','home',null,1500),
 (3,'page','restaurants','home',null),(4,'frame','restaurants',null,80),(5,'slow','restaurants',null,null),
 (6,'ready','restaurants',null,2200),(7,'repeat_tap','restaurants',null,null),(8,'dwell','restaurants',null,3500)) x(i,k,scr,d,a)));
 if (select count(*) from now.journey_log where visitor=u)<>8 or exists(select from now.journey_log where visitor=u and (insight_label='/private' or cart_value is not null)) then raise exception 'bad event mapping';end if;
 update now.journey_log set ts=ts-interval '35 minutes' where visitor=u;
 perform set_config('request.jwt.claims','{}',true);
 j:=now.journey_dashboard_v1(7);
 select x into p from jsonb_array_elements(j->'pageStats') x where x->>'screen'='restaurants';
 if p is null or (p->>'bursts')::int<1 or (p->>'exits')::int<1 or (p->>'slow')::int<1 or (p->>'samples')::int<1 then raise exception 'missing metrics';end if;
 if not exists(select from jsonb_array_elements(j->'paths') x where x->>'origin'='home' and x->>'destination'='restaurants') then raise exception 'path';end if;
end $qa$;
rollback;