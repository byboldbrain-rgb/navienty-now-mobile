create table now.order_cancellation_copy (
  kind text primary key,
  title text not null check(length(btrim(title)) between 1 and 90),
  body text not null check(length(btrim(body)) between 1 and 220)
);
alter table now.order_cancellation_copy enable row level security;
revoke all on now.order_cancellation_copy from public,anon,authenticated;
insert into now.order_cancellation_copy(kind,title,body) values
('customer','تم إلغاء طلبك بنجاح','براحتك خالص، إحنا موجودين وقت ما تحتاجنا 💚'),
('restaurant','معلش، طلبك ماكملش','المطعم مقدرش يجهّز طلبك المرة دي، بنعتذر لك عن الإزعاج'),
('stock','للأسف طلبك مش متاح','بعض المنتجات خلصت قبل ما نقدر نجهّز طلبك، حقك علينا'),
('operations','بنعتذر لك عن إلغاء طلبك','حصلت مشكلة من ناحيتنا ومقدرناش نكمّل طلبك المرة دي'),
('duplicate','اتلغى الطلب المكرر','تقدر تراجع حالة طلباتك من التطبيق');

insert into now.order_push_copy(category_slug,stage,title,body) values
('request-anything','confirmed','إنت تؤمر بس 😎','طلبك اتأكد وسيب المشوار علينا'),
('request-anything','preparing','بدأنا مشوارك 🛵','بنجهّز اللي طلبته من «اطلب أي حاجة»'),
('request-anything','out_for_delivery','جبنالك اللي في بالك 😉','طلبك خرج للتوصيل وفي الطريق ليك'),
('request-anything','delivered','طلباتك أوامر يا باشا 💚','طلبك وصل، تؤمر بحاجة تانية؟'),
('request-anything','confirmed_preparing','طلبك اتأكد وبدأنا فيه','بنجهّز اللي طلبته، وسيب المشوار علينا'),
('request-anything','cancelled','حقك علينا','للأسف مقدرناش نكمّل طلبك المرة دي');

