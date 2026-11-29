import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CaptureProvider, useCapture } from '../lib/capture'
import { passkeysSupported } from '../lib/api'
import { useStore } from '../lib/store'
import { PerksProvider } from '../lib/perks'
import { ScreeningProvider } from '../lib/screening'
import { ToolkitProvider } from '../lib/toolkit'
import { CaptureSheet } from './Capture'
import { GlossaryPeekProvider } from './GlossaryPeek'
import { Icon, type IconName } from './Icon'
import { Sheet } from './Sheet'

/** Four places, always one tap away: start over, look it up, quote a trade, learn more. */
const NAV: { to: string; label: string; icon: IconName; end?: boolean; also?: RegExp }[] = [
  { to: '/', label: 'Home', icon: 'home', end: true, also: /^\/(answers\/|departments\/|perks)/ },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/toolkit', label: 'Toolkit', icon: 'calc', also: /^\/toolkit/ },
  { to: '/explore', label: 'Explore', icon: 'map', also: /^\/(answers$|departments$|workflows|systems|equipment|glossary|review|add)/ },
]

/** Where Back goes when there is no history to return to (a shared or bookmarked link). */
export function parentOf(path: string): string {
  if (/^\/(systems|equipment)\/./.test(path)) return '/systems'
  if (/^\/glossary\/./.test(path)) return '/glossary'
  if (/^\/review\/./.test(path)) return '/review'
  if (/^\/add\/./.test(path)) return '/add'
  if (/^\/toolkit\/bindings\/./.test(path)) return '/toolkit/bindings'
  if (/^\/perks\/./.test(path)) return '/perks'
  if (/^\/toolkit\/./.test(path)) return '/toolkit'
  if (/^\/(answers|departments|workflows|systems|equipment|glossary|review|add)$/.test(path)) return '/explore'
  return '/'
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="wordmark" aria-label="Epic Mountain Ops — Home">
      <svg className="wordmark__mark" viewBox="0 0 512 512" aria-hidden="true">
        <rect width="512" height="512" rx="56" fill="var(--ink-2)" />
        <path d="M72 380 206 158 282 280 322 218 440 380Z" fill="#53656f" />
        <path d="M206 158 282 280 322 218 440 380H330Z" fill="#2a363c" opacity=".7" />
        <path d="M206 158 242 216 224 230 208 214 190 232 176 208ZM322 218 348 254 334 263 322 251 308 264 297 256Z" fill="var(--paper)" />
        <rect x="72" y="414" width="368" height="18" fill="var(--signal)" />
      </svg>
      {!compact && (
        <span className="wordmark__text">
          <b>Epic Mountain</b>
          <span>Ops</span>
        </span>
      )}
    </Link>
  )
}

export function AppShell() {
  return (
    <CaptureProvider>
      <GlossaryPeekProvider>
        <ToolkitProvider>
          <ScreeningProvider>
            <PerksProvider>
              <Shell />
            </PerksProvider>
          </ScreeningProvider>
        </ToolkitProvider>
      </GlossaryPeekProvider>
    </CaptureProvider>
  )
}

function AddButton() {
  const { open } = useCapture()
  const { canEdit, requestEdit } = useStore()
  return (
    <button className="btn btn--primary btn--add" onClick={() => (canEdit ? open('menu') : requestEdit())} aria-label="Capture information">
      <Icon name="plus" size={18} />
      <span>Add</span>
    </button>
  )
}

