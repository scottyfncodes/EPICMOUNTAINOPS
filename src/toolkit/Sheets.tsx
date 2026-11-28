import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CATEGORIES,
  centsToInput,
  defaultLineName,
  lineFlags,
  localToday,
  money,
  ORIGIN_LABEL,
  parseMoney,
  productName,
  tradeCredit,
  tradeLabel,
  type Condition,
  type Product,
  type QuoteLine,
  type TradeIn,
  type TradeOrigin,
} from '../../shared/toolkit'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { lineFromProduct, useToolkit } from '../lib/toolkit'
import { Flags, MoneyInput, Pick } from './parts'

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c as string, label: c }))
const CONDITIONS: { value: Condition; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Used' },
]

/* ------------------------------------------------------------------ */
/* Equipment line: from the catalog (one tap) or entered by hand       */
/* ------------------------------------------------------------------ */
export function LineSheet({ open, line, onClose }: { open: boolean; line: QuoteLine | null; onClose: () => void }) {
  const { addLine, updateLine, removeLine, catalog, catalogState, searchCatalog, quote, active } = useToolkit()
  const editing = Boolean(line)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState<string>('')
  const [condition, setCondition] = useState<Condition>('new')
  const [price, setPrice] = useState('')
  const [name, setName] = useState('')
  const [size, setSize] = useState('')
  const [tried, setTried] = useState(false)
  const [fromProduct, setFromProduct] = useState<Partial<QuoteLine> | null>(null)
  const priceRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQ('')
    setTried(false)
    setCategory(line?.category || '')
    setCondition(line?.condition || 'new')
    setPrice(line ? centsToInput(line.priceCents) : '')
    setName(line && line.name !== defaultLineName(line.category, line.condition) ? line.name : '')
    setSize(line?.size || '')
    setFromProduct(line?.productId ? { productId: line.productId, sku: line.sku, verifiedOn: line.verifiedOn } : null)
  }, [open, line])

  const hasCatalog = catalogState === 'ready' && catalog.length > 0
  const hits = useMemo(() => (hasCatalog && q.trim() ? searchCatalog(q, 6) : []), [hasCatalog, q, searchCatalog])
  const cents = parseMoney(price)
  const knownCategory = CATEGORIES.includes(category as (typeof CATEGORIES)[number])
  const finalName = name.trim() || defaultLineName(category || 'Other', condition)
  const valid = cents !== null && Boolean(category)
  const pkgName = quote.packages.length > 1 ? quote.packages[active].name : null

  const pickProduct = (p: Product) => {
    if (editing && line) updateLine(line.id, { ...lineFromProduct(p) })
    else addLine(lineFromProduct(p))
    onClose()
  }

  const submit = () => {
    setTried(true)
    if (!valid) return
    const next: Omit<QuoteLine, 'id'> = {
      name: finalName,
      category,
      condition,
      size: size.trim() || undefined,
      priceCents: cents!,
      // A hand-edited price is no longer the catalog price.
      ...(fromProduct && line && cents === line.priceCents ? fromProduct : {}),
    }
    if (editing && line) updateLine(line.id, { ...next, productId: next.productId, sku: next.sku, verifiedOn: next.verifiedOn })
    else addLine(next)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      className="sheet--compact tk-sheet"
      kicker={pkgName ? `Equipment · ${pkgName}` : 'Equipment'}
      title={editing ? 'Change item' : 'Add equipment'}
      labelledBy="line-title"
      footer={
        <div className="tk-sheet__foot">
          {editing && line && (
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={() => {
                removeLine(line.id)
                onClose()
              }}
            >
              <Icon name="trash" size={16} /> Remove
            </button>
          )}
          <button type="button" className="btn btn--primary grow" onClick={submit} disabled={tried && !valid}>
            {editing ? 'Save' : cents !== null && category ? `Add · ${money(cents)}` : 'Add'}
          </button>
        </div>
      }
    >
      <form
        className="form tk-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {hasCatalog && (
          <div className="tk-find">
            <div className="searchbar tk-find__bar">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={editing ? 'Replace with a product…' : 'Search products'}
                aria-label="Search the product catalog"
                autoComplete="off"
                enterKeyHint="search"
              />
            </div>
            {q.trim() && (
              <ul className="tk-hits" aria-label="Matching products">
                {hits.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="tk-hit" onClick={() => pickProduct(p)}>
                      <span className="tk-hit__body">
                        <b>{productName(p)}</b>
                        <span>{[p.category, p.size, p.condition === 'used' ? 'Used' : 'New'].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="tk-hit__price">{money(p.priceCents)}</span>
                      <Icon name="plus" size={18} />
                    </button>
                  </li>
                ))}
                {!hits.length && <li className="tk-hits__none">No product matches — enter it below.</li>}
              </ul>
            )}
            <div className="tk-or" role="separator">
              <span>or enter it</span>
            </div>
          </div>
        )}

        <Pick label="What is it?" options={knownCategory || !category ? CATEGORY_OPTIONS : [...CATEGORY_OPTIONS, { value: category, label: category }]} value={category} onChange={setCategory} className="tk-pick--wrap" />
        {tried && !category && <p className="error-text">Pick what it is.</p>}
        <Pick label="Condition" options={CONDITIONS} value={condition} onChange={setCondition} className="tk-pick--even" />
        <MoneyInput ref={priceRef} id="line-price" label="Price" value={price} onChange={setPrice} invalid={tried && cents === null} hint={tried && cents === null ? 'Enter the price, e.g. 195 or 49.99.' : undefined} />
        <div className="tk-two">
          <div className="fi">
            <label className="fi__label" htmlFor="line-name">
              Name <span className="fi__req">optional</span>
            </label>
            <input id="line-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={category ? defaultLineName(category, condition) : 'e.g. Salomon QST'} autoComplete="off" />
          </div>
          <div className="fi tk-two__narrow">
            <label className="fi__label" htmlFor="line-size">
              Size <span className="fi__req">optional</span>
            </label>
            <input id="line-size" className="input" value={size} onChange={(e) => setSize(e.target.value)} placeholder="e.g. 140" autoComplete="off" />
          </div>
        </div>
        {line && <Flags flags={lineFlags(line, localToday())} />}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Trade-in: policy credit where the policy covers it, else verified   */