insert into now.order_push_variants(category_slug,stage,slot,title,body) values
('request-anything','confirmed',1,'إنت تؤمر بس 😎','طلبك اتأكد وسيب المشوار علينا'),
('request-anything','confirmed',2,'اعتبر المشوار علينا','أكدنا طلبك من «اطلب أي حاجة» وهنبلّغك مع بداية التجهيز'),
('request-anything','confirmed',3,'من غير ما تنزل 🛵','طلبك اتأكد، خليك في اللي بتعمله'),
('request-anything','confirmed',4,'وصلنا اللي في بالك','طلبك اتأكد، وتقدر تتابع المشوار من هنا'),
('request-anything','confirmed',5,'مشوار واتشال من عليك','أكدنا طلبك، هنقولك أول ما نبدأ فيه'),
('request-anything','confirmed',6,'طلبك أوامر 💚','طلبك من «اطلب أي حاجة» اتأكد خلاص'),
('request-anything','confirmed',7,'خد راحتك يا جميل','طلبك اتأكد، وإحنا علينا المشوار'),
('request-anything','confirmed',8,'تمام.. اتفقنا 👌','أكدنا طلبك، تابع تفاصيله من هنا'),
('request-anything','confirmed',9,'طلبت؟ اتأكد!','طلبك من «اطلب أي حاجة» معانا وهنبلّغك بالجديد'),
('request-anything','confirmed',10,'وفّر وقتك لحاجة تانية','طلبك اتأكد، سيب لنا المشوار ده'),
('request-anything','preparing',1,'بدأنا مشوارك 🛵','بنجهّز اللي طلبته من «اطلب أي حاجة»'),
('request-anything','preparing',2,'إحنا عليها!','بدأنا نجهّز طلبك وهنبلّغك لما يخرج للتوصيل'),
('request-anything','preparing',3,'طلبك دخل التنفيذ','شغّالين دلوقتي على اللي طلبته'),
('request-anything','preparing',4,'شغّالين على طلبك 👌','بدأنا تجهيز طلبك حسب التفاصيل اللي كتبتها'),
('request-anything','preparing',5,'سيبها علينا','طلبك من «اطلب أي حاجة» بيتجهّز دلوقتي'),
('request-anything','preparing',6,'دورنا نتحرّك','بدأنا في طلبك، تابع المشوار من هنا'),
('request-anything','preparing',7,'من الكلام للتنفيذ','بنحضّر لك اللي طلبته دلوقتي'),
('request-anything','preparing',8,'تفاصيلك معانا 📝','بدأنا تجهيز طلبك، وهنقولك لما يتحرّك ناحيتك'),
('request-anything','preparing',9,'المشوار بدأ يا نجم','طلبك بيتجهّز، خليك متابع من هنا'),
('request-anything','preparing',10,'إنت طلبت وإحنا بدأنا','بنجهّز طلبك من «اطلب أي حاجة» دلوقتي'),
('request-anything','out_for_delivery',1,'جبنالك اللي في بالك 😉','طلبك خرج للتوصيل وفي الطريق ليك'),
('request-anything','out_for_delivery',2,'المشوار في آخره 🛵','المندوب خرج بطلبك، خلّي موبايلك قريب'),
('request-anything','out_for_delivery',3,'طلبك في السكة','خلصنا التجهيز والمندوب اتحرّك ناحيتك'),
('request-anything','out_for_delivery',4,'من غير ما تعمل المشوار','طلبك من «اطلب أي حاجة» في الطريق ليك'),
('request-anything','out_for_delivery',5,'جايين باللي طلبته','طلبك خرج للتوصيل، المندوب ممكن يكلمك'),
('request-anything','out_for_delivery',6,'جاهز تستلم؟ 👀','المندوب في الطريق بطلبك'),
('request-anything','out_for_delivery',7,'طلبك اتحرّك خلاص','اللي طلبته خرج للتوصيل، خليك قريب من تليفونك'),
('request-anything','out_for_delivery',8,'على الطريق ليك','طلبك من «اطلب أي حاجة» خرج مع المندوب'),
('request-anything','out_for_delivery',9,'خلّي تليفونك جنبك 📱','المندوب اتحرّك باللي طلبته وممكن يتصل بيك'),
('request-anything','out_for_delivery',10,'خلصنا التجهيز ✅','طلبك دلوقتي في الطريق لحد عندك'),
('request-anything','delivered',1,'طلباتك أوامر يا باشا 💚','طلبك وصل، تؤمر بحاجة تانية؟'),
('request-anything','delivered',2,'مشوارك خلص!','سلّمنا لك اللي طلبته من «اطلب أي حاجة»'),
('request-anything','delivered',3,'أهو وصل لحد عندك','تم توصيل طلبك، شكرًا لاختيارك ناڤينتي ناو'),
('request-anything','delivered',4,'اللي في بالك بقى في إيدك','تم تسليم طلبك، يومك جميل 💚'),
('request-anything','delivered',5,'مشوار أقل النهارده','طلبك وصل، استمتع بالوقت اللي وفّرته'),
('request-anything','delivered',6,'من غير نزلة ولا لفّة','وصلنا لك طلبك، تؤمر بإيه تاني؟'),
('request-anything','delivered',7,'مهمة وعدّت على خير ✅','طلبك من «اطلب أي حاجة» اتسلّم'),
('request-anything','delivered',8,'شطبنا المشوار ده','طلبك وصل، شكرًا على ثقتك فينا'),
('request-anything','delivered',9,'وصلنا يا جميل','سلّمنا لك طلبك، إحنا هنا لو احتجت حاجة'),
('request-anything','delivered',10,'وآخر المشوار عندك 🛍️','تم توصيل اللي طلبته، تفاصيل الطلب هنا'),
('request-anything','confirmed_preparing',1,'طلبك اتأكد وبدأنا فيه','بنجهّز اللي طلبته، وسيب المشوار علينا'),
('request-anything','confirmed_preparing',2,'إنت تؤمر وإحنا نجهّز 😎','طلبك اتأكد والتجهيز بدأ خلاص'),
('request-anything','confirmed_preparing',3,'المشوار ده بتاعنا','أكدنا طلبك وبدأنا نجهّز اللي طلبته'),
('request-anything','confirmed_preparing',4,'خلّيك مكانك','طلبك اتأكد وبيتجهّز دلوقتي 🛵'),
('request-anything','confirmed_preparing',5,'واخدين بالنا من التفاصيل','طلبك اتأكد وبدأنا نجهّزه حسب اللي كتبته'),
('request-anything','confirmed_preparing',6,'بدأنا يا جميل 💚','طلبك من «اطلب أي حاجة» اتأكد ودخل التجهيز'),
('request-anything','confirmed_preparing',7,'إنت طلبت والباقي علينا','أكدنا طلبك وبدأنا فيه، تابع حالته من هنا'),
('request-anything','confirmed_preparing',8,'مشوارك على ذمتنا','طلبك اتأكد، وشغّالين على تجهيزه دلوقتي'),
('request-anything','confirmed_preparing',9,'اتفقنا وبدأنا 👌','طلبك اتأكد وبيتجهّز، هنبلّغك لما يخرج'),
('request-anything','confirmed_preparing',10,'دورنا ننجز المشوار','أكدنا طلبك من «اطلب أي حاجة» وبدأنا التجهيز');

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
  v_reason text;
  v_kind text;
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

  if new.status='cancelled' and v_category in ('restaurants','bookstores','supermarket','personal-care','request-anything') then
    -- Match known reasons only. Never expose staff notes in a notification.
    v_reason := translate(lower(btrim(regexp_replace(coalesce(new.cancellation_reason,''),'[[:space:]]+',' ','g'))),'أإآى','اااي');
    v_kind := case
      when v_reason in ('customer_cancelled_before_confirmation','customer_cancelled','العميل طلب الالغاء','العميل طلب الغاء الطلب','بناء علي طلب العميل','العميل لغي','العميل لغي الطلب','الغاء من العميل','الغاء بناء علي طلب العميل') then 'customer'
      when v_category='restaurants' and v_reason in ('restaurant_cancelled','restaurant_rejected','المطعم الغي الطلب','المطعم لغي الطلب','المطعم رفض الطلب','الغاء من المطعم','المطعم مغلق','المطعم قافل') then 'restaurant'
      when v_reason in ('out_of_stock','product_unavailable','item_unavailable','المنتج غير متوفر','المنتج مش متوفر','المنتج غير متاح','الصنف غير متوفر','الصنف مش متوفر','الصنف غير متاح','نفاد المخزون','المنتج خلص','الصنف خلص') then 'stock'
      when v_reason in ('operational_issue','operations_issue','delivery_issue','مشكلة تشغيلية','مشكله تشغيليه','مشكلة في التوصيل','عدم توفر مندوب','لا يوجد مندوب','مفيش مندوب') then 'operations'
      when v_reason in ('duplicate_order','الطلب متكرر','الطلب مكرر') then 'duplicate'
    end;
    if v_kind is not null then
      select title,body into v_title,v_body from now.order_cancellation_copy where kind=v_kind;
      if not found then
        v_title := 'تم إلغاء طلبك';
        v_body := 'افتح التطبيق لمراجعة تفاصيل الطلب';
      end if;
    end if;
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
CREATE OR REPLACE FUNCTION now.rotate_order_copy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  cat text;
  shop text;
  phase text;
  previous_slot text;
  chosen now.order_push_variants%rowtype;
