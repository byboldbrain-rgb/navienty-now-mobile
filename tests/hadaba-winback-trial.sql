do $test$
begin
 if exists(select from now.wb_20261228 where arm='control' and now.wb_check_20261228(key_id,due)='ok') then raise exception 'control leak';end if;
 if exists(select from now.wb_20261228 where now.wb_check_20261228(key_id,due+interval '11 minutes')='ok') then raise exception 'stale';end if;
 if exists(select from now.wb_20261228 where arm='send' group by due having count(*)>15) then raise exception 'cap';end if;
 if jsonb_array_length(now.wb_report_20261228()->'days')<>14 then raise exception 'report';end if;
 if has_function_privilege('authenticated','now.wb_run_20261228()','execute') or has_function_privilege('anon','now.wb_report_20261228()','execute') then raise exception 'access'; end if;
end $test$;