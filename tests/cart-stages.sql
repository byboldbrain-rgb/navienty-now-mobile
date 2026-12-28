-- Run after migration. Isolated temp tables, no real outbox writes or webhooks.
begin;
set local jit=off;
do $fixture$
declare tab text; fn text;
begin
 foreach tab in array array['journey_log','products','stores','store_categories','customer_notification_preferences',
 'customer_push_subscriptions','customer_notification_outbox','orders'] loop
   execute format('create temp table %I as select * from now.%I with no data',tab,tab);
 end loop;
 create temp view journey_resolved as select * from pg_temp.journey_log;
 create unique index on pg_temp.customer_notification_outbox(resource_type,resource_id,event_key);
 alter table pg_temp.customer_notification_outbox alter column id set default gen_random_uuid(),
 alter column created_at set default timestamptz '2026-12-28 16:00+02';
 foreach fn in array array['cart_stages_v2','guard_cart_claim','queue_cart_reminders'] loop
   execute replace(replace(pg_get_functiondef((select oid from pg_proc where pronamespace='now'::regnamespace and proname=fn)),
   'now.','pg_temp.'),'now()', $$timestamptz '2026-12-28 16:00+02'$$);
 end loop;
end $fixture$;
create trigger guard before update of status on pg_temp.customer_notification_outbox for each row
 when(new.status='processing') execute function pg_temp.guard_cart_claim();
do $check$
declare u uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid();
 shop uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid(); eid uuid:=gen_random_uuid();
 t timestamptz:='2026-12-28 16:00+02'; n int;
begin
 insert into pg_temp.store_categories(id,slug) values(cat,'restaurants');
 insert into pg_temp.stores(id,category_id,is_active,is_manually_closed,free_delivery_enabled) values(shop,cat,true,false,false);
 insert into pg_temp.products(id,store_id,name_ar,is_active,is_available,is_age_restricted,requires_prescription)
 values(pid,shop,'بيتزا',true,true,false,false);
 insert into pg_temp.customer_push_subscriptions(user_id,is_active) values(u,true);
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,product_id,ts,cart_value,store_totals)
 values(eid,u,sid,false,'basket',pid,t-interval '29 minutes',150,jsonb_build_object(shop,150));
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'early';end if;
 update pg_temp.journey_log set ts=t-interval '30 minutes';
 if pg_temp.queue_cart_reminders()<>1 then raise exception 'first';end if;
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'duplicate';end if;
 update pg_temp.customer_notification_outbox set status='processing';
 if not found then raise exception 'guard rejected';end if;
 update pg_temp.customer_notification_outbox set status='sent',created_at=t-interval '160 minutes',sent_at=t-interval '160 minutes';
 update pg_temp.journey_log set ts=t-interval '190 minutes';
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'spacing';end if;
 update pg_temp.customer_notification_outbox set sent_at=t-interval '181 minutes',created_at=t-interval '181 minutes';
 update pg_temp.journey_log set ts=t-interval '211 minutes';
 if pg_temp.queue_cart_reminders()<>1 then raise exception 'product';end if;
 if not exists(select from pg_temp.customer_notification_outbox where title like 'بيتزا%' and data->>'url'='/cart') then raise exception 'payload';end if;
 insert into pg_temp.orders(user_id,created_at) values(u,t);
 update pg_temp.customer_notification_outbox set status='processing' where status='pending';
 if found then raise exception 'order guard';end if;
 delete from pg_temp.orders;
 update pg_temp.customer_notification_outbox set status='sent',created_at=t-interval '21 hours',sent_at=t-interval '21 hours';
 update pg_temp.journey_log set ts=t-interval '24 hours';
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'no offer';end if;
 update pg_temp.stores set free_delivery_enabled=true;
 insert into pg_temp.customer_notification_preferences(user_id,offers_enabled,cart_reminders_since,quiet_hours_enabled)
 values(u,true,null,false);
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'opt out';end if;
 update pg_temp.customer_notification_preferences set cart_reminders_since=t-interval '2 days',quiet_hours_enabled=true,quiet_hours_start='15:00',quiet_hours_end='17:00';
 if pg_temp.queue_cart_reminders()<>0 then raise exception 'quiet hours';end if;
 update pg_temp.customer_notification_preferences set quiet_hours_enabled=false;
 if pg_temp.queue_cart_reminders()<>1 then raise exception 'offer';end if;
 update pg_temp.stores set free_delivery_enabled=false;
 update pg_temp.customer_notification_outbox set status='processing' where status='pending';
 if found then raise exception 'expired offer';end if;
end $check$;
rollback;