begin
  phase := case when tg_op='UPDATE' then 'confirmed_preparing' else new.data->>'status' end;
  select c.slug, coalesce(nullif(trim(o.store_name_ar_snapshot),''),s.name_ar)
    into cat,shop from now.orders o join now.stores s on s.id=o.store_id
    join now.store_categories c on c.id=s.category_id
    where o.id=new.resource_id and o.user_id=new.user_id;
  if cat is null or cat not in ('restaurants','supermarket','personal-care','bookstores','request-anything') then return new; end if;
  -- Serialize only a single customer's category/stage when grouped orders arrive together.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || cat || phase, 257));
  select o.data->>'copySlot' into previous_slot from now.customer_notification_outbox o
    where o.user_id=new.user_id and o.resource_type='order'
      and o.data->>'copyCategory'=cat and o.data->>'copyStage'=phase
    order by o.data->>'copyAt' desc,o.id desc limit 1;
  select * into chosen from now.order_push_variants v
    where v.category_slug=cat and v.stage=phase and v.enabled
    order by case when previous_slot is null then random()
      when v.slot>case when previous_slot ~ '^[0-9]{1,3}$' then previous_slot::int else 0 end
      then v.slot else v.slot+1000 end limit 1;
  if found then
    new.title := replace(chosen.title,'{store}',coalesce(shop,'المتجر'));
    new.body := replace(chosen.body,'{store}',coalesce(shop,'المتجر'));
    new.data := new.data || jsonb_build_object('copySlot',chosen.slot,'copyCategory',cat,'copyStage',phase,'copyAt',extract(epoch from clock_timestamp()));
  end if;
  return new;
