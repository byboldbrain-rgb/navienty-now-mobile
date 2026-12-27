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
  await api.setMeasurement(false);
  harness.enter('/cart-details');
  await harness.flush();
  assert.equal(batches.length,1);
});
