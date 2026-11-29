// Sends Nest's push notifications. For now it does two things:
//
// - "key": gives the browser the public push key, so a phone can turn
//   notifications on. The key is public by design (it's in every push).
// - "test": sends a test notification to the phone that asked, so you can see
//   that it works.
//
// The bundling and the quiet hours come in the next step and will also live here.
// The private key is in Supabase secrets (set by the "Set up push keys"
// workflow) and never leaves this function.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendPush, type VapidKeys } from './webpush.ts'

type Body = { action: 'key' } | { action: 'test'; endpoint: string }

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

const vapidKeys = (): VapidKeys | null => {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) return null
  return { publicKey, privateKey, subject: Deno.env.get('VAPID_SUBJECT') ?? 'https://radekhm.github.io/nest-app/' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })

  let body: Body
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'Invalid JSON' })
  }

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  // Who is calling? Only people signed in to Nest get anything back.
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: who } = await asCaller.auth.getUser()
  const me = who?.user?.id
  if (!me) return reply(401, { error: 'Sign in first' })

  const keys = vapidKeys()

  switch (body.action) {
    case 'key':
      return reply(200, { key: keys?.publicKey ?? null })

    case 'test': {
      if (!keys) return reply(503, { error: 'Push keys are not set up yet' })
      const endpoint = String(body.endpoint ?? '')
      const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
      // Only your own devices that are still logged in.
      const { data: targets, error } = await admin.rpc('push_targets', { p_users: [me] })
      if (error) return reply(500, { error: 'Could not look up your devices' })
      const mine = (targets as { endpoint: string; p256dh: string; auth: string }[]).filter((t) => t.endpoint === endpoint)

      let sent = 0
      let failed = 0
      for (const target of mine) {
        const message = JSON.stringify({
          title: 'Nest',
          body: 'Notifications work on this device. 🐣',
          url: '#/us',
          tag: 'test',
        })
        const result = await sendPush(target, message, keys, { ttl: 600, urgency: 'normal', topic: 'test' }).catch(() => ({
          outcome: 'failed' as const,
          status: 0,
        }))
        if (result.outcome === 'sent') {
          sent++
          await admin
            .from('push_subscriptions')
            .update({ last_success_at: new Date().toISOString(), failures: 0 })
            .eq('endpoint', target.endpoint)
        } else if (result.outcome === 'gone') {
          // The browser unsubscribed this phone: forget it.
          failed++
          await admin.from('push_subscriptions').delete().eq('endpoint', target.endpoint)
        } else {
          failed++
          console.error(`test push failed with status ${result.status}`)
        }
      }
      return reply(200, { sent, failed })
    }

    default:
      return reply(400, { error: 'Unknown action' })
  }
})
