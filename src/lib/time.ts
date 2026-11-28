/** "just now", "today", "yesterday", "3 days ago", or a date. */
export function lastSeen(iso: string | null, now = new Date()): string {
  if (!iso) return 'not yet'
  const then = new Date(iso)
  const minutes = (now.getTime() - then.getTime()) / 60000
  if (minutes < 5) return 'just now'
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
