create table now.order_push_copy (
  category_slug text not null,
  stage text not null check (stage in ('confirmed','preparing','confirmed_preparing','out_for_delivery','delivered','cancelled')),
  title text not null check (length(btrim(title)) between 1 and 90),
  body text not null check (length(btrim(body)) between 1 and 220),
  primary key(category_slug,stage)
);
alter table now.order_push_copy enable row level security;
revoke all on now.order_push_copy from public, anon, authenticated;
insert into now.order_push_copy(category_slug,stage,title,body) values
  ('restaurants','confirmed','طلبك من {store} اتأكد','هنبلّغك أول ما المطعم يبدأ التجهيز'),
  ('restaurants','preparing','{store} بدأ تجهيز طلبك','هنبلّغك أول ما طلبك يخرج للتوصيل'),
  ('restaurants','confirmed_preparing','طلبك اتأكد وبدأ التجهيز','{store} بيجهّز طلبك دلوقتي، وهنبلّغك أول ما يخرج للتوصيل'),
  ('restaurants','out_for_delivery','طلبك من {store} في الطريق','المندوب خرج للتوصيل، خلّي موبايلك قريب عشان يقدر يوصلك'),
  ('restaurants','delivered','بالهنا والشفا 🍽️','تم توصيل طلبك من {store}، شكرًا لاختيارك ناڤينتي ناو'),
  ('restaurants','cancelled','اتلغى طلبك من {store}','افتح تفاصيل الطلب لمراجعة آخر تحديث'),
  ('bookstores','confirmed','طلب المكتبة اتأكد','استلمنا طلبك من {store} وهنبلّغك مع بداية التجهيز'),
  ('bookstores','preparing','المكتبة بدأت التجهيز','بنجهّز طلبك من {store} حسب التفاصيل اللي اخترتها'),
  ('bookstores','confirmed_preparing','طلب المكتبة اتأكد وبيتجهّز','بنجهّز طلبك من {store} حسب التفاصيل اللي اخترتها'),
  ('bookstores','out_for_delivery','طلب المكتبة في الطريق','طلبك من {store} خرج للتوصيل، خلّي موبايلك قريب'),
  ('bookstores','delivered','طلب المكتبة وصل','تم تسليم طلبك من {store}، بالتوفيق في اللي جاي'),
  ('bookstores','cancelled','اتلغى طلب المكتبة','افتح طلبك من {store} لمراجعة التفاصيل'),
  ('supermarket','confirmed','طلب مارت اتأكد','استلمنا قائمة مشترياتك وهنبلّغك أول ما نبدأ تجميعها'),
  ('supermarket','preparing','بدأنا نجمع مشترياتك','فريق مارت بيجهّز الأصناف والكميات اللي اخترتها'),
  ('supermarket','confirmed_preparing','طلب مارت اتأكد','بدأنا نجمع مشترياتك بالأصناف والكميات اللي اخترتها'),
  ('supermarket','out_for_delivery','مشترياتك في الطريق','طلب مارت خرج للتوصيل، خلّي موبايلك قريب لاستلامه'),
  ('supermarket','delivered','مشترياتك وصلت','تم تسليم طلب مارت، تقدر تراجع الأصناف والكميات من تفاصيل الطلب'),
  ('supermarket','cancelled','اتلغى طلب مارت','تقدر تراجع تفاصيل الطلب وقائمة مشترياتك من التطبيق'),
  ('personal-care','confirmed','طلب العناية اتأكد','استلمنا اختياراتك وهنبلّغك أول ما نبدأ تجهيزها'),
  ('personal-care','preparing','بنجهّز طلب العناية','بدأنا تجهيز المنتجات اللي اخترتها، وهنبلّغك لما تخرج للتوصيل'),
  ('personal-care','confirmed_preparing','طلب العناية اتأكد','بدأنا تجهيز اختياراتك وهنبلّغك لما طلبك يخرج للتوصيل'),
  ('personal-care','out_for_delivery','طلب العناية في الطريق','المندوب خرج بطلبك، خلّي موبايلك قريب لاستلامه'),
  ('personal-care','delivered','طلب العناية وصل','تم تسليم طلبك، شكرًا لثقتك في ناڤينتي ناو'),
  ('personal-care','cancelled','اتلغى طلب العناية','افتح التطبيق لمراجعة تفاصيل طلبك وآخر تحديث');