function Shell() {
  const { state, atlas, canEdit, lock, offline, enrollToken, owner } = useStore()
  const location = useLocation()
  const navigate = useNavigate()
  const immersive = /^\/workflows\/[^/]+/.test(location.pathname)
  const home = location.pathname === '/'
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(parentOf(location.pathname)))
  const reviewCount = atlas.all.filter((e) => (e.type === 'note' && e.kind === 'question' && !e.resolved) || e.status === 'outdated').length

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate('/search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  // Scroll to top on page change (not on hash/search changes).
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0)
  }, [location.pathname, location.hash])

  return (
    <div className={`shell ${immersive ? 'shell--immersive' : ''}`}>
      {!immersive && (
        <>
          <header className="topbar">
            <div className="topbar__lead">
              {home ? (
                <Wordmark />
              ) : (
                <>
                  <button className="backbtn" onClick={back} aria-label="Back">
                    <Icon name="back" size={20} />
                    <span>Back</span>
                  </button>
                  <Wordmark compact />
                </>
              )}
            </div>
            {canEdit && (
              <div className="topbar__actions" aria-label="Owner tools">
                <Link to="/review" className="iconbtn iconbtn--lg badge-host" aria-label={`Review queue, ${reviewCount} open`}>
                  <Icon name="inbox" />
                  {reviewCount > 0 && <span className="badge">{reviewCount}</span>}
                </Link>
                <button
                  className="iconbtn iconbtn--lg is-active"
                  onClick={async () => {
                    if (!confirm('Sign out on this device?')) return
                    await lock()
                    navigate('/', { replace: true })
                  }}
                  aria-label="Signed in — tap to sign out"
                  title="Signed in"
                >
                  <Icon name="unlock" />
                </button>
                <AddButton />
              </div>
            )}
          </header>
          <nav className="rail" aria-label="Primary">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) => `rail__item ${isActive || n.also?.test(location.pathname) ? 'active' : ''}`}
                viewTransition
              >
                <Icon name={n.icon} size={22} />
                <span>{n.label}</span>
              </NavLink>
            ))}
          </nav>
        </>
      )}
      {offline && !immersive && (
        <div className="offline-bar" role="status">
          Offline — showing your last synced copy. Editing is paused.
        </div>
      )}
      <main className="main" id="main">
        {enrollToken && !owner ? (
          <EnrollScreen />
        ) : state === 'loading' ? (
          <LoadingScreen />
        ) : state === 'error' ? (
          <ErrorScreen />
        ) : state === 'locked' ? (
          <LockedScreen />
        ) : (
          <Outlet />
        )}
        {!immersive && state !== 'locked' && !(enrollToken && !owner) && <Unofficial />}
      </main>
      <Toasts />
      <KeyDialog />
      <CaptureSheet />
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="loading" aria-busy="true" aria-live="polite">
      <div className="loading__ridge" />
      <p>Loading the atlas…</p>
    </div>
  )
}

function ErrorScreen() {
  const { error, refresh } = useStore()
  return (
    <div className="fullstate">
      <Icon name="warning" size={28} />
      <h1>Couldn’t load the atlas</h1>
      <p>{error}</p>
      <button className="btn btn--primary" onClick={refresh}>
        Try again
      </button>
    </div>
  )
}

/** EMO is a personal project. Say so plainly wherever someone can land. */
export const UNOFFICIAL_TEXT =
  'Unofficial personal reference tool. Not affiliated with, endorsed by, or an official resource of Vail Resorts or Epic Mountain Gear. Nothing here is company policy. When in doubt, ask a lead.'

function Unofficial({ className = '' }: { className?: string }) {
  return (
    <p className={`disclaimer ${className}`} role="note">
      {UNOFFICIAL_TEXT}
    </p>
  )
}

