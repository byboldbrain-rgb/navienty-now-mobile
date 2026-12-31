import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogProductLineKey, getQuickAddSelection, getSoleProductVariant, hasProductChoices } from '../src/domain/product-choice.ts';

const first = { id: 'single', name: 'عادي', price: 125, compareAtPrice: 150 };
const second = { id: 'double', name: 'كبير', price: 150, compareAtPrice: null };
const product = (variants, optionGroups = []) => ({ price: 100, compareAtPrice: 120, variants, optionGroups });

test('no variants: normal product and base cart identity', () => {
  const item = product([]);
  assert.equal(hasProductChoices(item), false);
  assert.deepEqual(getQuickAddSelection(item), { variantId: null, variantName: null, price: 100, compareAtPrice: 120 });
  assert.equal(catalogProductLineKey('p', null), 'catalog:p:base');
});

test('one available variant: normal UI, exact variant ID, price and quantity key', () => {
  const item = product([first]);
  assert.equal(hasProductChoices(item), false);
  assert.strictEqual(getSoleProductVariant(item), first);
  assert.deepEqual(getQuickAddSelection(item), { variantId: 'single', variantName: 'عادي', price: 125, compareAtPrice: 150 });
  assert.equal(catalogProductLineKey('p', first.id), 'catalog:p:single');
  assert.notEqual(catalogProductLineKey('p', first.id), catalogProductLineKey('p', null));
});

test('single variant with no compare-at price must not borrow the product old price', () => {
  assert.equal(getQuickAddSelection(product([second])).compareAtPrice, null);
});

test('two or more available variants: explicit choice, never auto-add', () => {
  const item = product([first, second]);
  assert.equal(hasProductChoices(item), true);
  assert.equal(getQuickAddSelection(item), null);
  assert.equal(getSoleProductVariant(item), null);
});

test('grouped configuration with a single valid combination is also a normal product', () => {
  const item = product([first], [{ title: 'نوع' }]);
  assert.equal(hasProductChoices(item), false);
  assert.equal(getQuickAddSelection(item).variantId, first.id);
});

test('grouped configuration with multiple valid combinations requires a choice', () => {
  assert.equal(getQuickAddSelection(product([first, second], [{ title: 'نوع' }])), null);
});

test('malformed grouped product without an available combination cannot quick-add', () => {
  const item = product([], [{ title: 'نوع' }]);
  assert.equal(hasProductChoices(item), true);
  assert.equal(getQuickAddSelection(item), null);
});
