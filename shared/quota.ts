export const FREE_DAILY_LIMIT = 3

// FREE tier is unlimited until 20 Dec 2026 23:59:59 WIB (UTC+7).
// The limit reverts to 3/day at 21 Dec 2026 00:00 WIB (2026-12-20T17:00:00Z).
export const FREE_UNLIMITED_UNTIL = '2026-12-21T00:00:00+07:00'
export const FREE_UNLIMITED_UNTIL_MS = Date.parse(FREE_UNLIMITED_UNTIL)

export function isFreeUnlimited(now: number = Date.now()): boolean {
  return now < Date.parse('2026-12-21T00:00:00+07:00')
}
