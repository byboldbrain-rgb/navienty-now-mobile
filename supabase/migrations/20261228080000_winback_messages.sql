-- Templates are private. @ stands for the restaurant, # for the dish including the restaurant.
create function now.winback_messages_v1() returns table(audience text,variant integer,headline text,copy text)
language sql immutable set search_path='' as $bank$
 values
 ('risk',0,'إحنا نسينا حاجة؟ 👀','آه صح… #'),
 ('risk',1,'التلاجة قالتلك إيه؟ 😂','لو قالتلك مفيش جديد، جرّب #'),
 ('risk',2,'الحيرة خلصت يا جماعة 📢','الترشيح بتاع النهارده هو #، حد معترض؟'),
 ('risk',3,'المخ بيقول نغيّر 🧠','والقلب بيقول #، هنسمع كلام مين؟'),
 ('risk',4,'سؤال بدرجة واحدة 📝','لو قلنا «ناكل إيه؟» وفكّرت في @، كده إحنا متفقين'),
 ('risk',5,'الأكلة دي ليها جمهور 😌','وإحنا أولهم… إيه رأيك في #؟'),
 ('risk',6,'بلاش نفتح ١٧ منيو 😂','نبدأ بـ@ ولو لقينا اللي في بالنا نقفل على كده'),
 ('risk',7,'هو ده وقته؟ 🤭','بصراحة آه، ده وقت # بامتياز'),
 ('risk',8,'إشارة من الكون ✨','طلعت مننا إحنا، بس برضه… إيه رأيك في @؟'),
 ('risk',9,'عندنا تخمين واحد بس 🔮','نفسك في #؟ قولنا جبناها ولا لأ'),
 ('risk',10,'مين قال لازم نغيّر؟ 🤷','ما دام الاختيار ظبط، نطلب من @ تاني عادي'),
 ('risk',11,'اقتراح من غير مقدمات 👇','#… نزوّد حاجة ولا كده تمام؟'),
 ('risk',12,'المنيو طويل والعمر قصير 😂','نروح على اختيارنا من @ على طول؟'),
 ('risk',13,'أيوه هي دي الفكرة 💡','# وحلقة من المسلسل اللي واقفين عنده'),
 ('risk',14,'اللي في بالك في بالنا 👀','ولو مش في بالك، أهو بقى في بالك… @'),
 ('risk',15,'طب نعمل تصويت؟ 🗳️','إحنا صوتنا لـ@، فاضل صوتك'),
 ('risk',16,'من الآخر كده 😋','لو هنعيد طلب واحد النهارده، يبقى #؟'),
 ('risk',17,'وردنا الآن 🎙️','بعد تفكير دام ثانيتين، بنرشّح لك @'),
 ('risk',18,'نعمل ريبيت؟ 🔁','زي الأغنية اللي مبتزهقش منها… بس المرة دي #'),
 ('risk',19,'الجوع بعت فويس 🎧','سمعناه مرتين، تقريبًا بيقول @'),
 ('inactive',0,'هو إحنا زعلنا بعض؟ 🥹','طب نتصالح على أكلة من @؟'),
 ('inactive',1,'إيه الغيبة الحلوة دي 👋','بقالنا شوية ما قلناش الجملة دي… نطلب من @؟'),
 ('inactive',2,'لسه فاكر الطعم؟ 😋','طب جرّب تفتكر معانا أول لقمة من @'),
 ('inactive',3,'طب نلحق الحلقة؟ 🍿','اختار من @ قبل ما تقضي الحلقة كلها بتختار هتاكل إيه'),
 ('inactive',4,'أخبار الشيف اللي جواك؟ 😂','لو واخد أجازة، منيو @ موجود'),
 ('inactive',5,'سؤال بيقسّم الشلة 🤝','كل واحد بيقول أي حاجة؟ ابعتلهم منيو @ وشوف الردود'),
 ('inactive',6,'لقينا حاجة ناقصة 🧩','القعدة حلوة، بس تخيّل معاها #'),
 ('inactive',7,'هو فيه أحلى من كده؟ 🛋️','قاعد مكانك، فاتح منيو @، وبتفكر تبدأ بإيه'),
 ('inactive',8,'الطبخ مشروع كبير 😂','والنهارده إحنا ميّالين لمشروع أصغر… نطلب من @'),
 ('inactive',9,'يا ترى لسه نفس الاختيار؟ 👀','افتح منيو @ وشوف عينك هتروح على إيه الأول'),
 ('inactive',10,'جالك اقتراح صداقة 💚','من أكلة قديمة تعرفها كويس… #'),
 ('inactive',11,'خُد بريك من «مش عارف» 😅','بص على منيو @، يمكن تلاقي الـ«أيوه هي دي»'),
 ('inactive',12,'رجعنا لفقرة ناكل إيه 🎤','ضيف حلقة النهارده @، والاختيار ليك'),
 ('inactive',13,'مين هياخد أول لقمة؟ 👀','لو طلبت من @، خبّي الأكل من صاحب «هدوق بس»'),
 ('inactive',14,'الفلاش باك اللي بنحبه 🎞️','فاكر آخر مرة طلبت من @؟ نعمل جزء تاني؟'),
 ('inactive',15,'لو الأكل بيتعمله شير 🔗','كنا بعتنالك # بدل الإشعار ده'),
 ('inactive',16,'النهارده دور مين يطبخ؟ 🍳','لو كل الناس اختفت فجأة، جرّب @'),
 ('inactive',17,'في حاجات مبتتنسيش 😌','زي أول لقمة من @… فاكر؟'),
 ('inactive',18,'ابعت دي للجروب 😂','«يا جماعة هنطلب من @، اللي عايز حاجة يتكلم دلوقتي»'),
 ('inactive',19,'نطلع من دوامة المنيوهات؟ 🌀','خلّينا نبدأ بمكان عارفينه… @'),
 ('lost',0,'طب حتى لو مش عشانّا 🥹','عشان خاطر أول لقمة من @… نرجع؟'),
 ('lost',1,'وحشتنا بجد 💚','نرغي بعدين، المهم دلوقتي… لسه بتحب @؟'),
 ('lost',2,'رجوع بعد الفاصل 🎬','والفاصل طول شوية، نبدأ بـ#؟'),
 ('lost',3,'فاكر أول طلب؟ 📝','افتح منيو @ وشوف لو هتختار نفس الحاجة النهارده'),
 ('lost',4,'بص مين جه في بالنا 👀','إنت و@ في جملة واحدة تاني'),
 ('lost',5,'كان يا مكان 🍽️','كان فيه طلب من @… نكتب بقية الحكاية؟'),
 ('lost',6,'اختبار ذاكرة سريع 🧠','من غير ما تفتح المنيو، فاكر كنت بتطلب إيه من @؟'),
 ('lost',7,'إحنا مش جايين نعاتب 😂','إحنا جايين نقولك إن # فكرة تستاهل'),
 ('lost',8,'ينفع نبدأ من الأول؟ 👋','أهلًا، إحنا اللي بنوصّل لك من @ وإنت قاعد مكانك'),
 ('lost',9,'العودة المنتظرة 🎉','مش مسلسل، دي رجعتك لمنيو @'),
 ('lost',10,'فات وقت على آخر لقمة ⏳','نجرب @ تاني ونشوف ذوقنا اتغيّر ولا لأ؟'),
 ('lost',11,'ياما في المنيو حكايات 📖','نفتح صفحة @ ونختار حكاية جديدة؟'),
 ('lost',12,'الرسالة دي بطعم زمان 😋','بس لو عايز الطعم بجد، افتح منيو @'),
 ('lost',13,'صدفة حلوة إننا اتقابلنا 👀','بما إننا هنا بقى… تحب تطلب من @؟'),
 ('lost',14,'نرجع من غير مقدمات؟ 💚','# وكأننا كنا لسه طالبين امبارح'),
 ('lost',15,'لقاء بعد غياب 🥹','إنت ومنيو @… نسيبكم لوحدكم شوية؟'),
 ('lost',16,'طب ما تيجي نفتكر 🤔','إيه أكتر حاجة كانت بتعجبك في @؟'),
 ('lost',17,'مش محتاجين مناسبة 🎈','ممكن نرجع لـ@ عشان نفسنا فيه وخلاص'),
 ('lost',18,'الغايب حجته معاه 😌','واللي جعان من حقه يختار من @ الأول'),
 ('lost',19,'نفتح صفحة جديدة؟ 👀','صفحة @ تحديدًا… والباقي على ذوقك'),
 ('vip_lost',0,'وحشتنا يا صاحب الذوق 💚','السؤال المهم… المعتاد من @ ولا مفاجأة؟'),
 ('vip_lost',1,'خبير المنيو فين؟ 👀','لو حد سألك يطلب إيه من @، هترشّح له إيه؟'),
 ('vip_lost',2,'الطلب المعتاد يا فندم؟ 🤵','ولا نعمل حركة جريئة ونجرّب حاجة تانية من @؟'),
 ('vip_lost',3,'إحنا هنا محتاجين خبرة 😌','افتح منيو @ واختار كأن الشلة كلها معتمدة عليك'),
 ('vip_lost',4,'الأسطورة ترجع إمتى؟ 🏆','إحنا شايفين إن # بداية تليق بالرجوع'),
 ('vip_lost',5,'عارف الطريق من غير خريطة 🗺️','منيو @، أول كام سكرول… ولا حافظ مكان طلبك؟'),
 ('vip_lost',6,'الكبير كبير برضه 👑','مهما جرّبت مطاعم، لسه @ في التوب عندك؟'),
 ('vip_lost',7,'وحشنا حسّك في الاختيار 🫶','ناوي ترجع بـ# ولا عندك خطة تانية؟'),
 ('vip_lost',8,'أحلى رجوع محتاج موسيقى 🎶','شغّل أغنيتك وافتح منيو @… كده المشهد كمل'),
 ('vip_lost',9,'إنت الحكم النهارده ⚖️','إيه اللي يستاهل المركز الأول في منيو @؟'),
 ('vip_lost',10,'لو المنيو عليه امتحان 📝','عندنا إحساس إنك هتقفّله في @'),
 ('vip_lost',11,'نرجّع التشكيلة الأساسية؟ ⚽','#… نزوّد إيه على الطلب؟'),
 ('vip_lost',12,'القعدة ناقصها حد 🥹','إنت طبعًا، بس مش هنقول لأ لو معاك حاجة من @'),
 ('vip_lost',13,'رجوع الكبار ليه أصول 😎','نبدأ بحاجة مضمونة من @ ونسيب التجارب لبعدين؟'),
 ('vip_lost',14,'فاكر الاختيار اللي بيكسب؟ 🏅','لو لسه # في الصدارة، نكرّرها؟'),
 ('vip_lost',15,'نسأل أهل الخبرة بقى 🤝','إيه أحسن توليفة من @ ليوم زي ده؟'),
 ('vip_lost',16,'الكرسي بتاع المخرج فاضي 🎬','إنت تختار من @ وإحنا علينا باقي المشهد'),
 ('vip_lost',17,'عندنا سؤال للذوّاقة 🍽️','لو هتسمّي طلب من @ على اسمك، هيبقى فيه إيه؟'),
 ('vip_lost',18,'إيه رأيك نلعبها كلاسيك؟ ✨','افتح @ وروح على اللي بتحبه من غير ما تبص للباقي'),
 ('vip_lost',19,'مين قدّك في الاختيارات؟ 😏','ارجع لمنيو @ وورّينا ذوقك رايح لفين المرة دي'),
 ('second',0,'هو كان ديت واحد وخلاص؟ 😂','طب ما ندي @ فرصة تانية'),
 ('second',1,'الجزء التاني نزل؟ 🎬','لسه، مستنيينك تختار أبطاله من منيو @'),
 ('second',2,'من أول مرة كده؟ 👀','عرفت طلبك المفضل من @ ولا محتاج تجربة تانية؟'),
 ('second',3,'واحد مش كفاية نحكم 😌','نفتح منيو @ ونجرّب اختيار مختلف؟'),
 ('second',4,'نفس الطلب ولا نغامر؟ 🎲','أول مرة من @ عدّت، التانية نعمل فيها إيه؟'),
 ('second',5,'الجولة التانية يا جماعة 🥊','المرة دي مين هيكسب؟ طلبك الأول ولا حاجة تانية من @؟'),
 ('second',6,'أول مرة ليها رهبة 😂','تاني مرة من @ بقى نختار وإحنا مغمّضين؟'),
 ('second',7,'التجربة الأولى خلصت ✅','دلوقتي وقت السؤال الصعب… نكرّر #؟'),
 ('second',8,'نكمّل من آخر لقمة؟ 😋','ولا نقلب الصفحة ونشوف باقي منيو @؟'),
 ('second',9,'طب وإحنا مالناش إعادة؟ 🔁','لو أول طلب عجبك، @ مستني اختيارك التاني'),
 ('second',10,'أول طلب كان تسخين 🔥','المرة دي نجرّب إيه من @؟'),
 ('second',11,'فيه حاجة عدّت عليك؟ 👀','اللي قلت عليها «المرة الجاية» في منيو @… أهي المرة الجاية'),
 ('second',12,'نقلب الأدوار؟ 🤝','المرة دي خلّي صاحبك يختار من @ وإنت اللي تقول «أي حاجة»'),
 ('second',13,'لسه في أول الحكاية 📖','بدأناها بطلب من @، نكمّلها بإيه؟'),
 ('second',14,'بنسأل لأغراض علمية 🧪','الأكل من @ أحلى أول مرة ولا تاني مرة؟ محتاجين تجربة'),
 ('second',15,'تاني مرة أسهل بكتير 😎','إنت عارف @ دلوقتي، فاضل تختار بس'),
 ('second',16,'المرة دي عندنا اقتراح 💡','افتح منيو @ وابدأ من تحت… يمكن فاتك حاجة'),
 ('second',17,'الطلب الأول ليه مكانته 💚','بس يمكن المفضل بتاعك لسه مستخبي في منيو @'),
 ('second',18,'نلعبها اتنين من اتنين؟ ✌️','لو @ ظبطت معاك أول مرة، نرجع تاني؟'),
 ('second',19,'إحنا اتعرفنا خلاص 👋','ينفع دلوقتي نسألك… ناكل إيه من @؟')
