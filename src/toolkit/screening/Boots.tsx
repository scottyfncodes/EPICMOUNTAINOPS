import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BOOT_TOPICS, bootConfirmed, CONDITIONS, TOPIC, type BootCondition, type BootReference, type BootTopic } from '../../../shared/screening'
import { localToday } from '../../../shared/toolkit'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Sheet'
import { EmptyState } from '../../components/ui'
import { api } from '../../lib/api'
import { useScreening } from '../../lib/screening'
import { useStore } from '../../lib/store'
import { Pick } from '../parts'
import { Area } from './Bindings'
import { Loading, PageHead, PhotoEditor, PhotoGrid, ScreeningGate, ScreeningNotice, SourceFields, SourceView } from './parts'

const COND_SIGNAL: Record<BootCondition, 'green' | 'amber' | 'red'> = { acceptable: 'green', review: 'amber', unacceptable: 'red' }
const COND_ICON: Record<BootCondition, string> = { acceptable: 'checkCircle', review: 'warning', unacceptable: 'octagon' }

/**
 * Boot condition inspection guide: references grouped by what they show and
 * by condition. Every criterion is quoted from its source; nothing here sets
 * a tolerance or measurement of its own.
 */
export function BootsPage() {
  return (
    <ScreeningGate title="Boot inspection">
      <Boots />
    </ScreeningGate>
  )
}

