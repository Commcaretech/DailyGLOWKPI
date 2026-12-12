import { z } from 'zod'
import { backupSchema, type Backup } from './db'

const iterations = 600_000
const envelope = z.object({ kind: z.literal('GLOW-AES-GCM-1'), salt: z.string().length(24), iv: z.string().length(16), ciphertext: z.string() })
const encode = (bytes: Uint8Array) => {
  let value = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) value += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(value)
}
const decode = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0))
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const seed = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, seed, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export async function encryptBackup(data: Backup, password: string) {
  if (password.length < 12) throw new Error('Use a backup password of at least 12 characters.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(password, salt), new TextEncoder().encode(JSON.stringify(data)))
  return JSON.stringify({ kind: 'GLOW-AES-GCM-1', salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) })
}
export async function readBackup(text: string, password: string) {
  let value: unknown = JSON.parse(text)
  const candidate = envelope.safeParse(value)
  if (candidate.success) {
    if (!password) throw new Error('Enter the password for this backup.')
    const { iv, salt, ciphertext } = candidate.data
    try {
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, await key(password, decode(salt)), decode(ciphertext))
      value = JSON.parse(new TextDecoder().decode(data))
    } catch { throw new Error('The backup password is incorrect or the backup is damaged.') }
  }
  const validated = backupSchema.safeParse(value)
  if (!validated.success) throw new Error('Invalid backup structure or unsupported backup version.')
  return validated.data
}