/* ------------------------------------------------------------------ */
const ORIGINS = (Object.keys(ORIGIN_LABEL) as TradeOrigin[]).map((o) => ({ value: o, label: ORIGIN_LABEL[o] }))

export function TradeSheet({ open, trade, onClose }: { open: boolean; trade: TradeIn | null; onClose: () => void }) {
  const { addTrade, updateTrade, removeTrade, policy } = useToolkit()
  const editing = Boolean(trade)
  const [category, setCategory] = useState('')
  const [origin, setOrigin] = useState<TradeOrigin | undefined>()
  const [age, setAge] = useState<string | undefined>()
  const [original, setOriginal] = useState('')
  const [manualOn, setManualOn] = useState(false)
  const [manual, setManual] = useState('')
  const [name, setName] = useState('')
  const [tried, setTried] = useState(false)
  const manualRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setTried(false)
    setCategory(trade?.category || '')
    setOrigin(trade?.origin)
    setAge(trade?.age)
    setOriginal(centsToInput(trade?.originalCents))
    setManualOn(trade?.manualCents !== undefined)
    setManual(centsToInput(trade?.manualCents))
    setName(trade?.name || '')
  }, [open, trade])

  const ages = [...policy.tiers.map((t) => ({ value: t.id, label: t.label })), { value: 'older', label: 'Older' }, { value: 'unsure', label: 'Not sure' }]
  const originalCents = original.trim() ? parseMoney(original) : undefined
  const manualCents = manualOn && manual.trim() ? parseMoney(manual) : undefined
  const draft: TradeIn = {
    id: trade?.id || 'draft',
    category: category || 'Other',
    name: name.trim() || undefined,
    origin: origin || 'unsure',
    age: origin === 'new-from-us' ? age : undefined,
    originalCents: originalCents ?? undefined,
    manualCents: manualCents ?? undefined,
  }
  const result = tradeCredit(draft, policy)
  const badOriginal = original.trim() !== '' && originalCents === null
  const badManual = manualOn && (manual.trim() === '' || manualCents === null)
  const valid = Boolean(category) && Boolean(origin) && !badOriginal && !badManual

  const submit = () => {
    setTried(true)
    if (!valid) return
    const { id: _id, ...rest } = draft
    if (editing && trade) updateTrade(trade.id, { ...rest, id: trade.id })
    else addTrade(rest)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      className="sheet--compact tk-sheet"
      kicker="Trade-in · applies to every option"
      title={editing ? 'Change trade-in' : 'Add a trade-in'}
      labelledBy="trade-title"
      footer={
        <div className="tk-sheet__foot">
          {editing && trade && (
            <button
              type="button"
              className="btn btn--danger-ghost"
              onClick={() => {
                removeTrade(trade.id)
                onClose()
              }}
            >
              <Icon name="trash" size={16} /> Remove
            </button>
          )}
          <button type="button" className="btn btn--primary grow" onClick={submit} disabled={tried && !valid}>
            {editing ? 'Save' : result.cents !== null && valid ? `Add · −${money(result.cents)}` : 'Add trade-in'}
          </button>
        </div>
      }
    >
      <form
        className="form tk-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Pick label="What’s coming in?" options={CATEGORY_OPTIONS} value={category} onChange={setCategory} className="tk-pick--wrap" />
        {tried && !category && <p className="error-text">Pick what it is.</p>}
        <Pick label="Originally bought" options={ORIGINS} value={origin} onChange={setOrigin} className="tk-pick--even tk-pick--2x2" />
        {tried && !origin && <p className="error-text">Pick where it was bought (or “Not sure”).</p>}
        {origin === 'new-from-us' && <Pick label="How old is it?" options={ages} value={age} onChange={setAge} className="tk-pick--wrap" />}
        <MoneyInput
          id="trade-original"
          label="Original purchase price"
          value={original}
          onChange={setOriginal}
          invalid={badOriginal}
          hint={badOriginal ? 'Enter an amount, e.g. 120.' : 'From the receipt or the purchase record.'}
        />

        <div className={`tk-credit tk-credit--${result.kind}`} aria-live="polite">
          <div className="tk-credit__row">
            <span className="tk-credit__label">{result.kind === 'unresolved' ? 'Credit not calculated' : result.kind === 'manual' ? 'Credit in this quote' : 'Trade-in credit'}</span>
            <span className="tk-credit__amt">{result.cents !== null ? `−${money(result.cents)}` : '—'}</span>
          </div>
          {result.kind === 'policy' && <span className="tk-credit__basis">{result.basis}</span>}
          <Flags flags={result.flags} />
        </div>

        {manualOn ? (
          <div className="tk-manual">
            <MoneyInput
              ref={manualRef}
              id="trade-manual"
              label="Verified credit"
              value={manual}
              onChange={setManual}
              invalid={tried && badManual}
              hint="The credit confirmed with a lead, the policy or the record."
            />
            <button
              type="button"
              className="textlink"
              onClick={() => {
                setManualOn(false)
                setManual('')
              }}
            >
              Use the policy instead
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn--ghost btn--block"
            onClick={() => {
              setManualOn(true)
              setTimeout(() => manualRef.current?.focus(), 30)
            }}
          >
            <Icon name="edit" size={16} /> Enter a verified credit
          </button>
        )}

        <div className="fi">
          <label className="fi__label" htmlFor="trade-name">
            Label <span className="fi__req">optional</span>
          </label>
          <input id="trade-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={tradeLabel({ category: category || 'Other' })} autoComplete="off" />
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
