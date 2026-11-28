/**
 * Owner sign-in with passkeys (WebAuthn): Face ID / Touch ID / a fingerprint
 * or device PIN, synced by iCloud Keychain or Google Password Manager.
 * No third-party account, no password, nothing to copy from the hosting
 * settings. The first passkey is set up from a one-time link; after that a
 * signed-in owner can add more (or a key holder can, as a fallback).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { HttpError, listPasskeys, metaDelete, metaGet, metaSet, savePasskeys, signValue, verifyValue, type Req, type StoredPasskey } from './core.js'

export const CHALLENGE_COOKIE = 'ops_chal'
const CHALLENGE_TTL = 5 * 60
const ENROLL_KEY = 'passkey_enroll'
export const ENROLL_TTL_HOURS = 48

/** The relying party is this site: its host, and its own origin only. */
export function relyingParty(req: Req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
  const rpID = host.replace(/:\d+$/, '')
  const proto = String(req.headers['x-forwarded-proto'] || (process.env.VERCEL ? 'https' : 'http')).split(',')[0]
  if (!rpID) throw new HttpError(400, 'Unknown host.')
  return { rpID, origin: `${proto}://${host}` }
}

/* ---------- one-time setup links ---------- */
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

/** Creates a setup link token (stored only as a hash) valid for ENROLL_TTL_HOURS. */
export async function createEnrollToken(): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + ENROLL_TTL_HOURS * 3600_000).toISOString()
  await metaSet(ENROLL_KEY, { hash: sha(token), expiresAt })
  return { token, expiresAt }
}

export async function enrollTokenValid(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || token.length < 16 || token.length > 200) return false
  const rec = await metaGet<{ hash: string; expiresAt: string }>(ENROLL_KEY)
  if (!rec?.hash || !rec.expiresAt || Date.parse(rec.expiresAt) < Date.now()) return false
  const a = Buffer.from(sha(token))
  const b = Buffer.from(String(rec.hash))
  return a.length === b.length && timingSafeEqual(a, b)
}

export const consumeEnrollToken = () => metaDelete(ENROLL_KEY)

/* ---------- challenges: signed, short-lived, single purpose ---------- */
export async function challengeCookie(challenge: string, purpose: 'register' | 'login'): Promise<string> {
  const v = await signValue({ c: challenge, p: purpose, exp: Math.floor(Date.now() / 1000) + CHALLENGE_TTL })
  const secure = process.env.VERCEL ? '; Secure' : ''
  return `${CHALLENGE_COOKIE}=${v}; Path=/api/passkey; HttpOnly; SameSite=Strict; Max-Age=${CHALLENGE_TTL}${secure}`
}

export const clearChallengeCookie = () => `${CHALLENGE_COOKIE}=; Path=/api/passkey; HttpOnly; SameSite=Strict; Max-Age=0${process.env.VERCEL ? '; Secure' : ''}`

export async function expectedChallenge(raw: string | undefined, purpose: 'register' | 'login'): Promise<string> {
  const v = await verifyValue<{ c: string; p: string; exp: number }>(raw)
  if (!v || v.p !== purpose || v.exp < Date.now() / 1000) throw new HttpError(400, 'That sign-in attempt expired. Try again.')
  return v.c
}

/* ---------- ceremonies ---------- */
const OWNER_USER_ID = new TextEncoder().encode('emo-owner')

export async function registrationOptions(req: Req) {
  const { rpID } = relyingParty(req)
  const existing = await listPasskeys(true)
  return generateRegistrationOptions({
    rpName: 'Epic Mountain Ops',
    rpID,
    userName: 'Owner',
    userDisplayName: 'Epic Mountain Ops owner',
    userID: OWNER_USER_ID,
    attestationType: 'none',
    excludeCredentials: existing.map((k) => ({ id: k.id, transports: k.transports as AuthenticatorTransportFuture[] })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
}

export async function completeRegistration(req: Req, response: RegistrationResponseJSON, challenge: string, name: string): Promise<StoredPasskey> {
  const { rpID, origin } = relyingParty(req)
  const v = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true })
  if (!v.verified || !v.registrationInfo) throw new HttpError(400, 'That passkey couldn’t be verified.')
  const c = v.registrationInfo.credential
  const key: StoredPasskey = {
    id: c.id,
    publicKey: Buffer.from(c.publicKey).toString('base64url'),
    counter: c.counter,
    transports: c.transports,
    name: name.slice(0, 60) || 'Passkey',
    createdAt: new Date().toISOString(),
  }
  const list = (await listPasskeys(true)).filter((k) => k.id !== key.id)
  if (list.length >= 20) throw new HttpError(400, 'Too many passkeys — remove one first.')
  await savePasskeys([...list, key])
  return key
}

export async function authenticationOptions(req: Req) {
  const { rpID } = relyingParty(req)
  // Discoverable credentials: the device offers the owner's passkey itself.
  return generateAuthenticationOptions({ rpID, userVerification: 'required' })
}

export async function completeAuthentication(req: Req, response: AuthenticationResponseJSON, challenge: string): Promise<StoredPasskey> {
  const { rpID, origin } = relyingParty(req)
  const list = await listPasskeys(true)
  const key = list.find((k) => k.id === response?.id)
  if (!key) throw new HttpError(401, 'That passkey isn’t registered for this app.')
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: key.counter, transports: key.transports as AuthenticatorTransportFuture[] },
  })
  if (!v.verified) throw new HttpError(401, 'Sign-in couldn’t be verified.')
  const updated = { ...key, counter: v.authenticationInfo.newCounter, lastUsedAt: new Date().toISOString() }
  await savePasskeys(list.map((k) => (k.id === key.id ? updated : k)))
  return updated
}
