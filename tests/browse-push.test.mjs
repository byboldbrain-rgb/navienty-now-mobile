import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const shop='11111111-1111-4111-8111-111111111111';
const meal='22222222-2222-4222-8222-222222222222';
const url='/store/'+shop;
function compile(file,extra,mocks){
  const js=ts.transpile(readFileSync(file,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX});
  return Function('exports','require',js+'\n'+extra)({},()=>mocks);
}
test('browse links keep the existing store allowlist and validate product IDs',()=>{
  const route=compile('src/components/push-notifications-bridge.tsx','return resolveNotificationUrl;',{setNotificationHandler(){}});
  const open=(url,browseMealId)=>route({request:{content:{data:{type:'navigation',url,source:'browse_recovery',browseMealId}}}});
  assert.equal(open(url,meal),url+'?mealId='+meal+'&openOptions=1');
  assert.equal(open(url,meal+'&other=1'),url);
  assert.equal(open('https://example.com',meal),null);
  assert.equal(open(url+'?redirect=evil',meal),null);
});
test('only measured empty carts carry a browse area and search rejects contact details',()=>{
  const state={hasHydrated:true,carts:{}};
  const h=compile('src/services/journey.ts',`visitor='test';session='sid';enabled=true;
    return {measure,queue,finish:()=>clearTimeout(timer)};`,{Platform:{OS:'ios'},randomUUID:()=>meal,useCartStore:{getState:()=>state}});
  try{
    h.measure('menu_miss',shop,undefined,undefined,'x@example.com',shop);
    h.measure('menu_visit',shop,undefined,undefined,undefined,shop);
    state.carts={x:{items:[{}]}};
    h.measure('product',shop,meal,undefined,undefined,shop);
    h.measure('menu_visit',shop,undefined,undefined,undefined,shop);
    assert.deepEqual(h.queue.map(e=>e.browse_area),[shop,undefined]);
  } finally {h.finish();}
});
test('only allowed catalog photos enrich marketing pushes',()=>{
  const src=readFileSync('supabase/functions/dispatch-customer-notifications/index.ts','utf8');
  const snippet=src.slice(src.indexOf('  let image: string'),src.indexOf('  let response: Response;',src.indexOf('  let image: string')));
  const build=Function('row','category','targets','order','channelId','notificationData',ts.transpile(snippet,{target:ts.ScriptTarget.ES2022})+';return messages[0]');
  const push=(image,category='offers')=>build({data:{source:'browse_recovery',browseImage:image}},category,[{}],false,category,{});
  assert.equal(push('https://static.zyda.com/a.jpg').mutableContent,true);
  assert.equal(push('https://example.com/a.jpg').richContent,undefined);
  assert.equal(push('https://static.zyda.com/a.jpg','orders').richContent,undefined);
});
