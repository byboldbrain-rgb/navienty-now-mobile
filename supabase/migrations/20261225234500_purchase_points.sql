-- Capture activation on deployment. Only new orders qualify.
create table now.mart_points_start (
  singleton boolean primary key default true check(singleton),
  starts_at timestamptz not null default now()
);
insert into now.mart_points_start default values;
create table now.mart_points_exchanges (
  voucher_id uuid primary key references now.vouchers(id),
  account uuid not null,
  pounds int not null check(pounds > 0),
  issued timestamptz not null default now()
);
create index mart_points_account on now.mart_points_exchanges(account);
alter table now.mart_points_start enable row level security;
alter table now.mart_points_exchanges enable row level security;
revoke all on now.mart_points_start,now.mart_points_exchanges from public,anon,authenticated;

create function now.check_points_owner() returns trigger
language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
  select account into owner_id from now.mart_points_exchanges where voucher_id=new.voucher_id;
  if found and (new.user_id is distinct from owner_id or
     (auth.uid() is not null and auth.uid() <> owner_id)) then
    raise exception 'voucher_not_eligible';
  end if;
  return new;
end $$;
revoke all on function now.check_points_owner() from public,anon,authenticated;
create trigger points_owner before insert or update of voucher_id,user_id on now.voucher_redemptions
for each row execute function now.check_points_owner();
create trigger points_order_owner before insert or update of voucher_id,user_id on now.orders
for each row when (new.voucher_id is not null) execute function now.check_points_owner();

create function now.my_purchase_points(p_egp int default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  who uuid := auth.uid();
  balance bigint;
  ticket uuid;
  coupons jsonb;
begin
  if who is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'login_required';
  end if;
  if p_egp is null or p_egp < 0 then raise exception 'invalid_amount'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text, 644));
  -- Sum eligible spend before rounding to carry fractions across orders.
  select floor(coalesce(sum(greatest(0, o.subtotal -
    case when o.voucher_discount_target_snapshot='delivery_fee' then 0 else coalesce(o.voucher_discount_amount,0) end -
    coalesce(o.spin_discount_amount,0))),0) * 1000 / 644)::bigint
  into balance from now.orders o where o.user_id=who and o.status='delivered'
    and o.created_at >= (select starts_at from now.mart_points_start)
    and coalesce(o.payment_status::text,'') not in ('refunded','failed');
  balance := balance - (select coalesce(sum(pounds::bigint*40),0) from now.mart_points_exchanges where account=who);
  if p_egp>0 then
    if p_egp::bigint*40>balance then raise exception 'insufficient_points'; end if;
    insert into now.vouchers(code,title_ar,discount_type,discount_value,minimum_subtotal,max_redemptions_total,max_redemptions_per_user,discount_target)
    values ('NP'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,14)), 'قسيمة نقاط ناڤينتي','fixed',p_egp,p_egp,1,1,'order_subtotal')
    returning id into ticket;
    insert into now.mart_points_exchanges(voucher_id,account,pounds) values(ticket,who,p_egp);
    balance := balance-p_egp::bigint*40;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('code',v.code,'amount',e.pounds) order by e.issued desc),'[]'::jsonb)
  into coupons from now.mart_points_exchanges e join now.vouchers v on e.voucher_id=v.id
  where e.account=who and v.is_active and (v.ends_at is null or v.ends_at>now())
    and not exists(select 1 from now.voucher_redemptions r where r.voucher_id=v.id and r.status in ('reserved','redeemed'));
  return jsonb_build_object('points',greatest(balance,0),'coupons',coupons);
end $$;
revoke all on function now.my_purchase_points(int) from public,anon;
grant execute on function now.my_purchase_points(int) to authenticated;