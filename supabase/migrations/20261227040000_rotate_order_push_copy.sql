create table now.order_push_variants (
  category_slug text not null,
  stage text not null check(stage in ('confirmed','preparing','out_for_delivery','delivered','confirmed_preparing')),
  slot smallint not null check(slot between 1 and 999),
  title text not null check(length(trim(title)) between 1 and 90),
  body text not null check(length(trim(body)) between 1 and 220),
  enabled boolean not null default true,
  primary key(category_slug,stage,slot),
  foreign key(category_slug,stage) references now.order_push_copy(category_slug,stage) on delete cascade,
  unique(category_slug,stage,title)
);
alter table now.order_push_variants enable row level security;
revoke all on now.order_push_variants from public,anon,authenticated;
insert into now.order_push_variants(category_slug,stage,slot,title,body) values
('restaurants','confirmed',1,'الجوع بدأ يعد تنازلي 😋','طلبك من {store} اتأكد خلاص'),
('restaurants','confirmed',2,'اختيار يفتح النفس 👌','{store} أكّد طلبك، هنقولك لما يبدأ التجهيز'),
('restaurants','confirmed',3,'حسمنا سؤال هناكل إيه؟','طلبك من {store} اتأكد'),
('restaurants','confirmed',4,'اتفقنا على أكلة حلوة 💚','تم تأكيد طلبك من {store}'),
('restaurants','confirmed',5,'كده المنيو يتقفل 😂','طلبك من {store} اتأكد، سيب الباقي علينا'),
('restaurants','confirmed',6,'يا سلام عالاختيار!','{store} أكّد طلبك'),
('restaurants','confirmed',7,'جبت من الآخر 😎','طلبك من {store} اتأكد، تابع حالته من هنا'),
('restaurants','confirmed',8,'هنطلب منين؟ اتحلّت','طلبك من {store} اتأكد بنجاح'),
('restaurants','confirmed',9,'أول خطوة للبَسطة 😋','{store} أكّد طلبك خلاص'),
('restaurants','confirmed',10,'طلبك اتأكد يا جميل','اختياراتك من {store} اتسجّلت، وهنبلّغك مع بداية التجهيز'),
('restaurants','preparing',1,'ريحة الأكل وصلتلك؟ 👀','{store} بيحضّر طلبك دلوقتي'),
('restaurants','preparing',2,'المطبخ اشتغل 👨‍🍳','بدأ تجهيز طلبك في {store}'),
('restaurants','preparing',3,'أحلى خبر وإنت جعان','{store} بدأ يحضّر أكلك'),
('restaurants','preparing',4,'الطلب دخل المطبخ','فريق {store} شغّال على طلبك دلوقتي'),
('restaurants','preparing',5,'الطباخ استلم الراية 🏁','وجبتك بتتجهّز في {store}'),
('restaurants','preparing',6,'أكلك تحت التحضير 😋','{store} بدأ التجهيز، هنقولك لما الطلب يخرج'),
('restaurants','preparing',7,'دلوقتي دور الشيف','طلبك من {store} بيتحضّر'),
('restaurants','preparing',8,'حاجة حلوة بتتجهّز','{store} بدأ في طلبك، خليك متابع'),
('restaurants','preparing',9,'في المطبخ حاليًا 🍴','بيحضّروا طلبك في {store}'),
('restaurants','preparing',10,'يا ترى هتشارك حد؟ 😂','طلبك من {store} بيتجهّز دلوقتي'),
('restaurants','out_for_delivery',1,'قوم اغسل إيدك 😂','أكلك من {store} خرج للتوصيل'),
('restaurants','out_for_delivery',2,'جهّز السفرة 🍽️','طلبك من {store} في الطريق ليك'),
('restaurants','out_for_delivery',3,'الأكل اتحرّك!','المندوب خرج بطلبك من {store}'),
('restaurants','out_for_delivery',4,'خلّي عينك عالتليفون 📱','طلبك من {store} خرج للتوصيل والمندوب ممكن يكلمك'),
('restaurants','out_for_delivery',5,'ناقص بس تختار هتتفرج على إيه','أكلك من {store} في الطريق'),
('restaurants','out_for_delivery',6,'من المطبخ للطريق 🛵','طلبك من {store} خرج مع المندوب'),
('restaurants','out_for_delivery',7,'هات طبقك المفضّل','الأكل من {store} خرج للتوصيل'),
('restaurants','out_for_delivery',8,'أكلك جاي لك 😋','المندوب في الطريق بطلبك من {store}'),
('restaurants','out_for_delivery',9,'جهّز مكان للأكلة دي','طلبك من {store} اتحرّك ناحيتك'),
('restaurants','out_for_delivery',10,'هنوصل لحد عندك 🛵','طلبك من {store} خرج للتوصيل، خليك قريب من موبايلك'),
('restaurants','delivered',1,'محدش يطلب منك حتة 🤫','طلبك من {store} وصل، بالهنا والشفا'),
('restaurants','delivered',2,'بالهنا يا جميل 💚','تم تسليم طلبك من {store}'),
('restaurants','delivered',3,'اللحظة اللي مستنيها 😋','أكلك من {store} وصل، استمتع بكل لقمة'),
('restaurants','delivered',4,'أحلى وقت في اليوم','طلبك من {store} اتسلّم، بالهنا عليك'),
('restaurants','delivered',5,'يلا نسمّي ونبدأ 🍴','طلبك من {store} وصل'),
('restaurants','delivered',6,'صوّر قبل أول لقمة 📸','تم توصيل طلبك من {store}، بالهنا'),
('restaurants','delivered',7,'آخر محطة.. سفرتك','طلبك من {store} وصل، ألف هنا'),
('restaurants','delivered',8,'الأكل وصل يا جماعة!','تم تسليم طلبك من {store}، بالهنا والشفا'),
('restaurants','delivered',9,'وقت الأكل بقى','طلبك من {store} اتسلّم، سيب الموبايل واستمتع'),
('restaurants','delivered',10,'ألف هنا وشفا ❤️','وصلنا لك طلبك من {store}'),
('restaurants','confirmed_preparing',1,'المطبخ استلم طلبك','طلبك من {store} اتأكد وبيتجهّز دلوقتي'),
('restaurants','confirmed_preparing',2,'الأكل اتأكد وبيتجهّز','طلبك من {store} اتأكد، وبدأنا نحضّره'),
('restaurants','confirmed_preparing',3,'الشيف دخل الصورة 👨‍🍳','طلبك من {store} اتأكد ودخل مرحلة التجهيز'),
('restaurants','confirmed_preparing',4,'طلبك اتأكد يا أكّيل','طلبك من {store} اتأكد، والتجهيز شغّال'),
('restaurants','confirmed_preparing',5,'الجوع لقى حل 😋','طلبك من {store} اتأكد وبدأ تحضيره'),
('restaurants','confirmed_preparing',6,'اتأكدنا وبدأنا','طلبك من {store} اتأكد وبيتجهّز، هنبلّغك لما يخرج'),
('restaurants','confirmed_preparing',7,'أحلى خبر من المطبخ','طلبك من {store} اتأكد، وبدأنا نجهّز اختياراتك'),
('restaurants','confirmed_preparing',8,'اختيارك دخل المطبخ','طلبك من {store} اتأكد وبدأنا فيه خلاص'),
('restaurants','confirmed_preparing',9,'جبتها في وقتها 🍴','طلبك من {store} اتأكد والتجهيز بدأ، تابع طلبك من هنا'),
('restaurants','confirmed_preparing',10,'من المنيو للمطبخ','طلبك من {store} اتأكد وبدأنا نجهّزه ليك'),
('bookstores','confirmed',1,'سيب مشوار المكتبة علينا 📚','طلبك من {store} اتأكد، ركّز إنت في اللي وراك'),
('bookstores','confirmed',2,'شطبنا بند من قايمتك','أكدنا طلبك من {store}'),
('bookstores','confirmed',3,'القلم في إيدك والمشوار علينا','طلبك من {store} اتأكد'),
('bookstores','confirmed',4,'اتأكد يا نجم ⭐','طلب المكتبة من {store} اتأكد، تابع حالته من هنا'),
('bookstores','confirmed',5,'كمّل من آخر سطر','طلبك من {store} اتأكد خلاص'),
('bookstores','confirmed',6,'حطّينا علامة صح ✅','طلبك من {store} اتأكد، هنبلّغك مع بداية التجهيز'),
('bookstores','confirmed',7,'مشوار أقل ووقت أكتر','أكدنا طلبك من {store}، خليك في اللي بتعمله'),
('bookstores','confirmed',8,'أول صفحة خلصت','طلب المكتبة اتأكد من {store}'),
('bookstores','confirmed',9,'المكتبة على الخط ✏️','طلبك من {store} اتأكد'),
('bookstores','confirmed',10,'تمام يا بطل','طلبك من {store} اتأكد، والباقي علينا'),
('bookstores','preparing',1,'إحنا بنجهّز وإنت كمّل','{store} بدأت تحضّر طلبك'),
('bookstores','preparing',2,'المكتبة مسكت القايمة 📝','بدأ تجهيز طلبك في {store}'),
('bookstores','preparing',3,'كل تفصيلة في الحسبان','{store} بتجهّز طلبك حسب اختياراتك'),
('bookstores','preparing',4,'التجهيز بدأ يا نجم','طلبك دلوقتي بيتحضّر في {store}'),
('bookstores','preparing',5,'وفّر وقتك للي وراك','فريق {store} بدأ تجهيز طلبك'),
('bookstores','preparing',6,'دور المكتبة دلوقتي','طلبك من {store} بيتجهّز'),
('bookstores','preparing',7,'من غير ما تقطع تركيزك','{store} بدأت في طلبك وهنقولك لما يخرج'),
('bookstores','preparing',8,'سيب التفاصيل علينا 📚','بنحضّر طلبك من {store} دلوقتي'),
('bookstores','preparing',9,'شغّالين على طلبك ✍️','فريق {store} بيجهّز اللي طلبته'),
('bookstores','preparing',10,'نقطة ومن أول السطر','تجهيز طلبك في {store} بدأ'),
('bookstores','out_for_delivery',1,'كمّل اللي في إيدك','طلبك من {store} خرج للتوصيل'),
('bookstores','out_for_delivery',2,'المكتبة جاية لحد عندك 📚','المندوب في الطريق بطلبك من {store}'),
('bookstores','out_for_delivery',3,'من المكتبة لبابك','طلبك من {store} اتحرّك مع المندوب'),
('bookstores','out_for_delivery',4,'جاهز تستلم؟','طلب المكتبة خرج للتوصيل، خلّي موبايلك قريب'),
('bookstores','out_for_delivery',5,'فاصل صغير للخبر ده 📢','طلبك من {store} في الطريق'),
('bookstores','out_for_delivery',6,'مفيش نزلة للمكتبة النهارده','المندوب خرج بطلبك من {store}'),
('bookstores','out_for_delivery',7,'محتاجينك على الخط 📱','طلبك من {store} في السكة والمندوب ممكن يتصل بيك'),
('bookstores','out_for_delivery',8,'طلبك خلص تجهيز','المندوب اتحرّك من {store} بطلبك'),
('bookstores','out_for_delivery',9,'قرّبنا نقفل المشوار','طلبك من {store} خرج للتوصيل'),
('bookstores','out_for_delivery',10,'من غير طابور ولا مشوار','طلب المكتبة من {store} في الطريق ليك'),
('bookstores','delivered',1,'يلا ننجز 💪','طلبك من {store} وصل، بالتوفيق في اللي جاي'),
('bookstores','delivered',2,'بالتوفيق يا نجم ⭐','سلّمنا لك طلبك من {store}'),
('bookstores','delivered',3,'المشوار خلص.. دورك تبدأ','طلب المكتبة من {store} وصل'),
('bookstores','delivered',4,'صفحة جديدة 📖','تم تسليم طلبك من {store}، يومك كله إنجاز'),
('bookstores','delivered',5,'علامة صح كمان ✅','طلبك من {store} اتسلّم'),
('bookstores','delivered',6,'وصلت حاجات المكتبة','استلمت طلبك من {store}، ربنا يسهّل لك اللي جاي'),
('bookstores','delivered',7,'معاك لآخر سطر','طلبك من {store} وصل، بالتوفيق'),
('bookstores','delivered',8,'المكتبة وصلت لحد عندك','تم توصيل طلبك من {store}'),
('bookstores','delivered',9,'مهمة المكتبة تمت 📚','وصلنا طلبك من {store}، شد حيلك يا بطل'),
('bookstores','delivered',10,'بداية موفّقة 💚','طلبك من {store} اتسلّم، جاهز للي بعده؟'),
('bookstores','confirmed_preparing',1,'المكتبة بدأت في طلبك','طلبك من {store} اتأكد وبيتجهّز دلوقتي'),
('bookstores','confirmed_preparing',2,'اتأكد وبيتجهّز ✏️','طلبك من {store} اتأكد، وبدأنا نحضّره'),
('bookstores','confirmed_preparing',3,'خلي تركيزك في اللي وراك','طلبك من {store} اتأكد ودخل مرحلة التجهيز'),
('bookstores','confirmed_preparing',4,'المشوار علينا يا نجم','طلبك من {store} اتأكد، والتجهيز شغّال'),
('bookstores','confirmed_preparing',5,'أول خطوة تمت ✅','طلبك من {store} اتأكد وبدأ تحضيره'),
('bookstores','confirmed_preparing',6,'طلب المكتبة اتأكد','طلبك من {store} اتأكد وبيتجهّز، هنبلّغك لما يخرج'),
('bookstores','confirmed_preparing',7,'المكتبة استلمت التفاصيل','طلبك من {store} اتأكد، وبدأنا نجهّز اختياراتك'),
('bookstores','confirmed_preparing',8,'جاهزين ننجز 📚','طلبك من {store} اتأكد وبدأنا فيه خلاص'),
('bookstores','confirmed_preparing',9,'كمّل شغلك وإحنا نجهّز','طلبك من {store} اتأكد والتجهيز بدأ، تابع طلبك من هنا'),
('bookstores','confirmed_preparing',10,'المكتبة بتجهّز طلبك','طلبك من {store} اتأكد وبدأنا نجهّزه ليك'),
('supermarket','confirmed',1,'خليك بالبيجامة عادي 😂','طلب مارت اتأكد ومش محتاج تنزل'),
('supermarket','confirmed',2,'المشوار ده علينا','أكدنا طلب مارت، وقايمة مشترياتك معانا'),
('supermarket','confirmed',3,'من غير لف عالرفوف 🛒','طلبك من مارت اتأكد'),
('supermarket','confirmed',4,'كده القايمة تمام','أكدنا طلب مارت، هنقولك لما نبدأ نجمعه'),
('supermarket','confirmed',5,'وفّر النزلة دي','مشترياتك من مارت اتأكدت'),
('supermarket','confirmed',6,'السلة اتعتمدت ✅','طلب مارت اتأكد، تابع تفاصيله من هنا'),
('supermarket','confirmed',7,'من الكنبة لمارت','طلبك اتأكد، سيب مشوار مارت علينا'),
('supermarket','confirmed',8,'ولا مفاتيح ولا مشوار','طلب مارت اتأكد وإنت في مكانك'),
('supermarket','confirmed',9,'حسابات القايمة خلصت 📝','طلبك من مارت اتأكد خلاص'),
('supermarket','confirmed',10,'شطبنا مشوار من يومك','طلب مارت اتأكد، خليك في اللي بتعمله'),
('supermarket','preparing',1,'بنلفّ لك بين الرفوف 🛒','بدأنا نجمع طلب مارت صنف صنف'),
('supermarket','preparing',2,'القايمة في إيدنا','فريق مارت بدأ يجهّز مشترياتك'),
('supermarket','preparing',3,'أول لفة في مارت','بدأنا نلمّ طلبك من الرفوف'),
('supermarket','preparing',4,'صنف ورا صنف','بنجمّع مشترياتك من مارت دلوقتي'),
('supermarket','preparing',5,'السلة بتتملي 👀','طلب مارت دخل مرحلة التجهيز'),
('supermarket','preparing',6,'إنت اختارت وإحنا بنجمّع','بنجهّز طلب مارت بالكميات اللي طلبتها'),
('supermarket','preparing',7,'بدأنا مشوارك','فريق مارت بيجمّع الأصناف اللي اخترتها'),
('supermarket','preparing',8,'دورنا عالرفوف','بنحضّر مشترياتك من مارت، هنبلّغك لما تتحرّك'),
('supermarket','preparing',9,'كل صنف له مكانه','بدأنا تجميع طلبك من مارت'),
('supermarket','preparing',10,'مارت شغّال على طلبك','بنجمع اللي في قايمتك دلوقتي 🛒'),
('supermarket','out_for_delivery',1,'فضّي مكان للمشتريات 🛍️','طلب مارت خرج للتوصيل'),
('supermarket','out_for_delivery',2,'الشيل علينا 💪','المندوب في الطريق بمشترياتك من مارت'),
('supermarket','out_for_delivery',3,'من الرف لحد عندك','طلب مارت اتحرّك مع المندوب'),
('supermarket','out_for_delivery',4,'مشترياتك جاية لك 🛵','طلبك من مارت خرج للتوصيل، خلّي تليفونك قريب'),
('supermarket','out_for_delivery',5,'الشنط اتحرّكت','مشتريات مارت في الطريق ليك'),
('supermarket','out_for_delivery',6,'المشوار في آخر مرحلة','طلب مارت خرج مع المندوب'),
('supermarket','out_for_delivery',7,'مين هيستلم الشنط؟ 👀','مشترياتك من مارت في السكة، خليك متاح'),
('supermarket','out_for_delivery',8,'مارت على الطريق','المندوب خرج بطلبك وممكن يتصل بيك'),
('supermarket','out_for_delivery',9,'من غير ما تشيل هم الشيل','طلب مارت في الطريق لحد عندك'),
('supermarket','out_for_delivery',10,'خلّصنا التجميع 🛒','مشترياتك خرجت من مارت للتوصيل'),
('supermarket','delivered',1,'أهو مشوار واتشال من عليك 😌','طلب مارت وصل لحد عندك'),
('supermarket','delivered',2,'دورك في ترتيب الشنط','مشتريات مارت وصلت، تقدر تراجع القايمة من هنا'),
('supermarket','delivered',3,'القايمة وصلت للبيت 💚','تم تسليم طلبك من مارت'),
('supermarket','delivered',4,'مشوار مارت خلص','مشترياتك اتسلّمت، شكرًا إنك طلبت مننا'),
('supermarket','delivered',5,'من السلة لبابك 🛍️','وصلنا لك مشترياتك من مارت'),
('supermarket','delivered',6,'وفّرنا عليك النزلة','طلب مارت اتسلّم، استمتع بوقتك'),
('supermarket','delivered',7,'الشنط وصلت!','تم توصيل طلب مارت، الأصناف والكميات في تفاصيل الطلب'),
('supermarket','delivered',8,'كده مارت تمام ✅','مشترياتك وصلت لحد عندك'),
('supermarket','delivered',9,'مهمة التسوّق تمت','سلّمنا لك طلب مارت، تقدر تراجع تفاصيله هنا'),
('supermarket','delivered',10,'كل مشوار وإنت مرتاح','طلبك من مارت وصل، يومك سعيد 💚'),
('supermarket','confirmed_preparing',1,'قايمتك وصلت لمارت','طلب مارت اتأكد وبيتجهّز دلوقتي'),
('supermarket','confirmed_preparing',2,'اتأكدنا وبدأنا نجمع 🛒','طلب مارت اتأكد، وبدأنا نحضّره'),
('supermarket','confirmed_preparing',3,'خليك مرتاح مكانك','طلب مارت اتأكد ودخل مرحلة التجهيز'),
('supermarket','confirmed_preparing',4,'مارت استلم القايمة','طلب مارت اتأكد، والتجهيز شغّال'),
('supermarket','confirmed_preparing',5,'مشوارك بدأ من غيرك','طلب مارت اتأكد وبدأ تحضيره'),
('supermarket','confirmed_preparing',6,'طلب مارت اتأكد','طلب مارت اتأكد وبيتجهّز، هنبلّغك لما يخرج'),
('supermarket','confirmed_preparing',7,'سيب لفة الرفوف علينا','طلب مارت اتأكد، وبدأنا نجهّز اختياراتك'),
('supermarket','confirmed_preparing',8,'بنلمّ لك الطلب 🛍️','طلب مارت اتأكد وبدأنا فيه خلاص'),
('supermarket','confirmed_preparing',9,'سلة مارت اتأكدت','طلب مارت اتأكد والتجهيز بدأ، تابع طلبك من هنا'),
('supermarket','confirmed_preparing',10,'مشترياتك بتتجهّز','طلب مارت اتأكد وبدأنا نجهّزه ليك'),
('personal-care','confirmed',1,'الدلع مش رفاهية ✨','طلب العناية اتأكد، وسيب الباقي علينا'),
('personal-care','confirmed',2,'وقت لنفسك 💚','أكدنا طلب العناية، تابع حالته من هنا'),
('personal-care','confirmed',3,'اختياراتك معانا','طلب العناية اتأكد، هنقولك لما يبدأ التجهيز'),
('personal-care','confirmed',4,'حاجة حلوة ليك','طلبك من قسم العناية اتأكد'),
('personal-care','confirmed',5,'اهتمامك بنفسك يهمّنا','أكدنا طلب العناية بتاعك'),
('personal-care','confirmed',6,'روتينك له أولوية','طلب العناية اتأكد خلاص'),
('personal-care','confirmed',7,'خد وقتك، المشوار علينا','طلبك من العناية اتأكد'),
('personal-care','confirmed',8,'اختيار على ذوقك ✨','طلب العناية اتأكد، هنبلّغك بالجديد'),
('personal-care','confirmed',9,'عناية من غير مشوار','أكدنا طلبك من قسم العناية'),
('personal-care','confirmed',10,'بدأنا بأول خطوة','طلب العناية اتأكد، وتفاصيله هنا'),
('personal-care','preparing',1,'بنجهّز اختياراتك ✨','طلب العناية دخل مرحلة التجهيز'),
('personal-care','preparing',2,'كل حاجة بحسابها','بدأنا نجهّز المنتجات اللي اخترتها من العناية'),
('personal-care','preparing',3,'شوية اهتمام بالتفاصيل','طلب العناية بيتحضّر دلوقتي'),
('personal-care','preparing',4,'وقتك ليك والمشوار لينا','بدأ تجهيز طلب العناية'),
('personal-care','preparing',5,'اللي اخترته بيتجهّز','فريق العناية بدأ يحضّر طلبك'),
('personal-care','preparing',6,'حاجة ليك بتتحضّر 💚','بدأنا في طلب العناية، هنبلّغك لما يخرج'),
('personal-care','preparing',7,'بنرتّب طلبك','اختياراتك من قسم العناية بتتجهّز دلوقتي'),
('personal-care','preparing',8,'تفاصيل صغيرة تفرق ✨','بنحضّر لك طلب العناية'),
('personal-care','preparing',9,'سيبها علينا','طلبك من العناية بيتجهّز، تابع حالته من هنا'),
('personal-care','preparing',10,'بدأنا التحضير','بنجمع اختياراتك من قسم العناية'),
('personal-care','out_for_delivery',1,'روتينك في الطريق ✨','طلب العناية خرج للتوصيل'),
('personal-care','out_for_delivery',2,'اختياراتك اتحرّكت','المندوب خرج بطلب العناية، خلّي موبايلك قريب'),
('personal-care','out_for_delivery',3,'العناية لحد بابك','طلبك خرج للتوصيل والمندوب ممكن يكلمك'),
('personal-care','out_for_delivery',4,'حاجة حلوة في السكة','المندوب في الطريق بطلب العناية'),
('personal-care','out_for_delivery',5,'جهّز مكان لاختياراتك','طلبك من العناية خرج مع المندوب'),
('personal-care','out_for_delivery',6,'المشوار علينا 🛵','طلب العناية اتحرّك ناحيتك'),
('personal-care','out_for_delivery',7,'خلّيك قريب من الموبايل','طلب العناية في الطريق، المندوب ممكن يتصل بيك'),
('personal-care','out_for_delivery',8,'طلبك خلص تجهيز ✨','اختياراتك من العناية خرجت للتوصيل'),
('personal-care','out_for_delivery',9,'جايين لحد عندك','المندوب اتحرّك بطلب العناية'),
('personal-care','out_for_delivery',10,'من العناية لبابك','طلبك في السكة مع المندوب'),
('personal-care','delivered',1,'دلوقتي وقتك إنت ✨','طلب العناية وصل، استمتع بوقتك'),
('personal-care','delivered',2,'وصلت اختياراتك 💚','تم تسليم طلب العناية'),
('personal-care','delivered',3,'شوية وقت لنفسك','طلبك من العناية اتسلّم، يومك جميل'),
('personal-care','delivered',4,'العناية وصلت لحد عندك','سلّمنا لك طلبك، شكرًا لثقتك فينا'),
('personal-care','delivered',5,'المشوار خلص','طلب العناية وصل، والباقي على ذوقك'),
('personal-care','delivered',6,'كل حاجة في إيدك دلوقتي','تم توصيل طلب العناية، تفاصيله هنا'),
('personal-care','delivered',7,'وقت الروتين المفضّل','طلب العناية اتسلّم، استمتع بلحظتك'),
('personal-care','delivered',8,'اهتم بنفسك يا جميل','وصلنا لك طلب العناية 💚'),
('personal-care','delivered',9,'حاجة حلوة في يومك','طلبك من العناية وصل لحد عندك'),
('personal-care','delivered',10,'يومك أحلى ✨','تم تسليم طلب العناية، شكرًا لاختيارك ناڤينتي ناو'),
('personal-care','confirmed_preparing',1,'اتأكدنا وبدأنا التجهيز','طلب العناية اتأكد وبيتجهّز دلوقتي'),
('personal-care','confirmed_preparing',2,'دورنا نهتم بالتفاصيل','طلب العناية اتأكد، وبدأنا نحضّره'),
('personal-care','confirmed_preparing',3,'طلب العناية اتأكد ✨','طلب العناية اتأكد ودخل مرحلة التجهيز'),
('personal-care','confirmed_preparing',4,'اختياراتك وصلت لنا','طلب العناية اتأكد، والتجهيز شغّال'),
('personal-care','confirmed_preparing',5,'بدأنا نجهّز طلبك','طلب العناية اتأكد وبدأ تحضيره'),
('personal-care','confirmed_preparing',6,'عناية على ذوقك','طلب العناية اتأكد وبيتجهّز، هنبلّغك لما يخرج'),
('personal-care','confirmed_preparing',7,'اهتمام من أول خطوة','طلب العناية اتأكد، وبدأنا نجهّز اختياراتك'),
('personal-care','confirmed_preparing',8,'حاجة مخصوص ليك 💚','طلب العناية اتأكد وبدأنا فيه خلاص'),
('personal-care','confirmed_preparing',9,'العناية في مرحلة التجهيز','طلب العناية اتأكد والتجهيز بدأ، تابع طلبك من هنا'),
('personal-care','confirmed_preparing',10,'سيب المشوار علينا','طلب العناية اتأكد وبدأنا نجهّزه ليك');
create function now.rotate_order_copy() returns trigger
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
    into cat,shop from now.orders o join now.stores s on s.id=o.store_id
    join now.store_categories c on c.id=s.category_id
    where o.id=new.resource_id and o.user_id=new.user_id;
  if cat is null or cat not in ('restaurants','supermarket','personal-care','bookstores') then return new; end if;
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
end $fn$;
revoke all on function now.rotate_order_copy() from public, anon, authenticated;

