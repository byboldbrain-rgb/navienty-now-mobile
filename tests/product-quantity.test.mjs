import assert from 'node:assert/strict';
import test from 'node:test';
import { formatProductQuantity as label } from '../src/domain/product-quantity.ts';

test('ordinary products count pieces', () => {
  assert.equal(label(3), '3');
  assert.equal(label(2, null), '2');
});

test('integer sale units format as exact grams or kilograms', () => {
  assert.deepEqual([1, 2, 3].map(n => label(n, 500)), ['500 جم', '1 كجم', '1.5 كجم']);
  assert.equal(label(3, 1000), '3 كجم');
  assert.equal(label(5, 250), '1.25 كجم');
});
