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
  assert.deepEqual(batches[0].map(e=>e.kind),['open','screen','store','cart','screen','checkout']);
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
    randomUUID:()=>String(++seq),Platform:{OS:'ios'}};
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