create trigger rotate_order_copy_insert before insert on now.customer_notification_outbox
for each row when (new.resource_type='order' and new.notification_category='orders'
  and new.event_key in ('status:confirmed','status:preparing','status:out_for_delivery','status:delivered'))
execute function now.rotate_order_copy();
create trigger rotate_order_copy_merge before update of event_key on now.customer_notification_outbox
for each row when (new.resource_type='order' and new.notification_category='orders'
  and old.event_key='status:confirmed' and new.event_key='status:preparing')
execute function now.rotate_order_copy();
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
  if cat is null or cat not in ('restaurants','supermarket','personal-care','bookstores') then return new; end if;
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
    where c.slug in ('restaurants','supermarket','personal-care','bookstores');
    update test_orders set status='confirmed' where status='pending';
    update test_orders set status='preparing' where status='confirmed';
    update test_orders set status='out_for_delivery' where status='preparing';
    update test_orders set status='delivered' where status='out_for_delivery';
    insert into test_orders(user_id,store_id,store_name_ar_snapshot,status)
    select distinct on (c.slug) '00000000-0000-4000-8000-000000000002'::uuid,s.id,'اختبار','pending'
    from now.stores s join now.store_categories c on c.id=s.category_id
    where c.slug in ('restaurants','supermarket','personal-care','bookstores');
    update test_orders set status='confirmed' where status='pending';
    update test_queue set status='sent',attempt_count=1 where event_key='status:confirmed';
    update test_orders set status='preparing' where status='confirmed';
    update test_orders set status='cancelled' where status='preparing';
  end loop;
  select count(*) into n from (select data->>'copyCategory',data->>'copyStage'
    from test_queue where data ? 'copySlot' group by 1,2 having count(distinct title)=10 and count(*)=11) a;
  if n<>20 or (select count(*) from test_queue)<>264 or exists(
    select from test_queue where body like '%{store}%' or title like '%{store}%'
    or data->>'url' is distinct from '/order-success?id='||resource_id::text
    or (event_key='status:cancelled' and data ? 'copySlot')
  ) then raise exception 'Copy check failed: % groups',n; end if;
end $check$;
drop function pg_temp.test_rotate() cascade;
drop function pg_temp.test_order_copy() cascade;