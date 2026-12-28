do $qa$
declare u uuid:=gen_random_uuid(); v jsonb:=now.winback_preview_v1();
begin
 if (select count(distinct headline) from now.winback_messages_v1())<>100 or
 (select count(distinct copy) from now.winback_messages_v1())<>100 or
 (select count(*) from jsonb_each(v->'library') where jsonb_array_length(value)=20)<>5
 then raise exception 'copy bank';end if;
 if (select count(distinct now.winback_variant_v1(u,timestamptz '2026-12-28 12:00+02'+i*interval '7 days')) from generate_series(0,19) i)<>20 then raise exception 'rotation'; end if;
 if exists(select from now.winback_candidates_v1(now()) where body ~ '[@#]' or length(body)>140 or length(title)>45 or body is null) then raise exception 'rendering';end if;
end $qa$;