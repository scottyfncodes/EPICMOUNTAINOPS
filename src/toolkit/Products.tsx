import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CATEGORIES,
  centsToInput,
  CSV_COLUMNS,
  daysSince,
  localToday,
  money,
  parseMoney,
  PRICE_STALE_DAYS,
  productName,
  productsFromCsv,
  productsToCsv,
  type Condition,
  type CsvRowResult,
  type Product,
} from '../../shared/toolkit'
import { Icon } from '../components/Icon'
import { ToolStrip } from './screening/parts'
import { Sheet } from '../components/Sheet'
import { EmptyState } from '../components/ui'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { lineFromProduct, useToolkit } from '../lib/toolkit'
import { fmtDay, MoneyInput, Pick } from './parts'

type CondFilter = 'all' | Condition

/**
 * Product lookup: the owner's catalog, searchable as you type. Tap + to put
 * a product straight into the quote; tap the row to edit it. Owner only —
 * the catalog holds non-public prices.
 */
export function ProductsPage() {
  const { canEdit, requestEdit, toast } = useStore()
  const tk = useToolkit()
  const [q, setQ] = useState('')
  const [cond, setCond] = useState<CondFilter>('all')
  const [cat, setCat] = useState<string>('all')
  const [editing, setEditing] = useState<{ product: Product | null } | null>(null)
  const [importing, setImporting] = useState(false)
  const today = localToday()

  useEffect(() => {
    tk.loadCatalog(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit])

  const categories = useMemo(() => [...new Set(tk.catalog.map((p) => p.category))].sort(), [tk.catalog])
  const list = useMemo(
    () => tk.searchCatalog(q, 500).filter((p) => (cond === 'all' || p.condition === cond) && (cat === 'all' || p.category === cat)),
    [tk, q, cond, cat],
  )

  if (!canEdit || tk.catalogState === 'owner-only')
    return (
      <div className="page page--narrow tk">
        <ToolStrip />
      <header className="tk-head">
          <div>
            <p className="kicker">JR Trades toolkit</p>
            <h1 className="tk-head__title">Product lookup</h1>
          </div>
        </header>
        <EmptyState icon="lock" title="Owner only" action={<button className="btn btn--primary" onClick={requestEdit}>Sign in</button>}>
          The catalog holds non-public prices, so only the owner can open it. The quote calculator still works — enter items by hand.
        </EmptyState>
        <p className="homesec">
          <Link className="textlink" to="/toolkit">
            <Icon name="back" size={14} /> Back to the quote
          </Link>
        </p>
      </div>
    )

  const addToQuote = (p: Product) => {
    tk.addLine(lineFromProduct(p))
    toast(`Added ${productName(p)} to ${tk.quote.packages.length > 1 ? tk.quote.packages[tk.active].name : 'the quote'}`)
  }

  const exportCsv = () => {
    const blob = new Blob([productsToCsv(tk.catalog)], { type: 'text/csv;charset=utf-8' })
    download(blob, `emo-products-${today}.csv`)
  }

  return (
    <div className="page page--narrow tk">
      <ToolStrip />
      <header className="tk-head">
        <div>
          <p className="kicker">JR Trades toolkit</p>
          <h1 className="tk-head__title">Product lookup</h1>
        </div>
        <button className="btn btn--primary btn--small" onClick={() => setEditing({ product: null })}>
          <Icon name="plus" size={16} /> Product
        </button>
      </header>

      <div className="searchbar tk-find__bar tk-find__bar--page" role="search">
        <Icon name="search" size={20} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Brand, model, SKU or size" aria-label="Search products" autoComplete="off" enterKeyHint="search" />
        {q && (
          <button className="iconbtn iconbtn--lg" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      {tk.catalog.length > 0 && (
        <div className="tk-filters" aria-label="Filters">
          {(['all', 'new', 'used'] as CondFilter[]).map((c) => (
            <button key={c} className={`tk-chip ${cond === c ? 'is-on' : ''}`} aria-pressed={cond === c} onClick={() => setCond(c)}>
              {c === 'all' ? 'All' : c === 'new' ? 'New' : 'Used'}
            </button>
          ))}
          {categories.length > 1 && (
            <select className="input input--compact tk-filters__cat" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {tk.catalogState === 'loading' && !tk.catalog.length ? (
        <div className="skeleton-list" aria-busy="true">
          <span />
          <span />
          <span />
        </div>
      ) : tk.catalogState === 'error' && !tk.catalog.length ? (
        <EmptyState icon="warning" title="Couldn’t load the catalog" action={<button className="btn btn--ghost" onClick={() => tk.loadCatalog(true)}>Try again</button>}>
          {tk.catalogError}
        </EmptyState>
      ) : !tk.catalog.length ? (
        <EmptyState icon="tag" title="No products yet">
          Add products one at a time, or import a spreadsheet saved as CSV. Until then, the quote calculator works with items entered by hand.
        </EmptyState>
      ) : list.length ? (
        <>
          <p className="tk-count">
            {list.length === tk.catalog.length ? `${list.length} product${list.length === 1 ? '' : 's'}` : `${list.length} of ${tk.catalog.length}`}
          </p>
          <ul className="tk-prods" aria-label="Products">
            {list.map((p) => {
              const age = daysSince(p.lastVerified, today)
              return (
                <li key={p.id} className="tk-prod">
                  <button className="tk-prod__main" onClick={() => setEditing({ product: p })} aria-label={`Edit ${productName(p)}`}>
                    <span className="tk-prod__name">{productName(p)}</span>
                    <span className="tk-prod__meta">
                      {[p.category, p.size, p.condition === 'used' ? 'Used' : 'New'].filter(Boolean).join(' · ')}
                      {p.sku && <span className="mono"> · {p.sku}</span>}
                    </span>
                    <span className={`tk-prod__checked ${age > PRICE_STALE_DAYS ? 'is-stale' : ''}`}>
                      {age <= 0 ? 'Price checked today' : `Price checked ${fmtDay(p.lastVerified)}`}
                      {age > PRICE_STALE_DAYS ? ` · ${age} days ago` : ''}
                    </span>
                  </button>
                  <span className="tk-prod__price">{money(p.priceCents)}</span>
                  <button className="iconbtn iconbtn--lg tk-prod__add" onClick={() => addToQuote(p)} aria-label={`Add ${productName(p)} to the quote`}>
                    <Icon name="plus" size={20} />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <EmptyState icon="search" title="No matches">
          Nothing in the catalog matches “{q.trim()}”. Check the spelling, or add it to the quote by hand.
        </EmptyState>
      )}

      <section className="tk-sec" aria-labelledby="h-bulk">
        <h2 id="h-bulk" className="homehead">
          Bulk
        </h2>
        <div className="row gap-s wrap">
          <button className="btn btn--ghost" onClick={() => setImporting(true)}>
            <Icon name="upload" size={16} /> Import CSV
          </button>
          {tk.catalog.length > 0 && (
            <button className="btn btn--ghost" onClick={exportCsv}>
              <Icon name="download" size={16} /> Export CSV
            </button>
          )}
        </div>
      </section>
      <p className="tk-fine">Prices here are your own record. Check them against the store’s current price before quoting; nothing here comes from the point-of-sale system.</p>

      <ProductSheet open={Boolean(editing)} product={editing?.product ?? null} categories={categories} onClose={() => setEditing(null)} onAdd={addToQuote} />
      <ImportSheet open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/* ------------------------------------------------------------------ */
function ProductSheet({ open, product, categories, onClose, onAdd }: { open: boolean; product: Product | null; categories: string[]; onClose: () => void; onAdd: (p: Product) => void }) {
  const { toast } = useStore()
  const tk = useToolkit()
  const today = localToday()
  const [f, setF] = useState({ brand: '', model: '', category: '', sku: '', size: '', condition: 'new' as Condition, price: '', lastVerified: today })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    setF(
      product
        ? { brand: product.brand, model: product.model, category: product.category, sku: product.sku || '', size: product.size || '', condition: product.condition, price: centsToInput(product.priceCents), lastVerified: product.lastVerified }
        : { brand: '', model: '', category: '', sku: '', size: '', condition: 'new', price: '', lastVerified: today },
    )
  }, [open, product, today])

  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const cents = parseMoney(f.price)
  const suggestions = [...new Set([...CATEGORIES, ...categories])]

  const save = async () => {
    if (cents === null) return setErr('Enter the price, e.g. 195 or 49.99.')
    setBusy(true)
    setErr(null)
    try {
      const saved = await api.saveProduct({
        id: product?.id,
        brand: f.brand,
        model: f.model,
        category: f.category,
        sku: f.sku,
        size: f.size,
        condition: f.condition,
        priceCents: cents,
        lastVerified: f.lastVerified || today,
      })
      tk.setCatalog((list) => (product ? list.map((p) => (p.id === saved.id ? saved : p)) : [...list, saved]))
      toast(product ? 'Product saved' : 'Product added')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!product || !confirm(`Delete ${productName(product)} from the catalog? Quotes already holding it keep their line.`)) return
    setBusy(true)
    try {
      await api.removeProduct(product.id)
      tk.setCatalog((list) => list.filter((p) => p.id !== product.id))
      toast('Product deleted', 'info')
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
      className="sheet--compact tk-sheet"
      kicker="Product catalog"
      title={product ? productName(product) : 'New product'}
      labelledBy="product-title"
      footer={
        <div className="tk-sheet__foot">
          {product && (
            <button type="button" className="btn btn--danger-ghost" onClick={remove} disabled={busy} aria-label="Delete product">
              <Icon name="trash" size={16} />
            </button>
          )}
          {product && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                onAdd(product)
                onClose()
              }}
            >
              <Icon name="plus" size={16} /> Quote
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
        <div className="tk-two">
          <Text id="p-brand" label="Brand" value={f.brand} onChange={set('brand')} placeholder="e.g. Salomon" />
          <Text id="p-model" label="Model" value={f.model} onChange={set('model')} placeholder="e.g. QST Jr" />
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="p-category">
            Category
          </label>
          <input id="p-category" className="input" list="p-categories" value={f.category} onChange={(e) => set('category')(e.target.value)} placeholder="e.g. Skis" autoComplete="off" />
          <datalist id="p-categories">
            {suggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <Pick
          label="Condition"
          options={[
            { value: 'new', label: 'New' },
            { value: 'used', label: 'Used' },
          ]}
          value={f.condition}
          onChange={(v) => setF((x) => ({ ...x, condition: v as Condition }))}
          className="tk-pick--even"
        />
        <div className="tk-two">
          <Text id="p-size" label="Size" optional value={f.size} onChange={set('size')} placeholder="e.g. 130" />
          <Text id="p-sku" label="SKU / item #" optional value={f.sku} onChange={set('sku')} placeholder="" mono />
        </div>
        <MoneyInput id="p-price" label="Price" value={f.price} onChange={set('price')} invalid={f.price !== '' && cents === null} />
        <div className="fi">
          <label className="fi__label" htmlFor="p-verified">
            Price last verified
          </label>
          <div className="row gap-s">
            <input id="p-verified" className="input grow" type="date" max={today} value={f.lastVerified} onChange={(e) => set('lastVerified')(e.target.value)} />
            {f.lastVerified !== today && (
              <button type="button" className="btn btn--ghost" onClick={() => set('lastVerified')(today)}>
                Today
              </button>
            )}
          </div>
        </div>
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

function Text({ id, label, value, onChange, placeholder, optional, mono }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; optional?: boolean; mono?: boolean }) {
  return (
    <div className="fi">
      <label className="fi__label" htmlFor={id}>
        {label} {optional && <span className="fi__req">optional</span>}
      </label>
      <input id={id} className={`input ${mono ? 'mono' : ''}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" autoCapitalize={mono ? 'characters' : 'words'} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* CSV import: preview first, then one transaction                     */
/* ------------------------------------------------------------------ */
function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useStore()
  const tk = useToolkit()
  const [textIn, setTextIn] = useState('')
  const [fileName, setFileName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTextIn('')
      setFileName(null)
      setErr(null)
    }
  }, [open])

  const parsed = useMemo(() => (textIn.trim() ? productsFromCsv(textIn, localToday()) : null), [textIn])
  const good = parsed?.rows.filter((r): r is CsvRowResult & { product: NonNullable<CsvRowResult['product']> } => Boolean(r.product)) || []
  const bad = parsed?.rows.filter((r) => r.error) || []

  const run = async () => {
    if (!good.length) return
    setBusy(true)
    setErr(null)
    try {
      const r = await api.importProducts(good.map((g) => g.product))
      await tk.loadCatalog(true)
      toast(`Imported ${r.added} new, ${r.updated} updated`)
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const template = () => download(new Blob([CSV_COLUMNS.join(',') + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'emo-products-template.csv')

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      className="sheet--compact tk-sheet"
      kicker="Product catalog"
      title="Import CSV"
      labelledBy="import-title"
      footer={
        <div className="tk-sheet__foot">
          <button type="button" className="btn btn--primary grow" onClick={run} disabled={busy || !good.length}>
            {busy ? 'Importing…' : good.length ? `Import ${good.length} product${good.length === 1 ? '' : 's'}` : 'Import'}
          </button>
        </div>
      }
    >
      <div className="form tk-form">
        <p className="muted">
          One product per row. Columns: <span className="mono">{CSV_COLUMNS.join(', ')}</span>. Condition is <i>new</i> or <i>used</i>; a row without a date is marked verified today. A row
          matching an existing product (same SKU — or brand and model — condition and size) updates it.
        </p>
        <div className="row gap-s wrap">
          <label className="btn btn--ghost tk-file">
            <Icon name="upload" size={16} /> {fileName ? 'Choose another file' : 'Choose a CSV file'}
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                if (file.size > 2_000_000) return setErr('That file is larger than 2 MB.')
                setFileName(file.name)
                setTextIn(await file.text())
              }}
            />
          </label>
          <button type="button" className="btn btn--ghost" onClick={template}>
            <Icon name="download" size={16} /> Template
          </button>
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="csv-text">
            {fileName ? fileName : 'Or paste the rows'}
          </label>
          <textarea
            id="csv-text"
            className="input mono tk-csv"
            value={textIn}
            onChange={(e) => {
              setFileName(null)
              setTextIn(e.target.value)
            }}
            placeholder={`${CSV_COLUMNS.join(',')}\n…`}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
          />
        </div>
        {parsed && parsed.missing.length > 0 && (
          <p className="error-text" role="alert">
            The first row needs column headers. Missing: {parsed.missing.join(', ')}.
          </p>
        )}
        {parsed && !parsed.missing.length && (
          <div className="tk-preview" aria-live="polite">
            <p>
              <b>{good.length}</b> ready to import{bad.length ? <> · <b>{bad.length}</b> skipped</> : ''}
            </p>
            {good.length > 0 && (
              <ul className="tk-preview__list">
                {good.slice(0, 4).map((g) => (
                  <li key={g.line}>
                    <span>{productName(g.product)}</span>
                    <span className="mono">{money(g.product.priceCents)}</span>
                  </li>
                ))}
                {good.length > 4 && <li className="muted">…and {good.length - 4} more</li>}
              </ul>
            )}
            {bad.length > 0 && (
              <ul className="tk-flags">
                {bad.slice(0, 8).map((b) => (
                  <li key={b.line} className="tk-flag tk-flag--warn">
                    <Icon name="warning" size={15} />
                    <span>
                      Row {b.line}: {b.error}
                    </span>
                  </li>
                ))}
                {bad.length > 8 && <li className="muted">…and {bad.length - 8} more rows skipped</li>}
              </ul>
            )}
          </div>
        )}
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
      </div>
    </Sheet>
  )
}
