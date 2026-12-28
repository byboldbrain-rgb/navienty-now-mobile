-- Isolated boundary checks for the dashboard's order grouping.
do $test$
declare passed boolean;
begin
 with fixture as (
 select u as user_id, u*10+n id, null::int order_group_id, now()-age_h*interval '1 hour' created_at,'delivered' status
 from (values(1,1,167),(2,2,168),(3,4,336),(4,5,720)) f(u,qty,age_h)
 cross join lateral generate_series(1,qty) n
 union all select 5,51,50,now(),'delivered'
 union all select 5,52,50,now(),'delivered'
 union all select 6,61,null,now(),'cancelled'
 union all select 4,46,null,now(),'awaiting_whatsapp_send'
 ),
 -- Frequency and recency share one lifetime order history. Do not restrict it to the dashboard window.
 segment_orders as (
   select user_id,coalesce(order_group_id,id) oid,min(created_at) placed
   from fixture
   where user_id is not null and status not in ('cancelled','awaiting_whatsapp_send')
   group by 1,2
 ),
 segment_buyers as (
   select user_id,
     case when count(*)>=5 then 'vip' when count(*)>=2 then 'repeat' else 'first' end tier,
     case when max(placed)<=now()-interval '720 hours' then 'lost'
          when max(placed)<=now()-interval '336 hours' then 'inactive'
          when max(placed)<=now()-interval '168 hours' then 'risk'
          else 'active' end recency
   from segment_orders group by user_id
 ),
 segment_counts as (
   select tier,recency,count(*) n from segment_buyers group by tier,recency
 ),

 expected(user_id,tier,recency) as (values (1,'first','active'),(2,'repeat','risk'),(3,'repeat','inactive'),(4,'vip','lost'),(5,'first','active'))
 select not exists((select * from expected except select * from segment_buyers)
 union all (select * from segment_buyers except select * from expected)) into passed;
 if not passed then raise exception 'segment boundaries failed'; end if;
end $test$;