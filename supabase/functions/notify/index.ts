// Sends Nest's push notifications:
//
// - "key": gives the browser the public push key, so a phone can turn
//   notifications on. The key is public by design (it's in every push).
// - "test": sends a test notification to the phone that asked, so you can see
//   that it works.
// - "dispatch": the database's every-minute job calls this when something in
//   the queue is ready. It takes the ready pushes (the database has already
//   applied the calm rules), writes the words and sends them.
//
// The private key is in Supabase secrets (set by the "Set up push keys"
// workflow) and never leaves this function.
//
// Deployed without Supabase's own token check, because the every-minute job
// has no user token: "key" and "test" check the signed-in user themselves,
// and "dispatch" checks the job's secret.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { compose, osloToday, type PushToSend } from './compose.ts'
import { sendPush, type PushSubscriptionKeys, type VapidKeys } from './webpush.ts'

type Body = { action: 'key' } | { action: 'test'; endpoint: string } | { action: 'dispatch' }

type Target = PushSubscriptionKeys & { user_id: string }

/** Sends one message to some devices and keeps the device list tidy. Returns how many got it. */
async function deliver(admin: SupabaseClient, targets: Target[], message: object, keys: VapidKeys, topic: string) {
  let sent = 0
  for (const target of targets) {
    const result = await sendPush(target, JSON.stringify(message), keys, { ttl: 6 * 3600, urgency: 'normal', topic }).catch(
      () => ({ outcome: 'failed' as const, status: 0 }),
    )
    if (result.outcome === 'sent') {
      sent++
      await admin
        .from('push_subscriptions')
        .update({ last_success_at: new Date().toISOString(), failures: 0 })
        .eq('endpoint', target.endpoint)
    } else if (result.outcome === 'gone') {
      // The browser unsubscribed this phone: forget it.
      await admin.from('push_subscriptions').delete().eq('endpoint', target.endpoint)
    } else {
      console.error(`push failed with status ${result.status}`)
    }
  }
  return sent
}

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
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const keys = vapidKeys()

  if (body.action === 'dispatch') {
    const { data: ok } = await admin.rpc('notify_dispatch_ok', { p_secret: req.headers.get('x-nest-dispatch') ?? '' })
    if (ok !== true) return reply(401, { error: 'Not allowed' })
    if (!keys) return reply(503, { error: 'Push keys are not set up yet' })

    const { data: pushes, error } = await admin.rpc('take_notifications')
    if (error) return reply(500, { error: 'Could not read the queue' })
    const list = (pushes ?? []) as PushToSend[]
    const people = [...new Set(list.map((p) => p.recipient))]
    const { data: all } = people.length ? await admin.rpc('push_targets', { p_users: people }) : { data: [] }
    const targets = (all ?? []) as Target[]
    const today = osloToday()

    let sent = 0
    for (const push of list) {
      const message = compose(push, today)
      const mine = targets.filter((t) => t.user_id === push.recipient)
      let outcome = 'no_device'
      if (message && mine.length) {
        outcome = (await deliver(admin, mine, message, keys, message.tag)) > 0 ? 'sent' : 'failed'
        if (outcome === 'sent') sent++
      }
      await admin.rpc('notification_sent', { p_log_id: push.log_id, p_outcome: outcome })
    }
    return reply(200, { pushes: list.length, sent })
  }

  // Who is calling? Only people signed in to Nest get anything back.
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: who } = await asCaller.auth.getUser()
  const me = who?.user?.id
  if (!me) return reply(401, { error: 'Sign in first' })

  switch (body.action) {
    case 'key':
      return reply(200, { key: keys?.publicKey ?? null })

    case 'test': {
      if (!keys) return reply(503, { error: 'Push keys are not set up yet' })
      const endpoint = String(body.endpoint ?? '')
      // Only your own devices that are still logged in.
      const { data: targets, error } = await admin.rpc('push_targets', { p_users: [me] })
      if (error) return reply(500, { error: 'Could not look up your devices' })
      const mine = (targets as Target[]).filter((t) => t.endpoint === endpoint)
      const message = { title: 'Nest', body: 'Notifications work on this device. 🐣', url: '#/us', tag: 'test' }
      const sent = await deliver(admin, mine, message, keys, 'test')
      return reply(200, { sent, failed: mine.length - sent })
    }

    default:
      return reply(400, { error: 'Unknown action' })
  }
})
