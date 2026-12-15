import { json } from '../../_lib/db'

export const onRequestGet: any = async (ctx: any) => {
  return json({ publicKey: ctx.env.VAPID_PUBLIC_KEY || '' })
}