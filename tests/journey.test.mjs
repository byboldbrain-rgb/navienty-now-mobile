import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('journey records only classified screens and catalog identifiers, and respects opt-out',async()=>{
  const source=readFileSync('src/services/journey.ts','utf8');
  const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  const api={}, batches=[];
  const supabase={
    auth:{getSession:async()=>({data:{session:{user:{id:'guest'}}}})},
    rpc:async(name,args)=>{assert.equal(name,'record_journey_v1');batches.push(args.p_events);return {error:null};}
  };
  let seq=0;
  const modules={__esModule:true,supabase,default:{setItem:async()=>{}},randomUUID:()=>String(++seq),
    Platform:{OS:'ios'},useCartStore:{getState:()=>({carts:{}})}};
  const harness=Function('exports','require',js+
    "\nvisitor='guest';return {enter,flush};")(api,()=>modules);
  await api.setMeasurement(true);
  harness.enter('/store/11111111-1111-4111-8111-111111111111');
  harness.enter('/cart-details');
  harness.enter('/search/private-query');
  harness.enter('/checkout');
  await harness.flush();
  assert.deepEqual(batches[0].filter(e=>!['page','dwell','frame'].includes(e.kind)).map(e=>e.kind),['open','screen','store','cart','screen','checkout']);
  assert.equal(JSON.stringify(batches).includes('private-query'),false);
  assert.equal(new Set(batches[0].map(e=>e.sid)).size,1);
  api.measure('lookup',undefined,undefined,0,'  بيتزا  ');
  api.measure('lookup',undefined,undefined,0,'01012345678');
  api.measure('lookup',undefined,undefined,0,'me@example.com');
  api.measure('quote',undefined,undefined,35);
  api.measure('feedback',undefined,undefined,undefined,'delivery');
  await harness.flush();
  assert.deepEqual(batches[1].map(e=>[e.kind,e.detail,e.amount]),[
    ['lookup','بيتزا',0],['quote',undefined,35],['feedback','delivery',undefined],
  ]);
  await api.setMeasurement(false);
  harness.enter('/cart-details');
  await harness.flush();
  assert.equal(batches.length,2);
});

