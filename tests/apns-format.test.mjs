import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';

const source = readFileSync(new URL('../supabase/functions/dispatch-customer-notifications/index.ts', import.meta.url), 'utf8');
const signing = stripTypeScriptTypes(source.slice(source.indexOf('let cached:'), source.indexOf('async function updateActivity')));
const { privateKey } = generateKeyPairSync('ec', {namedCurve:'prime256v1'});
const pem = privateKey.export({format:'pem',type:'pkcs8'});
const raw = pem.split('\n').filter(line => !line.startsWith('---')).join('');

function check(input) {
  // Isolate the Deno worker's actual parser without network or production credentials.
  const parse = Function('pem','team','keyId','importPKCS8','SignJWT',signing+';return activityJWT');
  class Stub {
    setProtectedHeader(){return this}
    setIssuer(){return this}
    setIssuedAt(){return this}
    sign(key){return key.export({format:'pem',type:'pkcs8'})}
  }
  return parse(input,'ABCDEFGHIJ','KLMNOPQRST',value => createPrivateKey(value),Stub)(1000);
}

test('APNs accepts PEM, escaped newlines and bare key body',async()=>{
  for(const input of [pem,pem.replaceAll('\n','\\n'),raw]) assert.equal(await check(input),pem);
});
test('APNs rejects file names and malformed key material',async()=>{
  await assert.rejects(check('AuthKey_example.p8'));
  await assert.rejects(check('invalid'));
});
