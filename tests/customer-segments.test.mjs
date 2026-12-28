import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('dashboard tier filter recomputes recency counts and percentages',()=>{
  const source=readFileSync('src/app/journey-dashboard.tsx','utf8');
  const output=ts.transpileModule(source,{fileName:'dashboard.tsx',reportDiagnostics:true,
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
  assert.equal(output.diagnostics.length,0);
  let tier='all';
  const jsx=(type,props)=>({type,props});
  const mocks={jsx,jsxs:jsx,StyleSheet:{create:x=>x},useState:()=>[tier,x=>{tier=x;}]};
  const panel=Function('exports','require',output.outputText+'\nreturn CustomerSegments;')({},()=>mocks);
  const data={groups:[{tier:'first',recency:'active',n:2},{tier:'vip',recency:'lost',n:3}],noOrders:1,hesitant:0};
  const render=()=>panel({data,days:7}).props.children[0].props.children;
  assert.equal(render()[4][3].props.children[0].props.value,'3 · 60.0%');
  render()[2].props.children[3].props.onPress();
  assert.equal(render()[4][3].props.children[0].props.value,'3 · 100.0%');
  render()[2].props.children[2].props.onPress();
  assert.equal(render()[4][3].props.children[0].props.value,'0 · —');
});