test('only a direct guest login carries the guest open and pending cart',async()=>{
  const js=ts.transpile(readFileSync('src/services/journey.ts','utf8'),
    {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  let seq=0;
  const api={}, modules={__esModule:true,default:{setItem:async()=>{}},
    randomUUID:()=>String(++seq),Platform:{OS:'ios'},useCartStore:{getState:()=>({carts:{}})}};
  const h=Function('exports','require',js+
    "\nreturn {changeVisitor,events:()=>queue};")(api,()=>modules);
  await api.setMeasurement(true);
  h.changeVisitor('guest',true);
  const open=h.events()[0];
  api.measure('cart',undefined,undefined,120);
  h.changeVisitor('account',false);
  const login=h.events().find(e=>e.kind==='open');
  assert.equal(login.guest_open,open.id);
  assert.equal(login.guest_sid,open.sid);
  assert.equal(h.events().find(e=>e.kind==='cart').sid,login.sid);
  h.changeVisitor('other',false);
  assert.equal(h.events()[0].guest_open,undefined);
  h.changeVisitor('guest2',true);
  h.changeVisitor('',false);
  h.changeVisitor('account',false);
  assert.equal(h.events()[0].guest_open,undefined);
  await api.setMeasurement(false);
});

test('foreground time, slow content, private transitions and repeated taps',async()=>{
  const source=readFileSync('src/services/journey.ts','utf8');
  const js=ts.transpile(source,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  const frames=[],api={};
  let seq=0,now=100;
  const mocks={__esModule:true,randomUUID:()=>String(++seq),Platform:{OS:'ios'},
    default:{setItem:async()=>{}},useCartStore:{getState:()=>({carts:{}})}};
  const h=Function('exports','require','Date','requestAnimationFrame',js+
    "\nvisitor='v';return {enter,finishPage,checkpoint,events:()=>queue,ready:()=>{focused={name:screen,ready:true};markReady()}};")(
      api,()=>mocks,{now:()=>now},fn=>frames.push(fn));
  const paint=()=>{while(frames.length)frames.shift()();};
  await api.setMeasurement(true);
  h.enter('/store/private-id');
  now+=2200;h.ready();paint();
  const tap=(x=1)=>{
    const nativeEvent={target:987654321,pageX:1,pageY:2,touches:[{}]};
    api.touchStart({nativeEvent});now+=50;
    api.touchEnd({nativeEvent:{...nativeEvent,pageX:x}});
  };
  tap();tap(50);tap();api.cancelTouch();tap();tap();
  assert.equal(h.events().some(e=>e.kind==='repeat_tap'),false);
  tap();tap();tap();tap();
  h.checkpoint();h.finishPage();
  now+=500000;h.enter('/search/private-text');paint();
  now+=100;h.enter('/cart-details');paint();
  const events=h.events(),by=k=>events.filter(e=>e.kind===k);
  assert.equal(by('slow').length,1);
  assert.equal(by('ready')[0].amount,2200);
  assert.equal(by('repeat_tap').length,1);
  assert.equal(by('dwell').reduce((s,e)=>s+e.amount,0),2750);
  assert.equal(by('page').at(-1).detail,'search');
  assert.equal(by('page').at(-2).detail,undefined);
  assert.doesNotMatch(JSON.stringify(events),/private-|987654321|pageX|pageY/);
  await api.setMeasurement(false);
  tap();tap();tap();paint();
  assert.equal(h.events().length,0);
});

test('capture works across nested targets and skips swipes, quantity changes and multi-touch',async()=>{
  const js=ts.transpile(readFileSync('src/services/journey.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  let now=5000,seq=0;
  const modules={__esModule:true,randomUUID:()=>String(++seq),default:{setItem:async()=>{}},Platform:{OS:'ios'}};
  const api={};
  const h=Function('exports','require','Date',js+
    "\nvisitor='demo';return {enter,events:()=>queue};")(api,()=>modules,{now:()=>now});
  const p=api.tapCaptureProps;
  await api.setMeasurement(true);
  h.enter('/store/menu');
  const attempts=()=>h.events().filter(e=>e.kind==='repeat_tap');
  function tap(x,delay=200,mode='normal'){
    now+=delay;
    const event=(offset)=>({nativeEvent:{touches:mode==='multi'?[{},{}]:[{}],
      changedTouches:[{pageX:x+offset,pageY:410}],target:++seq}});
    p.onTouchStartCapture(event(0));
    if(mode==='swipe')p.onTouchMoveCapture(event(45));
    if(mode==='cancel')p.onTouchCancelCapture();
    now+=45;
    p.onTouchEndCapture(event(1));
    if(mode==='quantity')api.cancelTouch();
  }
  for (const mode of ['swipe','cancel','multi','quantity']) for(let i=0;i<3;i++)tap(110,150,mode);
  tap(110);tap(180);tap(110);tap(111,2000);tap(109);
  assert.equal(attempts().length,0);
  api.cancelTouch();
  tap(112);tap(126,700);tap(105,700);
  assert.equal(attempts().length,1);
  tap(114);tap(115);tap(112);
  assert.equal(attempts().length,1);
  assert.doesNotMatch(JSON.stringify(attempts()),/pageX|pageY|target|410/);
  h.enter('/login');
  tap(130,3500);tap(130);tap(130);
  assert.equal(attempts().length,1);
  await api.setMeasurement(false);
});

test('cart snapshots split products by store without keeping names or stale amounts',async()=>{
  const js=ts.transpile(readFileSync('src/services/journey.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
  const carts={a:{storeId:a,items:[{id:a,price:50.25,quantity:2}]},b:{storeId:b,items:[{id:b,price:99,quantity:1}]}};
  const api={},modules={__esModule:true,randomUUID:()=>String(Math.random()),default:{setItem:async()=>{}},Platform:{OS:'ios'},useCartStore:{getState:()=>({carts})}};
  const h=Function('exports','require',js+"\nvisitor='guest';return {enter,events:()=>queue};")(api,()=>modules);
  await api.setMeasurement(true);
  try {
    h.enter('/cart-details');
    delete carts.a;
    h.enter('/checkout');
    delete carts.b;
    h.enter('/cart-details');
    assert.deepEqual(h.events().filter(e=>['cart','checkout'].includes(e.kind)).map(e=>e.product_id),[a,b,null]);
    assert.deepEqual(h.events().filter(e=>['cart','checkout'].includes(e.kind)).map(e=>e.store_totals),[{[a]:100.5,[b]:99},{[b]:99},undefined]);
  } finally {await api.setMeasurement(false);}
});
