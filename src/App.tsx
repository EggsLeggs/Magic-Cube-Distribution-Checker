import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { Checkbox } from './components/ui/checkbox'
import { Input } from './components/ui/input'
import { Textarea } from './components/ui/textarea'

type RuleKey = 'spells' | 'nonBasicLands' | 'colorless' | 'white' | 'blue' | 'black' | 'red' | 'green'

type CardData = { name: string; cmc: number; colors: string[]; color_identity: string[]; type_line: string; rarity: string; mana_cost: string }

const defaults: Record<RuleKey, number> = { spells: 100, nonBasicLands: 10, colorless: 10, white: 20, blue: 20, black: 20, red: 20, green: 20 }

function App() {
  const params = new URLSearchParams(window.location.search)
  const [input, setInput] = useState('')
  const [cards, setCards] = useState<CardData[]>([])
  const [loading, setLoading] = useState(false)
  const [rules, setRules] = useState<Record<RuleKey, number>>({ ...defaults, ...Object.fromEntries(Object.keys(defaults).map(k => [k, Number(params.get(k) ?? defaults[k as RuleKey])])) as Record<RuleKey, number> })
  const [enabled, setEnabled] = useState<Record<RuleKey, boolean>>({ spells: true, nonBasicLands: true, colorless: true, white: true, blue: true, black: true, red: true, green: true })

  const parsedNames = useMemo(() => input.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.replace(/^\d+\s+/, '').replace(/\s+\([^)]*\)\s+\d+$/, '')), [input])

  async function loadFromMoxfield() {
    const id = input.match(/moxfield\.com\/decks\/([A-Za-z0-9_-]+)/)?.[1]
    if (!id) return
    setLoading(true)
    const res = await fetch(`https://api2.moxfield.com/v2/decks/all/${id}`)
    const json = await res.json()
    const deckLines = Object.values(json.mainboard as Record<string, { quantity: number; card: { name: string } }>).map(v => `${v.quantity} ${v.card.name}`)
    setInput(deckLines.join('\n'))
    setLoading(false)
  }

  async function fetchCards() {
    setLoading(true)
    const identifiers = parsedNames.slice(0, 75).map(name => ({ name }))
    const res = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers }) })
    const json = await res.json()
    setCards((json.data ?? []) as CardData[])
    setLoading(false)
    const q = new URLSearchParams(window.location.search)
    Object.entries(rules).forEach(([k, v]) => q.set(k, String(v)))
    window.history.replaceState(null, '', `${window.location.pathname}?${q.toString()}`)
  }

  const stats = useMemo(() => {
    const spellCount = cards.length
    const nonBasicLands = cards.filter(c => c.type_line.includes('Land') && !c.type_line.includes('Basic')).length
    const colorless = cards.filter(c => c.color_identity.length === 0).length
    const pipCounts = { W: 0, U: 0, B: 0, R: 0, G: 0 }
    for (const c of cards) {
      for (const pip of c.mana_cost.match(/[WUBRG]/g) ?? []) pipCounts[pip as keyof typeof pipCounts] += 1
    }
    const rarities = cards.reduce((acc, c) => ((acc[c.rarity] = (acc[c.rarity] ?? 0) + 1), acc), {} as Record<string, number>)
    const mono = cards.filter(c => c.colors.length === 1).length
    const multi = cards.filter(c => c.colors.length > 1).length
    const curve = Array.from({ length: 8 }, (_, i) => ({ cmc: i === 7 ? '7+' : String(i), count: cards.filter(c => (i === 7 ? c.cmc >= 7 : Math.round(c.cmc) === i)).length }))
    return { spellCount, nonBasicLands, colorless, pipCounts, rarities, mono, multi, curve }
  }, [cards])

  const ruleWarnings = [
    ['spells', stats.spellCount], ['nonBasicLands', stats.nonBasicLands], ['colorless', stats.colorless], ['white', stats.pipCounts.W], ['blue', stats.pipCounts.U], ['black', stats.pipCounts.B], ['red', stats.pipCounts.R], ['green', stats.pipCounts.G],
  ].filter(([k, value]) => enabled[k as RuleKey] && (value as number) > rules[k as RuleKey])

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6">
      <Card><CardHeader><CardTitle>Magic Cube Distribution Checker</CardTitle></CardHeader><CardContent className="space-y-3">
        <Input placeholder="Paste Moxfield URL" value={input.startsWith('http') ? input : ''} onChange={(e) => setInput(e.target.value)} />
        <Button variant="outline" onClick={loadFromMoxfield}>Load Deck from Moxfield</Button>
        <Textarea placeholder="Or paste deck export lines" value={input} onChange={(e) => setInput(e.target.value)} />
        <Button onClick={fetchCards} disabled={loading}>{loading ? 'Loading…' : 'Fetch from Scryfall'}</Button>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Rules</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">
        {(Object.keys(rules) as RuleKey[]).map((k) => <div className="flex items-center gap-3" key={k}><Checkbox checked={enabled[k]} onCheckedChange={(v) => setEnabled(s => ({ ...s, [k]: Boolean(v) }))} /><span className="w-32 capitalize">{k}</span><Input type="number" value={rules[k]} onChange={(e) => setRules(s => ({ ...s, [k]: Number(e.target.value) }))} /></div>)}
      </CardContent></Card>

      {ruleWarnings.length > 0 && <Card className="border-red-300"><CardHeader><CardTitle>Warnings</CardTitle></CardHeader><CardContent>{ruleWarnings.map(([k, v]) => <p key={k}>{k}: {v} exceeds {rules[k as RuleKey]}</p>)}</CardContent></Card>}

      <div className="grid md:grid-cols-2 gap-6">
        <Card><CardHeader><CardTitle>Mana Curve</CardTitle></CardHeader><CardContent className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={stats.curve}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="cmc" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#1f2937" /></BarChart></ResponsiveContainer></CardContent></Card>
        <Card><CardHeader><CardTitle>Pip Distribution</CardTitle></CardHeader><CardContent className="space-y-2">{Object.entries(stats.pipCounts).map(([k, v]) => <div key={k} className="flex justify-between"><span>{`{${k}}`}</span><span>{v}</span></div>)}<p className="pt-2 text-sm text-muted-foreground">Mono: {stats.mono} · Multicolour: {stats.multi}</p></CardContent></Card>
      </div>

      <Card><CardHeader><CardTitle>Rarities</CardTitle></CardHeader><CardContent>{Object.entries(stats.rarities).map(([r, c]) => <p key={r} className="capitalize">{r}: {c}</p>)}</CardContent></Card>
    </main>
  )
}

export default App
