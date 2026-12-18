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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) throw new Error(`The host couldn't be reached (${res.status}).`)
  return res.json() as Promise<T>
}

export const readContext = (text: string) =>
  request<ContextResponse>('/api/context', { method: 'POST', body: JSON.stringify({ text }) })

export const createExperience = (context: Context) =>
  request<ExperiencePackage>('/api/experiences', { method: 'POST', body: JSON.stringify({ context }) })

export const getExperience = (id: string) => request<ExperiencePackage>(`/api/experiences/${id}`)

/** "40 min" → 40, "1 hour" → 60 */
export function parseMinutes(option: string): number | null {
  const n = parseFloat(option)
  if (Number.isNaN(n)) return null
  return /hour/i.test(option) ? Math.round(n * 60) : Math.round(n)
}
