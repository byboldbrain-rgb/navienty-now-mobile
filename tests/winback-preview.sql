-- Read-only checks for the administrator preview.
do $test$
declare r jsonb:=now.winback_preview_v1(); n int;
begin
 select count(distinct customer) into n from now.winback_candidates_v1(now());
 if n<>(r->>'total')::int or n<>(select coalesce(sum((g->>'n')::int),0) from jsonb_array_elements(r->'slots') g)
 or n<>(select coalesce(sum((g->>'n')::int),0) from jsonb_array_elements(r->'groups') g)
 then raise exception 'duplicate or missing audience'; end if;
 if exists(select from now.winback_candidates_v1(now()) w where w.send_at<now()+interval '10 minutes'
 or w.segment is null or w.body is null or w.title is null or w.store_id is null
 or (w.send_at at time zone 'Africa/Cairo')::time not between time '12:00' and time '22:00'
 or exists(select from now.customer_notification_preferences p where p.user_id=w.customer and (not p.offers_enabled or p.marketing_opted_out_at is not null)))
 then raise exception 'invalid candidate';end if;
 if exists(select from now.winback_candidates_v1(now()) group by send_at
   having count(*)>15 or extract(minute from send_at at time zone 'Africa/Cairo') not in (0,30))
 then raise exception 'slot limit'; end if;
 if exists(select from now.winback_candidates_v1(now()) w where
   (now.get_store_open_status(w.store_id,w.send_at)->>'is_open_now')::boolean is not true)
 then raise exception 'closed restaurant'; end if;
 if has_function_privilege('authenticated','now.winback_candidates_v1(timestamptz)','execute')
 or has_function_privilege('anon','now.winback_preview_v1()','execute') then raise exception 'access';end if;
end $test$;