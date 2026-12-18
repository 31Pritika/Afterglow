import type { Creds } from './api'

// One identity per room per browser: two browsers are two players.
const key = (code: string) => `afterglow:room:${code.toUpperCase()}`

export function loadCreds(code: string): Creds | null {
  try {
    const raw = localStorage.getItem(key(code))
    const parsed = raw ? (JSON.parse(raw) as Partial<Creds>) : null
    return parsed?.player_id && parsed.token ? { player_id: parsed.player_id, token: parsed.token } : null
  } catch {
    return null
  }
}

export function saveCreds(code: string, creds: Creds) {
  localStorage.setItem(key(code), JSON.stringify({ player_id: creds.player_id, token: creds.token }))
}

/** The guest role reveal plays once; a refresh goes straight to the waiting screen. */
export const roleSeen = (code: string) => localStorage.getItem(`${key(code)}:seen`) === '1'
export const markRoleSeen = (code: string) => localStorage.setItem(`${key(code)}:seen`, '1')
