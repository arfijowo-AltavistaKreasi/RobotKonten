import { json } from '../../_lib/db'

interface Env { VAPID_PUBLIC_KEY?: string }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  return json({ publicKey: ctx.env.VAPID_PUBLIC_KEY || '' })
}