$bank$;
revoke all on function now.winback_messages_v1() from public,anon,authenticated;
-- Offset the weekly sequence per account. Use the scheduled Cairo date, not the preview refresh time.
create function now.winback_variant_v1(u uuid,scheduled timestamptz) returns integer
language sql immutable strict set search_path='' as $v$
 select ((get_byte(uuid_send(u),0)*256 + get_byte(uuid_send(u),1)
  + floor(((scheduled at time zone 'Africa/Cairo')::date-date '2000-01-03')/7.0)::int)%20+20)%20
$v$;
revoke all on function now.winback_variant_v1(uuid,timestamptz) from public,anon,authenticated;
-- Preview only: no push writes or scheduled jobs. Internal rows never go to the client.
create or replace function now.winback_candidates_v1(p_at timestamptz)
returns table(customer uuid,segment text,send_at timestamptz,personal boolean,title text,body text,store_id uuid)
language sql stable security definer set search_path='' set jit=off as $fn$
with recursive day_info as (
 select (p_at at time zone 'Africa/Cairo')::date+
   case when (p_at at time zone 'Africa/Cairo')::time>=time '21:50' then 1 else 0 end d
), history as materialized (
 select o.user_id u,coalesce(o.order_group_id,o.id) oid,min(o.created_at) placed,
  bool_and(o.status='delivered') done,bool_and(coalesce(a.code='el-hadaba' and a.is_active,false)) local_order
 from now.orders o left join now.service_areas a on a.id=o.service_area_id
 where o.user_id is not null and o.created_at<=p_at and o.status not in ('cancelled','awaiting_whatsapp_send')
 group by 1,2
), stats as (
 select u,count(*) n,max(placed) recent from history group by u
 having (array_agg(local_order and done order by placed desc,oid))[1]
), audience as materialized (
 select s.u,case
   when recent<=p_at-interval '720 hours' and n>=5 then 'vip_lost'
   when recent<=p_at-interval '720 hours' then 'lost'
   when recent<=p_at-interval '336 hours' then 'inactive'
   when recent<=p_at-interval '168 hours' then 'risk'
   when n=1 and recent<=p_at-interval '72 hours' then 'second' end bucket,
   p.quiet_hours_enabled quiet,p.quiet_hours_start qs,p.quiet_hours_end qe
 from stats s left join now.customer_notification_preferences p on p.user_id=s.u
 where coalesce(p.offers_enabled,true) and p.marketing_opted_out_at is null
 and exists(select from now.customer_push_subscriptions x where x.user_id=s.u and x.is_active and x.platform in ('ios','android'))
 and not exists(select from now.customer_notification_outbox x where x.user_id=s.u and x.resource_type='campaign'
   and x.template_key='winback_v1' and greatest(x.sent_at,x.created_at)>p_at-interval '7 days')
), restaurant as materialized (
 select h.u,h.oid,h.placed,o.id order_id,s.id shop,s.name_ar restaurant_name
 from history h join now.orders o on o.user_id=h.u and coalesce(o.order_group_id,o.id)=h.oid and o.status='delivered'
 join now.stores s on s.id=o.store_id and s.is_active and not s.is_manually_closed
 join now.store_categories c on c.id=s.category_id and c.slug='restaurants'
 join now.store_service_areas sa on sa.store_id=s.id and sa.service_area_id=o.service_area_id and sa.is_available
 where h.done and h.local_order
), favorite as materialized (
 select distinct on(u) u,shop,restaurant_name from restaurant
 group by u,shop,restaurant_name order by u,count(distinct oid) desc,max(placed) desc,shop
), dishes as materialized (
 select distinct on(r.u) r.u,p.name_ar dish from restaurant r join favorite f using(u,shop)
 join now.order_items i on i.order_id=r.order_id join now.products p on p.id=i.product_id and p.store_id=r.shop
 where p.is_available and p.is_active and not p.is_age_restricted and not p.requires_prescription and length(p.name_ar)<=40
 group by r.u,p.id,p.name_ar order by r.u,count(distinct r.oid) desc,max(r.placed) desc,p.id
), times as (
 select u,placed,extract(hour from placed at time zone 'Africa/Cairo')::int hr from history where done and local_order
), peaks as materialized (
 select distinct on(u) u,hr from times where hr between 12 and 22
 group by u,hr having count(*)>=2 order by u,count(*) desc,max(placed) desc,hr
), windows as materialized (
 select k, (d+time '12:00'+k*interval '30 minutes') at time zone 'Africa/Cairo' scheduled,
   time '12:00'+k*interval '30 minutes' tm, d
 from day_info cross join generate_series(0,20) k
), demand as (
 select hr,count(*) popularity from times group by hr
), people as materialized (
 select a.*,f.shop,f.restaurant_name,dishes.dish,peaks.hr,
   row_number() over(order by peaks.hr is null, coalesce(a.quiet,false) desc,
     a.bucket='vip_lost' desc, a.u) seq
 from audience a join favorite f using(u) left join dishes using(u) left join peaks using(u)
 where a.bucket is not null
), shop_hours as materialized (
 select shop,w.* from (select distinct shop from people) shops cross join windows w
 where scheduled>=p_at+interval '10 minutes'
 and (now.get_store_open_status(shop,scheduled)->>'is_open_now')::boolean
), contacts as materialized (
 select x.user_id,max(greatest(x.sent_at,x.created_at)) last_contact,
   count(*) filter(where (greatest(x.sent_at,x.created_at) at time zone 'Africa/Cairo')::date=d) day_count
 from now.customer_notification_outbox x cross join day_info
 where x.resource_type='campaign' and greatest(x.sent_at,x.created_at)>=p_at-interval '24 hours'
 group by x.user_id
), choices as materialized (
 select p.seq,h.k,h.scheduled,coalesce(p.hr=12+h.k/2,false) tailored,coalesce(popularity,0) popularity
 from people p join shop_hours h using(shop)
 left join demand m on m.hr=12+h.k/2 left join contacts c on c.user_id=p.u
 where (not coalesce(quiet,false) or case when qs<qe then tm<qs or tm>=qe else tm>=qe and tm<qs end)
 and (c.last_contact is null or c.last_contact<=scheduled-interval '3 hours')
 and coalesce(c.day_count,0)<3
), allocation(seq,loads,chosen) as (
 select 0::bigint,'{}'::jsonb,null::int
 union all
 select p.seq,case when pick.k is null then a.loads else
   jsonb_set(a.loads,array[pick.k::text],to_jsonb(pick.used+1)) end,pick.k
 from allocation a join people p on p.seq=a.seq+1
 left join lateral (
   select c.k,coalesce((a.loads->>c.k::text)::int,0) used
   from choices c where c.seq=p.seq and coalesce((a.loads->>c.k::text)::int,0)<15
   order by c.tailored desc,coalesce((a.loads->>c.k::text)::int,0)/sqrt(1+c.popularity),c.popularity desc,c.k limit 1
 ) pick on true
)
select u,bucket,scheduled,tailored,m.headline,
 case when strpos(m.copy,'#')>0 then replace(m.copy,'#',coalesce(nullif(trim(dish),''),'أكلة')||' من '||restaurant_name)
 else replace(m.copy,'@',restaurant_name) end,shop
