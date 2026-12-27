create function now.wake_order_lane(p_probe boolean default false) returns bigint
language plpgsql security definer set search_path='' as $$
declare endpoint text; jwt text; secret text;
begin
 select max(decrypted_secret) filter(where name='navienty_now_project_url'),
        max(decrypted_secret) filter(where name='navienty_now_legacy_anon_key'),
        max(decrypted_secret) filter(where name='navienty_notification_cron_secret')
 into endpoint,jwt,secret from vault.decrypted_secrets
 where name in ('navienty_now_project_url','navienty_now_legacy_anon_key','navienty_notification_cron_secret');
 if endpoint is null or jwt is null or secret is null then raise exception 'Order worker configuration missing'; end if;
 return net.http_post(url:=rtrim(endpoint,'/')||'/functions/v1/dispatch-customer-notifications',
 headers:=jsonb_build_object('Content-Type','application/json','apikey',jwt,'Authorization','Bearer '||jwt,'X-Navienty-Cron-Secret',secret),
 body:=jsonb_build_object('lane','orders','probe',p_probe),timeout_milliseconds:=30000);
end $$;
revoke all on function now.wake_order_lane(boolean) from public,anon,authenticated;

create function now.notify_order_lane() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- pg_net sends after commit, including the final copy for merged status events.
 if current_setting('navienty.order_worker_queued',true) is distinct from 'yes' then
   perform now.wake_order_lane(false);
   perform set_config('navienty.order_worker_queued','yes',true);
 end if;
 return new;
exception when others then
 raise warning 'Order push wake failed; scheduled fallback will retry (%)',sqlstate;
 return new;
end $$;
revoke all on function now.notify_order_lane() from public,anon,authenticated;
create trigger order_push_wake after insert on now.customer_notification_outbox for each row
 when (new.resource_type='order' and new.status='pending') execute function now.notify_order_lane();

create function now.retry_order_lane() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from now.customer_notification_outbox where resource_type='order' and attempt_count<6
   and ((status in ('pending','failed') and next_attempt_at<=now()) or
        (status='processing' and locked_at<now()-interval '5 minutes'))) then
   perform now.wake_order_lane(false);
 end if;
end $$;
revoke all on function now.retry_order_lane() from public,anon,authenticated;
select cron.schedule('order-notification-recovery','10 seconds','select now.retry_order_lane()');

create function now.enqueue_order_delays() returns integer language plpgsql security definer set search_path='' as $$
declare total int;
begin
 insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,channel_id,notification_category,template_key)
 select o.user_id,'order',o.id,'delay:eta','بنعتذر عن تأخير طلبك',
 'طلبك أخد وقت أطول من المتوقع. تقدر تتابع آخر تحديث من تفاصيل الطلب',
 jsonb_build_object('type','order_status','orderId',o.id,'status',o.status,'delay',true,'url','/order-success?id='||o.id::text),
 'orders','orders','order_delay_eta'
 from now.orders o join now.service_areas a on a.id=o.service_area_id
 left join now.store_service_areas s on s.store_id=o.store_id and s.service_area_id=o.service_area_id
 where o.status in ('confirmed','preparing','out_for_delivery') and o.user_id is not null
   and o.confirmed_at>=now()-interval '24 hours'
   and o.confirmed_at+make_interval(mins=>coalesce(case when s.estimated_delivery_minutes>0 then s.estimated_delivery_minutes end,
       case when a.default_estimated_delivery_minutes>0 then a.default_estimated_delivery_minutes end,85)::int)<=now()
   and not exists(select from now.customer_notification_outbox m where m.resource_type='order' and m.resource_id=o.id and m.event_key='delay:eta')
 on conflict(resource_type,resource_id,event_key) do nothing;
 get diagnostics total=row_count;
 return total;
end $$;
revoke all on function now.enqueue_order_delays() from public,anon,authenticated;
select cron.schedule('customer-order-delays','* * * * *','select now.enqueue_order_delays()');
