import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const login = readFileSync('src/app/login.tsx', 'utf8');
const signup = readFileSync('supabase/functions/now-password-signup/index.ts', 'utf8');
for (const feature of ['signInWithPassword','now-password-signup','mobile_login_email','save_mobile_contact','secureTextEntry','my_mobile_contact']) {
  assert.ok(login.includes(feature), feature);
}
assert.doesNotMatch(login, /signInWithOAuth|signInWithOtp|linkIdentity|SERVICE_ROLE_KEY/);
assert.match(signup, /admin\.auth\.getUser\(bearer\)/);
assert.match(signup, /user\?\.is_anonymous/);
assert.match(signup, /email: alias\.data/);
assert.match(signup, /now_email_verified:false/);
assert.match(signup, /reserve_mobile_signup/);

assert.match(login, /body: \{ email: address, password, name: name.trim\(\), phone: mobile \}/);
assert.match(signup, /user_metadata: \{ full_name: fullName, phone \}/);
