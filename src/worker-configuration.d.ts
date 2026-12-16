// Cloudflare Workers bindings for RobotKonten.
type Ai = any

interface Env {
  AI: Ai
  DB?: any
  ASSETS?: any
  API_KEY_GEMINI?: string
  RobotKonten_Groq_API_1?: string
  RobotKonten_Groq_API_2?: string
  RobotKonten_OR_API?: string
  RobotKonten_Nvidia_API?: string
  RobotKonten_Horde_AI?: string
  AI_HORDE_ENABLED?: string
  POLLINATIONS_API_KEY?: string
  ADMIN_PASSWORD?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}