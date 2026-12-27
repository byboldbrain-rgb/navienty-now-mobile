import assert from 'node:assert/strict';
import test from 'node:test';
import { toggleOption, optionSlug } from '../src/domain/product-options.ts';
const dough = { type:'single', min:1, max:1, options:[{id:'classic'}, {id:'stuffed'}] };
const toppings = {type:'multiple', min:0, max:2, options:[{id:'olive'}, {id:'cheese'}, {id:'pepper'}]};
test('one dough and up to two toppings resolve to the same catalog key in any order', () => {
  const groups = [dough,toppings];
  assert.equal(optionSlug(groups, []),null);
  let ids = toggleOption(dough, [], 'classic');
  ids = toggleOption(toppings, ids, 'olive');
  ids = toggleOption(dough, ids, 'stuffed');
  ids = toggleOption(toppings, ids, 'cheese');
  assert.equal(optionSlug(groups, toggleOption(toppings,ids,'pepper')), 'opts-cheese-olive-stuffed');
  assert.equal(optionSlug(groups, toggleOption(toppings,ids,'olive')), 'opts-cheese-stuffed');
  assert.equal(optionSlug([{...toppings,min:2}],['olive']),null);
  assert.equal(optionSlug([toppings],[]),'opts-0');
});