function Boots() {
  const scr = useScreening()
  const [params, setParams] = useSearchParams()
  const topic = (BOOT_TOPICS.find((t) => t.id === params.get('topic'))?.id ?? null) as BootTopic | null
  const [editing, setEditing] = useState<{ ref: BootReference | null; topic?: BootTopic; condition?: BootCondition } | null>(null)
  const count = (t: BootTopic) => scr.boots.filter((b) => b.topic === t).length

  return (
    <div className="page page--narrow tk scr">
      <PageHead
        title="Boot inspection"
        action={
          <button className="btn btn--primary btn--small" onClick={() => setEditing({ ref: null, topic: topic ?? undefined })}>
            <Icon name="plus" size={16} /> Reference
          </button>
        }
      />
      <div className="tk-filters scr-topics" aria-label="What to inspect">
        <button className={`tk-chip ${!topic ? 'is-on' : ''}`} aria-pressed={!topic} onClick={() => setParams({}, { replace: true })}>
          All
        </button>
        {BOOT_TOPICS.map((t) => (
          <button key={t.id} className={`tk-chip ${topic === t.id ? 'is-on' : ''}`} aria-pressed={topic === t.id} onClick={() => setParams({ topic: t.id }, { replace: true })}>
            {t.short}
            {count(t.id) > 0 && <span className="tk-chip__n">{count(t.id)}</span>}
          </button>
        ))}
      </div>

      {scr.state === 'loading' && !scr.boots.length ? (
        <Loading />
      ) : (
        (topic ? [TOPIC[topic]] : BOOT_TOPICS).map((t) => {
          const refs = scr.boots.filter((b) => b.topic === t.id)
          if (!topic && !refs.length) return null
          return (
            <section key={t.id} className="tk-sec scr-topic" aria-labelledby={`h-${t.id}`}>
              <h2 id={`h-${t.id}`} className="scr-topic__title">
                {t.label}
              </h2>
              {refs.length ? (
                <div className="scr-conds">
                  {CONDITIONS.map((c) => {
                    const list = refs.filter((r) => r.condition === c.id)
                    if (!list.length) return null
                    return (
                      <div key={c.id} className={`scr-cond sig--${COND_SIGNAL[c.id]}`}>
                        <h3 className="scr-cond__title">
                          <Icon name={COND_ICON[c.id]} size={18} /> {c.label}
                        </h3>
                        {list.map((r) => (
                          <BootRefCard key={r.id} r={r} onEdit={() => setEditing({ ref: r })} />
                        ))}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <EmptyState icon="boot" title="No references yet">
                  Add photos and criteria from an authorized manufacturer document or approved shop reference — acceptable, technician review and unacceptable examples side by side.
                </EmptyState>
              )}
            </section>
          )
        })
      )}
      {!topic && !scr.boots.length && scr.state !== 'loading' && (
        <EmptyState icon="boot" title="No boot references yet">
          Pick a topic above, then add reference photos with the criterion quoted from its source. Nothing is pre-loaded: no wear limits, measurements or standards are assumed.
        </EmptyState>
      )}
      <ScreeningNotice compact />
      <BootSheet open={Boolean(editing)} ref_={editing?.ref ?? null} topic={editing?.topic} condition={editing?.condition} onClose={() => setEditing(null)} />
    </div>
  )
}

export function BootRefCard({ r, onEdit, compact = false }: { r: BootReference; onEdit?: () => void; compact?: boolean }) {
  const ok = bootConfirmed(r)
  return (
    <article className={`scr-ref ${ok ? '' : 'is-unverified'}`}>
      <header className="scr-ref__head">
        <h4 className="scr-ref__title">{r.title}</h4>
        {!ok && <span className="scr-tag scr-tag--un">Unverified example</span>}
        {onEdit && (
          <button className="iconbtn" onClick={onEdit} aria-label={`Edit ${r.title}`}>
            <Icon name="edit" size={16} />
          </button>
        )}
      </header>
      <PhotoGrid photos={r.photos} alt={r.title} />
      {r.criterion && (
        <blockquote className="scr-criterion">
          <span>Criterion</span>
          {r.criterion}
        </blockquote>
      )}
      {!compact && r.explanation && <p className="prose">{r.explanation}</p>}
      {!compact && <SourceView source={r.source} verifiedOn={r.verifiedOn} />}
      {!compact && r.notes && <p className="tk-fine">{r.notes}</p>}
    </article>
  )
}

function BootSheet({ open, ref_, topic, condition, onClose }: { open: boolean; ref_: BootReference | null; topic?: BootTopic; condition?: BootCondition; onClose: () => void }) {
  const scr = useScreening()
  const { toast } = useStore()
  const today = localToday()
  const [d, setD] = useState<Omit<BootReference, 'id' | 'kind'> | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    setD(ref_ ? { ...ref_ } : { topic: topic ?? 'toe-lug', condition: condition ?? 'acceptable', title: '', photos: [] })
  }, [open, ref_, topic, condition])
  if (!d) return null
  const set = (p: Partial<typeof d>) => setD((x) => (x ? { ...x, ...p } : x))

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const saved = await api.saveScreening<BootReference>({ ...d, id: ref_?.id, kind: 'boot' }, { baseUpdatedAt: ref_?.updatedAt })
      scr.put(saved)
      toast(ref_ ? 'Reference saved' : 'Reference added')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!ref_ || !confirm(`Delete “${ref_.title}”? Its history is kept.`)) return
    setBusy(true)
    try {
      await api.removeScreening(ref_.id)
      scr.drop(ref_.id)
      toast('Reference deleted', 'info')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      size="full"
      className="sheet--compact tk-sheet scr-sheet"
      kicker="Boot inspection"
      title={ref_ ? ref_.title : 'New reference'}
      labelledBy="boot-title"
      footer={
        <div className="tk-sheet__foot">
          {ref_ && (
            <button type="button" className="btn btn--danger-ghost" onClick={remove} disabled={busy} aria-label="Delete reference">
              <Icon name="trash" size={16} />
            </button>
          )}
          <button type="button" className="btn btn--primary grow" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      <form
        className="form tk-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="fi">
          <label className="fi__label" htmlFor="br-topic">
            Shows
          </label>
          <select id="br-topic" className="input" value={d.topic} onChange={(e) => set({ topic: e.target.value as BootTopic })}>
            {BOOT_TOPICS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <Pick<BootCondition>
          label="Condition"
          options={[
            { value: 'acceptable', label: 'Acceptable' },
            { value: 'review', label: 'Tech review' },
            { value: 'unacceptable', label: 'Unacceptable' },
          ]}
          value={d.condition}
          onChange={(condition) => set({ condition })}
          className="tk-pick--wrap"
        />
        <div className="fi">
          <label className="fi__label" htmlFor="br-title">
            Title
          </label>
          <input id="br-title" className="input" value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Toe lug — worn, side by side with new" autoComplete="off" />
        </div>
        <PhotoEditor photos={d.photos} onChange={(photos) => set({ photos })} allowField />
        <Area id="br-crit" label="Criterion, quoted from the source" value={d.criterion || ''} onChange={(v) => set({ criterion: v })} placeholder="Exactly as the manufacturer or shop document states it" />
        <Area id="br-exp" label="Explanation" value={d.explanation || ''} onChange={(v) => set({ explanation: v })} placeholder="What to look at, in plain words" />
        <SourceFields id="br-src" legend="Source" value={d.source} onChange={(source) => set({ source })} help="Without an authorized source and a verified date, this stays an unverified example." />
        <div className="fi">
          <label className="fi__label" htmlFor="br-ver">
            Last verified
          </label>
          <div className="row gap-s">
            <input id="br-ver" className="input grow" type="date" max={today} value={d.verifiedOn || ''} onChange={(e) => set({ verifiedOn: e.target.value || undefined })} />
            {d.verifiedOn !== today && (
              <button type="button" className="btn btn--ghost" onClick={() => set({ verifiedOn: today })}>
                Today
              </button>
            )}
          </div>
        </div>
        <Area id="br-notes" label="Staff notes" value={d.notes || ''} onChange={(v) => set({ notes: v })} placeholder="Optional" />
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