end $function$
;
create temporary table test_queue (like now.customer_notification_outbox including defaults including indexes) on commit drop;
create temporary table test_orders (id uuid default gen_random_uuid(), user_id uuid default gen_random_uuid(), store_id uuid, store_name_ar_snapshot text, status text, cancellation_reason text) on commit drop;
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
  v_reason text;
  v_kind text;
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

  if new.status='cancelled' and v_category in ('restaurants','bookstores','supermarket','personal-care','request-anything') then
    -- Match known reasons only. Never expose staff notes in a notification.
    v_reason := translate(lower(btrim(regexp_replace(coalesce(new.cancellation_reason,''),'[[:space:]]+',' ','g'))),'أإآى','اااي');
    v_kind := case
      when v_reason in ('customer_cancelled_before_confirmation','customer_cancelled','العميل طلب الالغاء','العميل طلب الغاء الطلب','بناء علي طلب العميل','العميل لغي','العميل لغي الطلب','الغاء من العميل','الغاء بناء علي طلب العميل') then 'customer'
      when v_category='restaurants' and v_reason in ('restaurant_cancelled','restaurant_rejected','المطعم الغي الطلب','المطعم لغي الطلب','المطعم رفض الطلب','الغاء من المطعم','المطعم مغلق','المطعم قافل') then 'restaurant'
      when v_reason in ('out_of_stock','product_unavailable','item_unavailable','المنتج غير متوفر','المنتج مش متوفر','المنتج غير متاح','الصنف غير متوفر','الصنف مش متوفر','الصنف غير متاح','نفاد المخزون','المنتج خلص','الصنف خلص') then 'stock'
      when v_reason in ('operational_issue','operations_issue','delivery_issue','مشكلة تشغيلية','مشكله تشغيليه','مشكلة في التوصيل','عدم توفر مندوب','لا يوجد مندوب','مفيش مندوب') then 'operations'
      when v_reason in ('duplicate_order','الطلب متكرر','الطلب مكرر') then 'duplicate'
    end;
    if v_kind is not null then
      select title,body into v_title,v_body from now.order_cancellation_copy where kind=v_kind;
      if not found then
        v_title := 'تم إلغاء طلبك';
        v_body := 'افتح التطبيق لمراجعة تفاصيل الطلب';
      end if;
    end if;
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
create function pg_temp.test_rotate() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
  cat text;
  shop text;
  phase text;
  previous_slot text;
  chosen now.order_push_variants%rowtype;
begin
  phase := case when tg_op='UPDATE' then 'confirmed_preparing' else new.data->>'status' end;
  select c.slug, coalesce(nullif(trim(o.store_name_ar_snapshot),''),s.name_ar)
    into cat,shop from pg_temp.test_orders o join now.stores s on s.id=o.store_id
    join now.store_categories c on c.id=s.category_id
    where o.id=new.resource_id and o.user_id=new.user_id;
  if cat is null or cat not in ('restaurants','supermarket','personal-care','bookstores','request-anything') then return new; end if;
  -- Serialize only a single customer's category/stage when grouped orders arrive together.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || cat || phase, 257));
  select o.data->>'copySlot' into previous_slot from pg_temp.test_queue o
    where o.user_id=new.user_id and o.resource_type='order'
      and o.data->>'copyCategory'=cat and o.data->>'copyStage'=phase
    order by o.data->>'copyAt' desc,o.id desc limit 1;
  select * into chosen from now.order_push_variants v
    where v.category_slug=cat and v.stage=phase and v.enabled
    order by case when previous_slot is null then random()
      when v.slot>case when previous_slot ~ '^[0-9]{1,3}$' then previous_slot::int else 0 end
      then v.slot else v.slot+1000 end limit 1;
  if found then
    new.title := replace(chosen.title,'{store}',coalesce(shop,'المتجر'));
    new.body := replace(chosen.body,'{store}',coalesce(shop,'المتجر'));
    new.data := new.data || jsonb_build_object('copySlot',chosen.slot,'copyCategory',cat,'copyStage',phase,'copyAt',extract(epoch from clock_timestamp()));
  end if;
  return new;