/** Runs a passkey action with a busy state and a readable error. */
function usePasskeyAction(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async () => {
    setBusy(true)
    setErr(null)
    try {
      await action()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, err, run }
}

function LockedScreen() {
  const { requestEdit, signIn, passkeysReady } = useStore()
  const { busy, err, run } = usePasskeyAction(signIn)
  const supported = passkeysSupported()
  return (
    <div className="fullstate signin">
      <Icon name="lock" size={28} />
      <h1>This atlas is private</h1>
      {passkeysReady === false ? (
        <p>Sign-in isn’t set up yet. Paste your setup code — or the whole setup link — to create your passkey here.</p>
      ) : supported ? (
        <p>Sign in with your passkey — Face ID, Touch ID or your device’s PIN.</p>
      ) : (
        <p>This browser can’t use passkeys. Use a key, or open the app in Safari or Chrome.</p>
      )}
      {passkeysReady !== false && supported && (
        <button className="btn btn--primary signin__go" onClick={run} disabled={busy}>
          <Icon name="key" size={18} /> {busy ? 'Waiting for your device…' : 'Sign in'}
        </button>
      )}
      {passkeysReady === false && supported && <SetupCodeForm />}
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
      <button className="textlink signin__alt" onClick={requestEdit}>
        Use a key instead
      </button>
      <Unofficial className="disclaimer--locked" />
    </div>
  )
}

/**
 * Setup without opening the link: a Home Screen app can't receive links, and
 * some apps drop the part after “#”. Pasting the code (or the link) works anywhere.
 */
function SetupCodeForm() {
  const { enroll } = useStore()
  const [code, setCode] = useState('')
  const { busy, err, run } = usePasskeyAction(() => enroll(code))
  return (
    <form
      className="setupcode"
      onSubmit={(e) => {
        e.preventDefault()
        if (code.trim()) run()
      }}
    >
      <label className="fi__label" htmlFor="setup-code">
        Setup code
      </label>
      <input
        id="setup-code"
        className="input"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Paste the code or link"
        autoComplete="one-time-code"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <button className="btn btn--primary signin__go" disabled={busy || !code.trim()}>
        <Icon name="key" size={18} /> {busy ? 'Waiting for your device…' : 'Set up sign-in'}
      </button>
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
    </form>
  )
}

function EnrollScreen() {
  const { enroll } = useStore()
  const { busy, err, run } = usePasskeyAction(enroll)
  const supported = passkeysSupported()
  return (
    <div className="fullstate signin">
      <Icon name="key" size={28} />
      <h1>Set up sign-in</h1>
      <p>
        Create a passkey for Epic Mountain Ops with Face ID, Touch ID or your device’s PIN. It’s saved to your iCloud Keychain or Google Password Manager, so your other
        devices can use it too — and this device stays signed in.
      </p>
      {supported ? (
        <button className="btn btn--primary signin__go" onClick={run} disabled={busy}>
          <Icon name="key" size={18} /> {busy ? 'Waiting for your device…' : 'Set up sign-in'}
        </button>
      ) : (
        <p className="error-text">This browser can’t create passkeys. Open this link in Safari or Chrome.</p>
      )}
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
      <p className="muted signin__note">This link works once. Don’t share it.</p>
      <Unofficial className="disclaimer--locked" />
    </div>
  )
}

function Toasts() {
  const { toasts, dismissToast } = useStore()
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} className={`toast toast--${t.kind}`} onClick={() => dismissToast(t.id)}>
          <Icon name={t.kind === 'error' ? 'warning' : t.kind === 'info' ? 'info' : 'check'} size={16} />
          {t.text}
        </button>
      ))}
    </div>
  )
}

function KeyDialog() {
  const { keyPrompt, closeKeyPrompt, unlock, isPrivate, state, canEdit, lock } = useStore()
  const reading = isPrivate && state === 'ready' && !canEdit
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (keyPrompt) {
      setKey('')
      setErr(null)
    }
  }, [keyPrompt])
  return (
    <Sheet open={keyPrompt} onClose={closeKeyPrompt} modal title={isPrivate && !reading ? 'Unlock the atlas' : 'Unlock editing'} kicker="Owner access" className="sheet--compact" labelledBy="key-title">
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setErr(null)
          try {
            const ok = await unlock(key.trim(), remember)
            if (!ok) setErr('That key didn’t match.')
          } catch (er) {
            setErr((er as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <p className="muted">
          {reading
            ? 'You’re reading. Changing content needs the edit key.'
            : isPrivate
              ? 'Passkeys are the usual way in. A read key opens the atlas on this device; the edit key also allows changes.'
              : 'Reading is open. Changing content needs your edit key — it’s set as OPS_EDIT_KEY in the hosting settings.'}
        </p>
        <div className="fi">
          <label className="fi__label" htmlFor="edit-key">
            {isPrivate && !reading ? 'Key' : 'Edit key'}
          </label>
          <input id="edit-key" className="input" type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} autoFocus />
        </div>
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember on this device</span>
        </label>
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
        <button className="btn btn--primary btn--block" disabled={busy || !key.trim()}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
        {reading && (
          <button
            type="button"
            className="btn btn--ghost btn--block"
            onClick={() => {
              closeKeyPrompt()
              lock()
            }}
          >
            Lock this device
          </button>
        )}
      </form>
    </Sheet>
  )
}