CREATE OR REPLACE FUNCTION now.enqueue_order_status_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text;
  v_body text;
  v_event_key text;
  v_category text;
  v_store text;
  v_copy now.order_push_copy%rowtype;
  v_pending uuid;
begin
  if new.user_id is null or old.status is not distinct from new.status then
    return new;
  end if;

  case new.status
    when 'confirmed' then
      v_title := 'تم تأكيد طلبك';
      v_body := 'تم تأكيد طلبك من ' || coalesce(new.store_name_ar_snapshot, 'المتجر') || ' وجاري تجهيزه.';
    when 'preparing' then
      v_title := 'طلبك بيتجهز';
      v_body := 'المتجر بدأ تجهيز طلبك الآن.';
    when 'out_for_delivery' then
      v_title := 'طلبك في الطريق';
      v_body := 'تم تجهيز طلبك وخرج للتوصيل.';
    when 'delivered' then
      v_title := 'تم توصيل طلبك';
      v_body := 'تم توصيل طلبك بنجاح. نتمنى لك تجربة رائعة مع Navienty Now.';
    when 'cancelled' then
      v_title := 'تم إلغاء طلبك';
      v_body := 'تم إلغاء الطلب. افتح التطبيق لمراجعة آخر حالة.';
    else
      return new;
  end case;

  v_event_key := 'status:' || new.status;
  select c.slug into v_category from now.stores s
    join now.store_categories c on c.id=s.category_id where s.id=new.store_id;
  v_store := coalesce(nullif(btrim(new.store_name_ar_snapshot),''), case v_category
    when 'restaurants' then 'المطعم' when 'bookstores' then 'المكتبة' else 'المتجر' end);

  -- Fold only an unclaimed confirmation created in this same transaction.
  if new.status='preparing' and old.status='confirmed' then
    select o.id into v_pending from now.customer_notification_outbox o
      where o.resource_type='order' and o.resource_id=new.id and o.user_id=new.user_id
        and o.event_key='status:confirmed' and o.created_at=now()
        and o.status='pending' and o.attempt_count=0
        and not exists (select 1 from now.customer_notification_outbox t
          where t.resource_type='order' and t.resource_id=new.id and t.event_key=v_event_key)
      for update skip locked;
    if found then
      select * into v_copy from now.order_push_copy
        where category_slug=v_category and stage='confirmed_preparing';
      if found then
        update now.customer_notification_outbox set
          title=replace(v_copy.title,'{store}',v_store),
          body=replace(v_copy.body,'{store}',v_store),
          data=data || jsonb_build_object('status',new.status),
          template_key='order_status_preparing', event_key=v_event_key, updated_at=now()
        where id=v_pending;
        return new;
      end if;
    end if;
  end if;

  select * into v_copy from now.order_push_copy where category_slug=v_category and stage=new.status::text;
  if found then
    v_title := replace(v_copy.title,'{store}',v_store);
    v_body := replace(v_copy.body,'{store}',v_store);
  end if;

  insert into now.customer_notification_outbox (
    user_id, resource_type, resource_id, event_key, title, body, data,
    channel_id, notification_category, template_key
  ) values (
    new.user_id,
    'order',
    new.id,
    v_event_key,
    v_title,
    v_body,
    jsonb_build_object(
      'type', 'order_status',
      'orderId', new.id,
      'status', new.status,
      'url', '/order-success?id=' || new.id::text
    ),
    'orders',
    'orders',
    'order_status_' || replace(new.status, '-', '_')
  )
  on conflict (resource_type, resource_id, event_key) do nothing;

  return new;
end;
$function$
;
create temporary table test_queue (like now.customer_notification_outbox including defaults including indexes) on commit drop;
create temporary table test_orders (id uuid default gen_random_uuid(), user_id uuid default gen_random_uuid(), store_id uuid, store_name_ar_snapshot text, status text) on commit drop;
CREATE OR REPLACE FUNCTION pg_temp.test_order_copy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text;
  v_body text;
  v_event_key text;
  v_category text;
  v_store text;
  v_copy now.order_push_copy%rowtype;
  v_pending uuid;
