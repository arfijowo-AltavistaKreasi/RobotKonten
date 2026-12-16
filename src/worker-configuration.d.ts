// Cloudflare Workers bindings for RobotKonten.

interface Env {
  DB?: any
  ASSETS?: any
  API_KEY_GEMINI?: string
  RobotKonten_Groq_API_1?: string
  RobotKonten_Groq_API_2?: string
  RobotKonten_OR_API?: string
  ADMIN_PASSWORD?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}