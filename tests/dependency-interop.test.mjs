import {test} from 'node:test';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import { selectAll } from 'css-select';
const require = createRequire(import.meta.url);

test('order links preserve ids and Arabic query values', () => {
  const query = require('query-string');
  const parsed = query.parse('id=123&name=%D8%A3');
  assert.equal(parsed.name,'أ');
  assert.equal(parsed.id,'123');
});

test('nested SVG class selectors work in ESM and CommonJS', () => {
  const path = {type:'tag',name:'path',attribs:{class:'green'},children:[],parent:null};
  const svg = {type:'tag',name:'svg',attribs:{},parent:null,children:[path]};
  path.parent = svg;
  for (const select of [selectAll, require('css-select').selectAll]) {
    assert.equal(select('svg > path.green',[svg])[0],path);
  }
});