end $fn$;
revoke all on function pg_temp.test_rotate() from public, anon, authenticated;

create trigger rotate_order_copy_insert before insert on pg_temp.test_queue
for each row when (new.resource_type='order' and new.notification_category='orders'
  and new.event_key in ('status:confirmed','status:preparing','status:out_for_delivery','status:delivered'))
execute function pg_temp.test_rotate();
create trigger rotate_order_copy_merge before update of event_key on pg_temp.test_queue
for each row when (new.resource_type='order' and new.notification_category='orders'
  and old.event_key='status:confirmed' and new.event_key='status:preparing')
execute function pg_temp.test_rotate();
do $check$
declare i int; n int;
begin
  for i in 1..11 loop
    insert into test_orders(user_id,store_id,store_name_ar_snapshot,status)
    select distinct on (c.slug) '00000000-0000-4000-8000-000000000001'::uuid,s.id,'اختبار','pending'
    from now.stores s join now.store_categories c on c.id=s.category_id
    where c.slug in ('restaurants','supermarket','personal-care','bookstores','request-anything');
    update test_orders set status='confirmed' where status='pending';
    update test_orders set status='preparing' where status='confirmed';
    update test_orders set status='out_for_delivery' where status='preparing';
    update test_orders set status='delivered' where status='out_for_delivery';
    insert into test_orders(user_id,store_id,store_name_ar_snapshot,status)
    select distinct on (c.slug) '00000000-0000-4000-8000-000000000002'::uuid,s.id,'اختبار','pending'
    from now.stores s join now.store_categories c on c.id=s.category_id
    where c.slug in ('restaurants','supermarket','personal-care','bookstores','request-anything');
    update test_orders set status='confirmed' where status='pending';
    update test_queue set status='sent',attempt_count=1 where event_key='status:confirmed';
    update test_orders set status='preparing' where status='confirmed';
    update test_orders set status='cancelled' where status='preparing';
  end loop;
  select count(*) into n from (select data->>'copyCategory',data->>'copyStage'
    from test_queue where data ? 'copySlot' group by 1,2 having count(distinct title)=10 and count(*)=11) a;
  if n<>25 or (select count(*) from test_queue)<>330 or exists(
    select from test_queue where body like '%{store}%' or title like '%{store}%'
    or data->>'url' is distinct from '/order-success?id='||resource_id::text
    or (event_key='status:cancelled' and data ? 'copySlot')
  ) then raise exception 'Copy check failed: % groups',n; end if;
  truncate test_queue;
  insert into test_orders(store_id,store_name_ar_snapshot,status,cancellation_reason)
    select s.id,'اختبار','pending',r.reason from
      (select id from now.stores where category_id=(select id from now.store_categories where slug='restaurants') limit 1) s
      cross join (values ('customer_cancelled_before_confirmation'),('المطعم ألغى الطلب'),('المنتج مش متوفر'),('مشكلة تشغيلية'),('الطلب متكرر'),('الغي')) r(reason);
  update test_orders set status='cancelled' where status='pending';
  if (select count(distinct title) from test_queue)<>6 or not exists(select from test_queue where body like '%ومقدرناش%')
     or exists(select from test_queue where body like '%ومنقدرناش%') then raise exception 'Wrong cancellation copy'; end if;
end $check$;
drop function pg_temp.test_rotate() cascade;
drop function pg_temp.test_order_copy() cascade;