begin
  if new.user_id is null or old.status is not distinct from new.status then
    return new;
  end if;

  case new.status
    when 'confirmed' then
      v_title := 'تم تأكيد طلبك';
      v_body := 'تم تأكيد طلبك من ' || coalesce(new.store_name_ar_snapshot, 'المتجر') || ' وجاري تجهيزه.';
    when 'preparing' then
      v_title := 'طلبك بيتجهز';
      v_body := 'المتجر بدأ تجهيز طلبك الآن.';
    when 'out_for_delivery' then
      v_title := 'طلبك في الطريق';
      v_body := 'تم تجهيز طلبك وخرج للتوصيل.';
    when 'delivered' then
      v_title := 'تم توصيل طلبك';
      v_body := 'تم توصيل طلبك بنجاح. نتمنى لك تجربة رائعة مع Navienty Now.';
    when 'cancelled' then
      v_title := 'تم إلغاء طلبك';
      v_body := 'تم إلغاء الطلب. افتح التطبيق لمراجعة آخر حالة.';
    else
      return new;
  end case;

  v_event_key := 'status:' || new.status;
  select c.slug into v_category from now.stores s
    join now.store_categories c on c.id=s.category_id where s.id=new.store_id;
  v_store := coalesce(nullif(btrim(new.store_name_ar_snapshot),''), case v_category
    when 'restaurants' then 'المطعم' when 'bookstores' then 'المكتبة' else 'المتجر' end);

  -- Fold only an unclaimed confirmation created in this same transaction.
  if new.status='preparing' and old.status='confirmed' then
    select o.id into v_pending from pg_temp.test_queue o
      where o.resource_type='order' and o.resource_id=new.id and o.user_id=new.user_id
        and o.event_key='status:confirmed' and o.created_at=now()
        and o.status='pending' and o.attempt_count=0
        and not exists (select 1 from pg_temp.test_queue t
          where t.resource_type='order' and t.resource_id=new.id and t.event_key=v_event_key)
      for update skip locked;
    if found then
      select * into v_copy from now.order_push_copy
        where category_slug=v_category and stage='confirmed_preparing';
      if found then
        update pg_temp.test_queue set
          title=replace(v_copy.title,'{store}',v_store),
          body=replace(v_copy.body,'{store}',v_store),
          data=data || jsonb_build_object('status',new.status),
          template_key='order_status_preparing', event_key=v_event_key, updated_at=now()
        where id=v_pending;
        return new;
      end if;
    end if;
  end if;

  select * into v_copy from now.order_push_copy where category_slug=v_category and stage=new.status::text;
  if found then
    v_title := replace(v_copy.title,'{store}',v_store);
    v_body := replace(v_copy.body,'{store}',v_store);
  end if;

  insert into pg_temp.test_queue (
    user_id, resource_type, resource_id, event_key, title, body, data,
    channel_id, notification_category, template_key
  ) values (
    new.user_id,
    'order',
    new.id,
    v_event_key,
    v_title,
    v_body,
    jsonb_build_object(
      'type', 'order_status',
      'orderId', new.id,
      'status', new.status,
      'url', '/order-success?id=' || new.id::text
    ),
    'orders',
    'orders',
    'order_status_' || replace(new.status, '-', '_')
  )
  on conflict (resource_type, resource_id, event_key) do nothing;

  return new;
end;
$function$
;
create trigger test_enqueue after update of status on test_orders for each row execute function pg_temp.test_order_copy();
insert into test_orders(store_id,store_name_ar_snapshot,status)
select distinct on (c.slug) s.id,'اختبار','pending' from now.stores s join now.store_categories c on c.id=s.category_id where c.slug in ('restaurants','supermarket','personal-care','bookstores');
update test_orders set status='confirmed';
update test_orders set status='preparing';
update test_orders set status='out_for_delivery';
update test_orders set status='delivered';
do $test$ begin
  if (select count(*) from test_queue)<>12 or (select count(*) from test_queue where event_key='status:preparing' and data->>'status'='preparing')<>4 or exists(select from test_queue where title like '%{store}%' or body like '%{store}%' or data->>'url' is distinct from '/order-success?id='||resource_id::text) then raise exception 'Order copy verification failed'; end if;
  truncate test_queue;
  update test_orders set status='confirmed';
  update test_queue set status='sent',attempt_count=1;
  update test_orders set status='preparing';
  update test_orders set status='cancelled';
  if (select count(*) from test_queue)<>12 then raise exception 'Separate notification verification failed'; end if;
end $test$;
drop function pg_temp.test_order_copy() cascade;