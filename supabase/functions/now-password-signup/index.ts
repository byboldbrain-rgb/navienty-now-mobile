import { createClient } from 'npm:@supabase/supabase-js@2.99.1'

Deno.serve(async req => {
  const reply = (status: number, code: string) => Response.json({code}, {status, headers:{'Cache-Control':'no-store'}})
  if (req.method !== 'POST') return reply(405,'method')
  const bearer = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!bearer) return reply(401,'guest_required')
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth:{persistSession:false,autoRefreshToken:false}, db:{schema:'now'}
    })
    const {data:{user},error} = await admin.auth.getUser(bearer)
    if (error || !user?.is_anonymous) return reply(403,'guest_required')
    const input = await req.json()
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    const password = input.password
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || email.endsWith('.invalid') ||
      typeof password !== 'string' || password.length<8 || new TextEncoder().encode(password).length>72) return reply(400,'invalid_input')
    // Older builds submit contact details separately.
    const hasContact = 'name' in input || 'phone' in input
    const fullName = typeof input.name === 'string' ? input.name.trim() : ''
    const phone = typeof input.phone === 'string' ? input.phone : ''
    if (hasContact && (fullName.length < 2 || fullName.length > 80 || !/^01[0125]\d{8}$/.test(phone))) {
      return reply(400,'invalid_contact')
    }
    const limit = await admin.rpc('reserve_mobile_signup',{p_guest:user.id,p_ip:req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() ?? ''})
    if (limit.error) return reply(503,'unavailable')
    if (!limit.data) return reply(429,'rate_limit')
    const alias = await admin.rpc('mobile_login_email',{p_email:email})
    if (alias.error || !alias.data?.endsWith('@now-login.invalid')) return reply(503,'unavailable')
    // Only the internal, non-deliverable identifier is auto-confirmed.
    const result = await admin.auth.admin.createUser({
      email: alias.data, password, email_confirm:true,
      ...(hasContact ? { user_metadata: { full_name: fullName, phone } } : {}),
      app_metadata:{now_password:true,now_signup_email:email,now_email_verified:false}
    })
    if (result.error) return reply(result.error.status === 422 ? 422 : 400,'signup_failed')
    return reply(201,'created')
  } catch { return reply(400,'signup_failed') }
})
