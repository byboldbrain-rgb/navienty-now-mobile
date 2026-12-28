begin;
set local jit=off;
do $b$
declare u uuid:=gen_random_uuid(); area uuid; k text;
begin
 select id into area from now.service_areas where code='el-hadaba';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'is_anonymous',false)::text,true);
 foreach k in array array['menu_visit','menu_miss','product','cart','open'] loop
 perform now.record_journey_v1(jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'sid',gen_random_uuid(),'kind',k,'detail','تجربة اختبار مؤقتة','screen','search','platform','ios','browse_area',area)));
 end loop;
 if (select count(*) from now.journey_log where visitor=u)<>5 or not exists(select from now.journey_log where visitor=u and menu_key is not null and insight_label is null and browse_area=area) then raise exception 'ingestion failed';end if;
end $b$;

do $fixture$
declare tab text; fn text;
begin
 foreach tab in array array['journey_log','products','stores','store_categories','customer_notification_preferences',
 'customer_push_subscriptions','customer_notification_outbox','orders','service_areas','store_service_areas','catalog_categories','product_variants'] loop
   execute format('create temp table %I as select * from now.%I with no data',tab,tab);
 end loop;
 create temp view journey_resolved as select * from pg_temp.journey_log;
 create unique index on pg_temp.customer_notification_outbox(resource_type,resource_id,event_key);
 alter table pg_temp.customer_notification_outbox alter column id set default gen_random_uuid(),
 alter column created_at set default timestamptz '2026-12-28 16:00+02';
 create function pg_temp.get_store_open_status(uuid,timestamptz) returns jsonb language sql as 'select ''{"is_open_now":true}''::jsonb';
 create function pg_temp.service_area_accepts_orders_at(uuid,timestamptz) returns boolean language sql as 'select true';
 foreach fn in array array['menu_key_v1','browse_candidates_v1','guard_browse_v1','queue_browse_v1'] loop
   execute replace(replace(pg_get_functiondef((select oid from pg_proc where pronamespace='now'::regnamespace and proname=fn)),
   'now.','pg_temp.'),'now()', $$timestamptz '2026-12-28 16:00+02'$$);
 end loop;
end $fixture$;
create trigger guard before update of status on pg_temp.customer_notification_outbox for each row
 when(new.status='processing') execute function pg_temp.guard_browse_v1();
do $check$
declare u uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid(); area uuid:=gen_random_uuid();
 shop uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); cat uuid:=gen_random_uuid();
 t timestamptz:='2026-12-28 16:00+02';
begin
 insert into pg_temp.store_categories(id,slug) values(cat,'restaurants');
 insert into pg_temp.service_areas(id,code,is_active) values(area,'el-hadaba',true);
 insert into pg_temp.stores(id,category_id,is_active,is_manually_closed,name_ar) values(shop,cat,true,false,'أ'),(other,cat,true,false,'ب');
 insert into pg_temp.store_service_areas(store_id,service_area_id,is_available) values(shop,area,true),(other,area,true);
 insert into pg_temp.products(id,store_id,name_ar,is_active,is_available,is_age_restricted,requires_prescription,base_price,image_url)
 values(pid,shop,'بيتزا',true,true,false,false,100,'https://static.zyda.com/test.jpg'),(gen_random_uuid(),other,'برجر',true,true,false,false,110,null);
 insert into pg_temp.customer_push_subscriptions(user_id,is_active) values(u,true);
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,store_id,browse_area,ts)
 values(gen_random_uuid(),u,sid,false,'menu_visit',shop,area,t-interval '70 minutes');
 if (select stage from pg_temp.browse_candidates_v1(t)) is distinct from 'menu' then raise exception 'menu';end if;
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,store_id,browse_area,ts)
 values(gen_random_uuid(),u,sid,false,'menu_visit',other,area,t-interval '60 minutes');
 if (select stage from pg_temp.browse_candidates_v1(t)) is distinct from 'recommend' then raise exception 'recommend';end if;
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,store_id,browse_area,ts,menu_key)
 values(gen_random_uuid(),u,sid,false,'menu_miss',shop,area,t-interval '59 minutes',pg_temp.menu_key_v1('بيتزا'));
 if (select stage from pg_temp.browse_candidates_v1(t)) is distinct from 'available' then raise exception 'search';end if;
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,store_id,browse_area,ts,product_id)
 select gen_random_uuid(),u,sid,false,'product',shop,area,t-i*interval '1 minute',pid from generate_series(50,51)i;
 if pg_temp.queue_browse_v1()<>1 then raise exception 'repeat';end if;
 if pg_temp.queue_browse_v1()<>0 then raise exception 'duplicate';end if;
 if not exists(select from pg_temp.customer_notification_outbox where data->>'browseStage'='repeat' and data->>'browseMealId'=pid::text and data->>'browseImage' is not null) then raise exception 'payload';end if;
 update pg_temp.customer_notification_outbox set status='processing';
 if not found then raise exception 'valid claim';end if;
 update pg_temp.products set is_available=false where id=pid;
 update pg_temp.customer_notification_outbox set status='processing';
 if found then raise exception 'unavailable';end if;
 update pg_temp.products set is_available=true;
 delete from pg_temp.customer_notification_outbox;
 insert into pg_temp.customer_notification_preferences(user_id,offers_enabled,cart_reminders_since,quiet_hours_enabled) values(u,false,t-interval '1 day',false);
 if pg_temp.queue_browse_v1()<>0 then raise exception 'opt-out';end if;
 update pg_temp.customer_notification_preferences set offers_enabled=true;
 insert into pg_temp.orders(user_id,created_at) values(u,t);
 if pg_temp.queue_browse_v1()<>0 then raise exception 'order';end if;
 delete from pg_temp.orders;
 insert into pg_temp.journey_log(id,visitor,sid,guest,kind,ts,cart_value) values(gen_random_uuid(),u,sid,false,'add',t-interval '48 minutes',150);
 if pg_temp.queue_browse_v1()<>0 then raise exception 'cart';end if;
end $check$;
rollback;