from allocation a join people using(seq) join choices c using(seq)
join now.winback_messages_v1() m on m.audience=bucket and m.variant=now.winback_variant_v1(u,scheduled)
where c.k=a.chosen
$fn$;
create or replace function now.winback_preview_v1() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if session_user <> 'postgres' or current_setting('role') not in ('none','postgres') or auth.uid() is not null then
   perform now.assert_admin_permission('manage_finance');
 end if;
 with w as materialized (select * from now.winback_candidates_v1(now())),
 groups as (select segment,count(*) n,count(*) filter(where personal) tailored,
   (array_agg(title order by send_at,body))[1] title,(array_agg(body order by send_at,body))[1] body
   from w group by segment),
 slots as (select to_char(send_at at time zone 'Africa/Cairo','DD/MM HH24:MI') slot,count(*) n from w group by 1)
 select jsonb_build_object('library',(select jsonb_object_agg(audience,examples) from (
   select audience,jsonb_agg(jsonb_build_object('title',headline,'body',replace(replace(copy,'@','فريكة'),'#','شاورما من فريكة')) order by variant) examples
   from now.winback_messages_v1() group by audience) lib),'total',(select count(*) from w),'groups',coalesce((select jsonb_agg(groups order by n desc) from groups),'[]'::jsonb),
 'slots',coalesce((select jsonb_agg(slots order by slot) from slots),'[]'::jsonb)) into result;
 return result;
end $fn$;
revoke all on function now.winback_preview_v1() from public,anon;
grant execute on function now.winback_preview_v1() to authenticated;