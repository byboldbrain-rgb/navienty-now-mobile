create table now.customer_login_key (
 singleton boolean primary key default true check(singleton),
 secret bytea not null default extensions.gen_random_bytes(32)
);
insert into now.customer_login_key default values;
alter table now.customer_login_key enable row level security;
revoke all on now.customer_login_key from public,anon,authenticated;
create table now.customer_signup_limits (
 bucket text primary key, started timestamptz not null default now(), attempts integer not null default 1
);
alter table now.customer_signup_limits enable row level security;
revoke all on now.customer_signup_limits from public,anon,authenticated;

-- Never mark a customer's unverified address as a verified shared Auth identity.
create function now.mobile_login_email(p_email text) returns text
language sql stable security definer set search_path='' as $$
 select encode(extensions.hmac(convert_to(lower(trim(p_email)), 'UTF8'),secret,'sha256'),'hex') || '@now-login.invalid'
 from now.customer_login_key where singleton
$$;
revoke all on function now.mobile_login_email(text) from public,anon;
grant execute on function now.mobile_login_email(text) to authenticated,service_role;

create function now.reserve_mobile_signup(p_guest uuid,p_ip text) returns boolean
language plpgsql security definer set search_path='' as $$
declare b text; n int;
begin
 if not exists(select 1 from auth.users where id=p_guest and is_anonymous) then return false; end if;
 delete from now.customer_signup_limits where started<now()-interval '1 hour';
 foreach b in array array['guest:'||p_guest::text,'ip:'||md5(coalesce(p_ip,''))] loop
   insert into now.customer_signup_limits as l(bucket) values(b)
   on conflict(bucket) do update set attempts=l.attempts+1 returning attempts into n;
   if n>(case when b like 'guest:%' then 5 else 40 end) then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function now.reserve_mobile_signup(uuid,text) from public,anon,authenticated;
grant execute on function now.reserve_mobile_signup(uuid,text) to service_role;

create function now.save_mobile_contact(p_name text,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and raw_app_meta_data->>'now_password'='true') then raise exception 'invalid_account'; end if;
 if coalesce(length(trim(p_name)),0) not between 2 and 80 or coalesce(p_phone,'') !~ '^01[0125][0-9]{8}$' then raise exception 'invalid_contact'; end if;
 update public.user_profiles set full_name=trim(p_name),phone=p_phone,updated_at=now() where id=auth.uid();
 if not found then raise exception 'missing_profile'; end if;
end $$;
revoke all on function now.save_mobile_contact(text,text) from public,anon;
grant execute on function now.save_mobile_contact(text,text) to authenticated;
create function now.my_mobile_contact() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',full_name,'phone',phone) from public.user_profiles where id=auth.uid()
$$;
revoke all on function now.my_mobile_contact() from public,anon;
grant execute on function now.my_mobile_contact() to authenticated;