import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { sourceConfirms, type ScreeningPhoto, type ScreeningSource, type Signal } from '../../../shared/screening'
import type { AnnotatedImage } from '../../components/Annotator'
import { Icon, type IconName } from '../../components/Icon'
import { EmptyState } from '../../components/ui'
import { api, screeningPhotoUrl } from '../../lib/api'
import { compressImage } from '../../lib/images'
import { useScreening } from '../../lib/screening'
import { useStore } from '../../lib/store'
import { fmtDay } from '../parts'

const Annotator = lazy(() => import('../../components/Annotator').then((m) => ({ default: m.Annotator })))

/* ------------------------------------------------------------------ */
/* Tool strip: every toolkit tool one tap from every other              */
/* ------------------------------------------------------------------ */
const TOOLS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/toolkit', label: 'Quote', icon: 'calc', end: true },
  { to: '/toolkit/screen', label: 'Screen', icon: 'clipboard' },
  { to: '/toolkit/bindings', label: 'Bindings', icon: 'binding' },
  { to: '/toolkit/rejects', label: 'Rejects', icon: 'gallery' },
  { to: '/toolkit/boots', label: 'Boots', icon: 'boot' },
]

export function ToolStrip() {
  return (
    <nav className="tk-tools-strip" aria-label="Toolkit tools">
      {TOOLS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `tk-tool ${isActive ? 'is-on' : ''}`}>
          <Icon name={t.icon} size={18} />
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export function PageHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <>
      <ToolStrip />
      <header className="tk-head">
        <div>
          <p className="kicker">JR Trades toolkit</p>
          <h1 className="tk-head__title">{title}</h1>
        </div>
        {action}
      </header>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Signal                                                              */
/* ------------------------------------------------------------------ */
export const SIGNAL_ICON: Record<Signal, IconName> = { green: 'checkCircle', red: 'octagon', amber: 'warning' }
export const SIGNAL_WORD: Record<Signal, string> = { green: 'Listed', red: 'Ineligible', amber: 'Verify' }

/** A compact status chip: colour, shape and a word — never colour alone. */
export function SignalChip({ signal, label }: { signal: Signal; label?: string }) {
  return (
    <span className={`sig-chip sig--${signal}`}>
      <Icon name={SIGNAL_ICON[signal]} size={15} />
      {label ?? SIGNAL_WORD[signal]}
    </span>
  )
}

/** The large answer at the top of a binding. */
export function SignalPanel({ signal, headline, detail, season, children }: { signal: Signal; headline: string; detail: ReactNode; season: string; children?: ReactNode }) {
  return (
    <div className={`sig-panel sig--${signal}`} role="status" data-signal={signal}>
      <span className="sig-panel__mark" aria-hidden="true">
        <Icon name={SIGNAL_ICON[signal]} size={30} />
      </span>
      <div className="sig-panel__body">
        <p className="sig-panel__kicker">
          {signal === 'green' ? 'Green' : signal === 'red' ? 'Red' : 'Amber'} · {season} reference
        </p>
        <p className="sig-panel__head">{headline}</p>
        <p className="sig-panel__detail">{detail}</p>
        {children}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Sources and trust                                                   */
/* ------------------------------------------------------------------ */
export function SourceView({ source, verifiedOn, label = 'Source' }: { source?: ScreeningSource; verifiedOn?: string; label?: string }) {
  const ok = sourceConfirms(source) && Boolean(verifiedOn)
  return (
    <div className="scr-source">
      <span className="scr-source__label">{label}</span>
      {source ? (
        <span className="scr-source__body">
          {source.url ? (
            <a href={source.url} target="_blank" rel="noreferrer noopener" className="textlink">
              {source.title}
            </a>
          ) : (
            <b>{source.title}</b>
          )}
          {[source.edition, source.locator].filter(Boolean).length > 0 && <span className="muted"> · {[source.edition, source.locator].filter(Boolean).join(' · ')}</span>}
        </span>
      ) : (
        <span className="scr-source__body muted">None recorded</span>
      )}
      <span className={`scr-trust ${ok ? 'is-ok' : 'is-un'}`}>
        <Icon name={ok ? 'check' : 'warning'} size={13} />
        {ok ? `Confirmed ${fmtDay(verifiedOn!)}` : !source ? 'Unverified' : !source.authorized ? 'Unverified — source not marked authorized' : 'Unverified — no verified date'}
      </span>
    </div>
  )
}

/** Source fields for the editors: title, edition, page, link, and the authorized attestation. */
export function SourceFields({ id, value, onChange, legend, help }: { id: string; value?: ScreeningSource; onChange: (s?: ScreeningSource) => void; legend: string; help?: string }) {
  const v = value ?? { title: '', authorized: false }
  const set = (patch: Partial<ScreeningSource>) => {
    const next = { ...v, ...patch }
    onChange(next.title || next.edition || next.locator || next.url || next.authorized ? next : undefined)
  }
  return (
    <fieldset className="scr-fieldset">
      <legend className="fi__label">{legend}</legend>
      {help && <p className="fi__help">{help}</p>}
      <input id={`${id}-title`} className="input" value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder="Document title" aria-label={`${legend}: title`} autoComplete="off" />
      <div className="tk-two">
        <input className="input" value={v.edition || ''} onChange={(e) => set({ edition: e.target.value })} placeholder="Edition or date" aria-label={`${legend}: edition`} autoComplete="off" />
        <input className="input" value={v.locator || ''} onChange={(e) => set({ locator: e.target.value })} placeholder="Page / section" aria-label={`${legend}: page or section`} autoComplete="off" />
      </div>
      <input className="input" type="url" inputMode="url" value={v.url || ''} onChange={(e) => set({ url: e.target.value })} placeholder="https:// link (optional)" aria-label={`${legend}: link`} autoComplete="off" />
      <label className="scr-check">
        <input type="checkbox" checked={v.authorized} onChange={(e) => set({ authorized: e.target.checked })} />
        <span>
          <b>Authorized source.</b> A manufacturer document or approved shop reference that I checked this against.
        </span>
      </label>
    </fieldset>
  )
}

/* ------------------------------------------------------------------ */
/* Owner-only photos                                                    */
/* ------------------------------------------------------------------ */
export function Photo({ id, alt, className = '', onOpen }: { id: string; alt: string; className?: string; onOpen?: () => void }) {
  const [src, setSrc] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    setFailed(false)
    screeningPhotoUrl(id)
      .then((u) => alive && setSrc(u))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [id])
  const img = src ? <img src={src} alt={alt} decoding="async" /> : <span className={`scr-photo__ph ${failed ? 'is-failed' : ''}`}>{failed ? 'Photo unavailable' : ''}</span>
  if (onOpen)
    return (
      <button type="button" className={`scr-photo ${className}`} onClick={onOpen} aria-label={`Enlarge photo: ${alt}`}>
        {img}
      </button>
    )
  return <span className={`scr-photo ${className}`}>{img}</span>
}

/** Full-screen photo viewer. Tap to zoom. */
export function PhotoViewer({ photos, index, onClose, onIndex }: { photos: ScreeningPhoto[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  const [zoom, setZoom] = useState(false)
  const p = photos[index]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && index < photos.length - 1) onIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, photos.length, onClose, onIndex])
  if (!p) return null
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Reference photo">
      <div className="lightbox__bar">
        <span className="mono">{photos.length > 1 ? `${index + 1} / ${photos.length}` : 'Reference photo'}</span>
        <button className="iconbtn" onClick={onClose} aria-label="Close photo">
          <Icon name="close" />
        </button>
      </div>
      <div className={`lightbox__stage ${zoom ? 'is-zoomed' : ''}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
        <span onClick={() => setZoom((z) => !z)} className="scr-viewer__img">
          <Photo id={p.id} alt={p.caption || 'Reference photo'} />
        </span>
      </div>
      <div className="lightbox__foot">
        {(p.caption || p.field) && (
          <p>
            {p.field && <span className="scr-tag">Field photo</span>} {p.caption}
          </p>
        )}
        {photos.length > 1 && (
          <div className="row gap-s lightbox__nav">
            <button className="btn btn--ghost" disabled={index <= 0} onClick={() => onIndex(index - 1)}>
              Previous
            </button>
            <button className="btn btn--ghost" disabled={index >= photos.length - 1} onClick={() => onIndex(index + 1)}>
              Next
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/** Photos in a grid (side by side from two up); tap to enlarge. */
export function PhotoGrid({ photos, alt, large = false }: { photos: ScreeningPhoto[]; alt: string; large?: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  if (!photos.length) return null
  return (
    <>
      <div className={`scr-photos ${photos.length > 1 ? 'is-multi' : ''} ${large ? 'is-large' : ''}`}>
        {photos.map((p, i) => (
          <figure key={p.id} className="scr-photos__item">
            <Photo id={p.id} alt={p.caption || `${alt}, photo ${i + 1}`} onOpen={() => setOpen(i)} />
            {(p.caption || p.field) && (
              <figcaption>
                {p.field && <span className="scr-tag">Field photo</span>} {p.caption}
              </figcaption>
            )}
          </figure>
        ))}
      </div>
      {open !== null && <PhotoViewer photos={photos} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />}
    </>
  )
}

/**
 * The photo list in an editor: add (optionally marked up — arrows, boxes,
 * numbers, crop, redact), caption, mark as a field photo, remove. Only the
 * compressed (and marked-up) copy leaves the device; EXIF/location is stripped.
 */
export function PhotoEditor({ photos, onChange, allowField }: { photos: ScreeningPhoto[]; onChange: (p: ScreeningPhoto[]) => void; allowField: boolean }) {
  const { toast } = useStore()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [annotating, setAnnotating] = useState(false)
  const [field, setField] = useState(false)
  const [permitted, setPermitted] = useState(false)

  const upload = async (img: { dataUrl: string; width: number; height: number }) => {
    setBusy(true)
    try {
      const { id } = await api.uploadScreeningPhoto(img)
      if (!photos.some((p) => p.id === id)) onChange([...photos, { id, field: field || undefined }])
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
      setFile(null)
      if (input.current) input.current.value = ''
    }
  }

  const blocked = field && !permitted
  return (
    <div className="fi">
      <span className="fi__label">Photos</span>
      {photos.length > 0 && (
        <ul className="scr-photoedit">
          {photos.map((p, i) => (
            <li key={p.id}>
              <Photo id={p.id} alt={p.caption || `Photo ${i + 1}`} className="scr-photoedit__thumb" />
              <div className="scr-photoedit__body">
                <input
                  className="input"
                  value={p.caption || ''}
                  placeholder="Caption — what it shows"
                  aria-label={`Caption for photo ${i + 1}`}
                  onChange={(e) => onChange(photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)))}
                />
                <span className="row gap-s">
                  {p.field && <span className="scr-tag">Field photo</span>}
                  {i > 0 && (
                    <button type="button" className="textlink" onClick={() => onChange([p, ...photos.filter((x) => x.id !== p.id)])}>
                      Make first
                    </button>
                  )}
                </span>
              </div>
              <button type="button" className="iconbtn" onClick={() => onChange(photos.filter((x) => x.id !== p.id))} aria-label={`Remove photo ${i + 1}`}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {allowField && (
        <div className="scr-fieldphoto">
          <label className="scr-check">
            <input type="checkbox" checked={field} onChange={(e) => setField(e.target.checked)} />
            <span>
              <b>Photo of equipment at work.</b> Not a published reference.
            </span>
          </label>
          {field && (
            <label className="scr-check scr-check--warn">
              <input type="checkbox" checked={permitted} onChange={(e) => setPermitted(e.target.checked)} />
              <span>I’m permitted to take and keep this photo. It shows no customer names, faces, tags or personal details (use Redact to hide them).</span>
            </label>
          )}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (f) setFile(f)
        }}
      />
      <button type="button" className="btn btn--ghost" onClick={() => input.current?.click()} disabled={busy || photos.length >= 8 || blocked}>
        <Icon name="camera" size={18} /> {busy ? 'Uploading…' : photos.length ? 'Add another photo' : 'Add a photo'}
      </button>
      {file && !busy && (
        <div className="scr-photochoice" role="group" aria-label="New photo">
          <span className="muted">{file.name}</span>
          <div className="row gap-s wrap">
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setAnnotating(true)}>
              <Icon name="edit" size={14} /> Mark up first
            </button>
            <button
              type="button"
              className="btn btn--primary btn--small"
              onClick={async () => {
                try {
                  await upload(await compressImage(file))
                } catch (e) {
                  toast((e as Error).message, 'error')
                }
              }}
            >
              Use as is
            </button>
          </div>
        </div>
      )}
      {annotating && file && (
        <Suspense fallback={null}>
          <Annotator
            file={file}
            onCancel={() => setAnnotating(false)}
            onDone={(img: AnnotatedImage) => {
              setAnnotating(false)
              upload(img)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Owner gate and load states                                           */
/* ------------------------------------------------------------------ */
export function ScreeningGate({ title, children }: { title: string; children: ReactNode }) {
  const { canEdit, requestEdit } = useStore()
  const scr = useScreening()
  if (!canEdit || scr.state === 'owner-only')
    return (
      <div className="page page--narrow tk scr">
        <PageHead title={title} />
        <EmptyState icon="lock" title="Owner only" action={<button className="btn btn--primary" onClick={requestEdit}>Sign in</button>}>
          Indemnification lists and shop inspection references are non-public documentation, so only the owner can open them.
        </EmptyState>
      </div>
    )
  if (scr.state === 'error' && !scr.bindings.length && !scr.boots.length)
    return (
      <div className="page page--narrow tk scr">
        <PageHead title={title} />
        <EmptyState icon="warning" title="Couldn’t load the reference" action={<button className="btn btn--ghost" onClick={() => scr.load(true)}>Try again</button>}>
          {scr.error}
        </EmptyState>
      </div>
    )
  return <>{children}</>
}

export function Loading() {
  return (
    <div className="skeleton-list" aria-busy="true">
      <span />
      <span />
      <span />
    </div>
  )
}

/** The standing reminder: what this tool is and is not. */
export function ScreeningNotice({ compact = false }: { compact?: boolean }) {
  return (
    <p className={`scr-notice ${compact ? 'is-compact' : ''}`} role="note">
      <Icon name="info" size={16} />
      <span>
        <b>Preliminary screening aid.</b> Not a substitute for the required technical inspection, testing or a qualified technician’s approval. Nothing here judges equipment from a photo.
      </span>
    </p>
  )
}

export function Linkish({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link className="textlink" to={to}>
      {children}
    </Link>
  )
}
