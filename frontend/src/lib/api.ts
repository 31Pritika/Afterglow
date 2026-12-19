// Types mirror backend/app/models.py.

export type Source = 'ai' | 'fallback'
export type StageKind = 'gather' | 'decoy' | 'twist' | 'gift'

export type Context = {
  occasion: string
  group: string
  participants: number | null
  duration_minutes: number | null
  remote: boolean
  tone: string
  notes: string[]
}

export type FollowUp = {
  question: string
  field: 'duration_minutes' | 'participants'
  options: string[]
}

export type ContextResponse = { context: Context; follow_up: FollowUp | null; source: Source }

export type Role = { name: string; description: string }
export type StagePlan = { kind: StageKind; title: string; intro: string; prompt: string; placeholder: string }

export type Experience = {
  title: string
  tagline: string
  premise: string
  host_name: string
  objective: string
  roles: Role[]
  stages: StagePlan[]
  finale_name: string
}

export type Check = { label: string; ok: boolean }

export type ExperiencePackage = {
  id: string
  experience: Experience
  context: Context
  checks: Check[]
  minutes_per_stage: number
  source: Source
}

/** An API failure. `message` is safe to show: the backend's own words when it gave any. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null
    const detail = typeof body?.detail === 'string' ? body.detail : null
    throw new ApiError(res.status, detail ?? `The host couldn't be reached (${res.status}).`)
  }
  return res.json() as Promise<T>
}

export const readContext = (text: string) =>
  request<ContextResponse>('/api/context', { method: 'POST', body: JSON.stringify({ text }) })

export const createExperience = (context: Context) =>
  request<ExperiencePackage>('/api/experiences', { method: 'POST', body: JSON.stringify({ context }) })

export const getExperience = (id: string) => request<ExperiencePackage>(`/api/experiences/${id}`)

// ——— Rooms ———

export type Phase = 'lobby' | 'input' | 'thinking' | 'reveal' | 'finale'
export type Creds = { player_id: string; token: string }
export type PlayerView = { id: string; name: string; role: string; is_host: boolean }

export type EntryView = { id: string; text: string; yours: boolean }
export type Chronicle = { lines: string[]; commentary: string[] }
export type RevealView = {
  fake_id: string
  entries: { id: string; text: string; author: string; is_fake: boolean; voters: string[] }[]
  spotted_by: string[]
  awards: { title: string; line: string; names: string[] }[]
  chronicle: Chronicle
}

export type RoomView = {
  kind: 'player'
  code: string
  version: number
  phase: Phase
  stage_index: number
  stage_started_at: number | null
  source: Source
  experience: {
    title: string
    tagline: string
    premise: string
    host_name: string
    roles: Role[]
    stages: { kind: StageKind; title: string }[]
    finale_name: string
  }
  players: PlayerView[]
  current_stage: StagePlan | null
  you: { id: string; name: string; role: Role; role_index: number; is_host: boolean }
  /** Player ids who have answered the current stage (never what they wrote). */
  submitted: string[]
  your_submission: string | null
  /** Host only: seconds until "Don't wait for everyone" is allowed. */
  advance_in: number | null
  /** Decoy stage, before the reveal: anonymous entries. */
  entries: EntryView[] | null
  reveal: RevealView | null
  /** Which AI-written pieces came from the fallback, e.g. { decoy: 'fallback' }. */
  sources: Partial<Record<'decoy' | 'chronicle' | 'twist' | 'resolution' | 'finale', Source>>
  /** Recent taps on the sky (last ~12s), oldest first. */
  sparks: Spark[]
  /** What each player writes in the gift stage, e.g. "2027 prophecy". */
  gift_name: string
  /** Stage III: the twist and your own role-specific prompt. */
  twist: TwistView | null
  /** Stage III reveal: the resolution and everyone's answers. */
  twist_reveal: TwistRevealView | null
  /** Stage IV: your own assignment only. */
  gift: GiftView | null
  finale: FinaleView | null
}

export type TwistView = { title: string; event: string; your_prompt: string }
export type TwistRevealView = {
  lines: string[]
  answers: { player_id: string; name: string; role: string; text: string }[]
}
export type GiftView = { name: string; target_id: string; target_name: string }
export type GiftEntry = { from_id: string; from_name: string; to_id: string; to_name: string; text: string }
export type FinaleView = {
  finale_name: string
  headline: string
  story: string[]
  highlights: string[]
  closing: string
  gifts: GiftEntry[]
  players: string[]
  created_at: number
}

export type Spark = { id: string; player_id: string; at: number }

export type PublicRoomView = {
  kind: 'public'
  code: string
  title: string
  tagline: string
  premise: string
  host_name: string
  joinable: boolean
  player_count: number
}

export const createRoom = (package_id: string, host_name: string) =>
  request<Creds & { code: string }>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ package_id, host_name }),
  })

export const joinRoom = (code: string, name: string) =>
  request<Creds>(`/api/rooms/${code}/join`, { method: 'POST', body: JSON.stringify({ name }) })

export function getRoom(code: string, creds: Creds | null, signal?: AbortSignal) {
  const qs = creds ? `?${new URLSearchParams(creds)}` : ''
  return request<RoomView | PublicRoomView>(`/api/rooms/${code}${qs}`, { signal })
}

export const startRoom = (code: string, creds: Creds) =>
  request<RoomView>(`/api/rooms/${code}/start`, { method: 'POST', body: JSON.stringify(creds) })

export const submitAnswer = (code: string, creds: Creds, value: string) =>
  request<RoomView>(`/api/rooms/${code}/submit`, { method: 'POST', body: JSON.stringify({ ...creds, value }) })

export const advanceRoom = (code: string, creds: Creds) =>
  request<RoomView>(`/api/rooms/${code}/advance`, { method: 'POST', body: JSON.stringify(creds) })

export const continueRoom = (code: string, creds: Creds) =>
  request<RoomView>(`/api/rooms/${code}/continue`, { method: 'POST', body: JSON.stringify(creds) })

/** A tap on the sky. 429 when the same player sparked under a second ago. */
export const sendSpark = (code: string, creds: Creds) =>
  request<Spark>(`/api/rooms/${code}/spark`, { method: 'POST', body: JSON.stringify(creds) })

/** "40 min" → 40, "1 hour" → 60 */
export function parseMinutes(option: string): number | null {
  const n = parseFloat(option)
  if (Number.isNaN(n)) return null
  return /hour/i.test(option) ? Math.round(n * 60) : Math.round(n)
}
