alter table now.order_live_devices add column rider_enabled boolean not null default false;
create function now.bind_order_rider(p_order uuid,p_token text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform now.bind_order_activity(p_order,p_token);
 update now.order_live_devices set rider_enabled=true
 where order_id=p_order and user_id=auth.uid() and token=lower(p_token);
end $$;
revoke all on function now.bind_order_rider(uuid,text) from public,anon;
grant execute on function now.bind_order_rider(uuid,text) to authenticated;

-- The existing minute worker samples the route. No customer push or outbox event.
create function now.live_order_frames(p_order uuid default null)
returns table(device text,oid uuid,owner_id uuid,phase text,store text,departure double precision)
language sql stable security definer set search_path='' as $$
 select d.token,o.id,o.user_id,o.status::text,left(o.store_name_ar_snapshot,64),
 extract(epoch from o.out_for_delivery_at)::double precision
 from now.order_live_devices d join now.orders o on o.id=d.order_id and o.user_id=d.user_id
 left join now.customer_notification_preferences p on p.user_id=o.user_id
 where d.expires_at>now() and coalesce(p.order_updates_enabled,true)
 and (o.id=p_order or (p_order is null and d.rider_enabled and o.status='out_for_delivery'
 and now()-o.out_for_delivery_at>=interval '1 minute'
 and now()-o.out_for_delivery_at<interval '41 minutes'));
$$;
revoke all on function now.live_order_frames(uuid) from public,anon,authenticated;
grant execute on function now.live_order_frames(uuid) to service_role;
