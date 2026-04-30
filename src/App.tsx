import { useMemo, useState } from 'react'
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from './components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { Checkbox } from './components/ui/checkbox'
import { Input } from './components/ui/input'
import { Textarea } from './components/ui/textarea'

type RuleKey = 'nonBasicLands' | 'colorless' | 'colouredCards'
type CurveTypeKey = 'Creature' | 'Instant' | 'Sorcery' | 'Artifact' | 'Enchantment' | 'Planeswalker' | 'Other'

type CardData = { name: string; cmc: number; colors?: string[]; color_identity: string[]; type_line: string; rarity: string; mana_cost: string; set: string; collector_number: string; card_faces?: Array<{ mana_cost: string; colors?: string[] }> }
type ParsedLine = { qty: number; name: string; set: string; collectorNumber: string }

const defaults: Record<RuleKey, number> = { nonBasicLands: 10, colorless: 10, colouredCards: 80 }
const colorRuleTokens: Partial<Record<RuleKey, string>> = {}
const ruleLabels: Record<RuleKey, string> = {
  nonBasicLands: 'Non-basic lands',
  colorless: 'Colourless',
  colouredCards: 'Coloured cards',
}
const curveTypes: CurveTypeKey[] = ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Planeswalker', 'Other']
const curveTypeColors: Record<CurveTypeKey, string> = {
  Creature: '#2563eb',
  Instant: '#14b8a6',
  Sorcery: '#f97316',
  Artifact: '#6b7280',
  Enchantment: '#8b5cf6',
  Planeswalker: '#f43f5e',
  Other: '#334155',
}
const rarityColors: Record<string, string> = {
  common: '#64748b',
  uncommon: '#22c55e',
  rare: '#2563eb',
  mythic: '#f97316',
  special: '#a855f7',
  bonus: '#e11d48',
}
const cubeCurveWeights = [0.03, 0.12, 0.2, 0.2, 0.16, 0.13, 0.09, 0.07]
const rarityOrder = ['common', 'uncommon', 'rare', 'mythic', 'special', 'bonus']
const identityComboOrder: string[] = [
  '',
  'W', 'U', 'B', 'R', 'G',
  'WU', 'WB', 'WR', 'WG', 'UB', 'UR', 'UG', 'BR', 'BG', 'RG',
  'WUB', 'WUR', 'WUG', 'WBR', 'WBG', 'WRG', 'UBR', 'UBG', 'URG', 'BRG',
  'WUBR', 'WUBG', 'WURG', 'WBRG', 'UBRG',
  'WUBRG',
]
const canonicalColorOrder = ['W', 'U', 'B', 'R', 'G'] as const
const canonicalColorRank: Record<string, number> = Object.fromEntries(
  canonicalColorOrder.map((color, index) => [color, index])
) as Record<string, number>
const typicalRarityWeights: Record<string, number> = {
  common: 0.5,
  uncommon: 0.3,
  rare: 0.15,
  mythic: 0.05,
  special: 0.02,
  bonus: 0.02,
}

function manaTokenToClass(token: string): string {
  return token.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function ManaSymbol({ token }: { token: string }) {
  const symbolClass = manaTokenToClass(token)
  if (!symbolClass) return <span>{`{${token}}`}</span>
  return <i className={`ms ms-cost ms-${symbolClass}`} aria-label={`{${token}}`} title={`{${token}}`} />
}

function PipAxisTick(props: { x?: number; y?: number; payload?: { value?: string } }) {
  const { x = 0, y = 0, payload } = props
  const token = payload?.value ?? ''
  return (
    <g transform={`translate(${x},${y})`}>
      <foreignObject x={-24} y={-12} width={24} height={24}>
        <div className="flex h-6 w-6 items-center justify-center">
          <ManaSymbol token={token} />
        </div>
      </foreignObject>
    </g>
  )
}

function CountLabel(props: { x?: number; y?: number; width?: number; height?: number; value?: number | string }) {
  const { x = 0, y = 0, width = 0, height = 0, value = 0 } = props
  return (
    <text x={x + width + 6} y={y + height / 2} fill="#0f172a" fontSize={12} dominantBaseline="middle">
      {value}
    </text>
  )
}

function ColorIdentityTick(props: { x?: number; y?: number; payload?: { value?: string } }) {
  const { x = 0, y = 0, payload } = props
  const identity = payload?.value ?? ''
  const symbols = identity ? identity.split('') : ['C']
  return (
    <g transform={`translate(${x},${y})`}>
      <foreignObject x={-140} y={-12} width={140} height={24}>
        <div className="flex h-6 w-[136px] items-center justify-end gap-1 pr-1">
          {symbols.map((symbol) => (
            <ManaSymbol key={`${identity}-${symbol}`} token={symbol} />
          ))}
        </div>
      </foreignObject>
    </g>
  )
}

function formatIdentityLabel(identity: string): string {
  if (!identity) return '{C}'
  return identity.split('').map((symbol) => `{${symbol}}`).join('')
}

function normalizeColorIdentity(identity: string[]): string {
  return [...identity].sort((a, b) => (canonicalColorRank[a] ?? 99) - (canonicalColorRank[b] ?? 99)).join('')
}

function getCardTypeBucket(typeLine: string): CurveTypeKey {
  for (const type of curveTypes) {
    if (type !== 'Other' && typeLine.includes(type)) return type
  }
  return 'Other'
}

function parseCardLine(line: string): ParsedLine | null {
  const match = line.match(/^(\d+)\s+(.*?)\s+\(([^)]+)\)\s+(\S+)/)
  if (!match) return null
  return { qty: Number(match[1]), name: match[2], set: match[3].toLowerCase(), collectorNumber: match[4] }
}

function getColors(card: CardData): string[] {
  if (card.colors !== undefined) return card.colors
  if (card.card_faces) {
    const all = new Set<string>()
    for (const face of card.card_faces) for (const c of face.colors ?? []) all.add(c)
    return [...all]
  }
  return []
}

function getModeValue(values: number[]): number {
  if (values.length === 0) return 0
  const frequencies = new Map<number, number>()
  for (const value of values) frequencies.set(value, (frequencies.get(value) ?? 0) + 1)
  let bestValue = values[0]
  let bestFrequency = frequencies.get(bestValue) ?? 0
  for (const [value, frequency] of frequencies.entries()) {
    if (frequency > bestFrequency || (frequency === bestFrequency && value < bestValue)) {
      bestValue = value
      bestFrequency = frequency
    }
  }
  return bestValue
}

function App() {
  const params = new URLSearchParams(window.location.search)
  const [input, setInput] = useState('')
  const [cards, setCards] = useState<CardData[]>([])
  const [loading, setLoading] = useState(false)
  const [rules, setRules] = useState<Record<RuleKey, number>>({ ...defaults, ...Object.fromEntries(Object.keys(defaults).map(k => [k, Number(params.get(k) ?? defaults[k as RuleKey])])) as Record<RuleKey, number> })
  const [enabled, setEnabled] = useState<Record<RuleKey, boolean>>({ nonBasicLands: true, colorless: true, colouredCards: true })

  const parsedLines = useMemo(
    () => input.split('\n').map(l => l.trim()).filter(Boolean).map(parseCardLine).filter((l): l is ParsedLine => l !== null),
    [input]
  )

  async function fetchCards() {
    setLoading(true)
    const seen = new Set<string>()
    const uniqueIdentifiers: Array<{ set: string; collector_number: string }> = []
    for (const p of parsedLines) {
      const key = `${p.set}#${p.collectorNumber}`
      if (!seen.has(key)) {
        seen.add(key)
        uniqueIdentifiers.push({ set: p.set, collector_number: p.collectorNumber })
      }
    }
    const cardMap = new Map<string, CardData>()
    for (let i = 0; i < uniqueIdentifiers.length; i += 75) {
      const batch = uniqueIdentifiers.slice(i, i + 75)
      const res = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: batch }) })
      const json = await res.json()
      for (const card of (json.data ?? []) as CardData[]) {
        cardMap.set(`${card.set}#${card.collector_number}`, card)
      }
    }
    const expandedCards: CardData[] = []
    for (const p of parsedLines) {
      const card = cardMap.get(`${p.set}#${p.collectorNumber}`)
      if (card) {
        for (let i = 0; i < p.qty; i++) expandedCards.push(card)
      }
    }
    setCards(expandedCards)
    setLoading(false)
    const q = new URLSearchParams(window.location.search)
    Object.entries(rules).forEach(([k, v]) => q.set(k, String(v)))
    window.history.replaceState(null, '', `${window.location.pathname}?${q.toString()}`)
  }

  const stats = useMemo(() => {
    const spellCount = cards.length
    const landCount = cards.filter(c => c.type_line.includes('Land')).length
    const nonLandCards = cards.filter(c => !c.type_line.includes('Land'))
    const nonBasicLands = cards.filter(c => c.type_line.includes('Land') && !c.type_line.includes('Basic')).length
    const colorless = nonLandCards.filter(c => getColors(c).length === 0).length
    const colouredCards = nonLandCards.filter(c => getColors(c).length > 0).length
    const pipCounts = { W: 0, U: 0, B: 0, R: 0, G: 0 }
    for (const c of cards) {
      const cost = c.mana_cost || c.card_faces?.[0]?.mana_cost || ''
      for (const pip of cost.match(/[WUBRG]/g) ?? []) pipCounts[pip as keyof typeof pipCounts] += 1
    }
    const rarities = cards.reduce((acc, c) => ((acc[c.rarity] = (acc[c.rarity] ?? 0) + 1), acc), {} as Record<string, number>)
    const rarityKeys = Object.keys(rarities).sort((a, b) => {
      const aIdx = rarityOrder.indexOf(a)
      const bIdx = rarityOrder.indexOf(b)
      if (aIdx === -1 && bIdx === -1) return a.localeCompare(b)
      if (aIdx === -1) return 1
      if (bIdx === -1) return -1
      return aIdx - bIdx
    })
    const rarityWeightTotal = rarityKeys.reduce((sum, rarity) => sum + (typicalRarityWeights[rarity] ?? 0.01), 0)
    const rarityData = rarityKeys.map((rarity) => ({
      rarity,
      count: rarities[rarity],
      expected: spellCount * ((typicalRarityWeights[rarity] ?? 0.01) / rarityWeightTotal),
    }))
    const mono = cards.filter(c => getColors(c).length === 1).length
    const multi = cards.filter(c => getColors(c).length > 1).length
    const pipData = Object.entries(pipCounts).map(([pip, count]) => ({ pip, count }))
    const colorIdentityData = identityComboOrder.map((identity) => ({ identity, count: 0 }))
    const bucketIndex = new Map(identityComboOrder.map((identity, idx) => [identity, idx]))
    for (const card of nonLandCards) {
      const sortedIdentity = normalizeColorIdentity(card.color_identity ?? [])
      const idx = bucketIndex.get(sortedIdentity)
      if (idx !== undefined) colorIdentityData[idx].count += 1
    }
    const visibleColorIdentityData = colorIdentityData.filter((bucket) => bucket.count > 0)
    const colorIdentityChartHeight = Math.max(220, visibleColorIdentityData.length * 28 + 40)
    const curve = Array.from({ length: 8 }, (_, i) => {
      const bucket = { cmc: i === 7 ? '7+' : String(i), count: 0, expected: nonLandCards.length * cubeCurveWeights[i] } as { cmc: string; count: number; expected: number } & Record<CurveTypeKey, number>
      curveTypes.forEach((type) => {
        bucket[type] = 0
      })
      for (const card of nonLandCards) {
        const inSlot = i === 7 ? card.cmc >= 7 : Math.round(card.cmc) === i
        if (!inSlot) continue
        const type = getCardTypeBucket(card.type_line)
        bucket[type] += 1
        bucket.count += 1
      }
      return bucket
    })
    const curveNormal = getModeValue(curve.map((bucket) => bucket.count))
    const pipValues = Object.values(pipCounts)
    const equalPipDistribution = pipValues.every((value) => value === pipValues[0])
    return { spellCount, landCount, nonBasicLands, colorless, colouredCards, pipCounts, pipData, colorIdentityData: visibleColorIdentityData, colorIdentityChartHeight, rarities, rarityData, mono, multi, curve, curveNormal, equalPipDistribution }
  }, [cards])

  const ruleWarnings = [
    ['nonBasicLands', stats.nonBasicLands], ['colorless', stats.colorless], ['colouredCards', stats.colouredCards],
  ].filter(([k, value]) => enabled[k as RuleKey] && (value as number) !== rules[k as RuleKey])

  return (
    <main className="mx-auto max-w-6xl p-6 space-y-6">
      <Card><CardHeader><CardTitle>Magic Cube Distribution Checker</CardTitle></CardHeader><CardContent className="space-y-3">
        <Textarea placeholder="Paste deck export lines" value={input} onChange={(e) => setInput(e.target.value)} />
        <Button onClick={fetchCards} disabled={loading}>{loading ? 'Loading…' : 'Fetch from Scryfall'}</Button>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Rules</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">
        {(Object.keys(rules) as RuleKey[]).map((k) => <div className="flex items-center gap-3" key={k}><Checkbox checked={enabled[k]} onCheckedChange={(v) => setEnabled(s => ({ ...s, [k]: Boolean(v) }))} /><span className="w-32 inline-flex items-center gap-1">{ruleLabels[k]}{colorRuleTokens[k] ? <ManaSymbol token={colorRuleTokens[k]} /> : null}</span><Input type="number" value={rules[k]} onChange={(e) => setRules(s => ({ ...s, [k]: Number(e.target.value) }))} /></div>)}
      </CardContent></Card>

      {(ruleWarnings.length > 0 || !stats.equalPipDistribution) && (
        <Card className="border-red-300">
          <CardHeader><CardTitle>Warnings</CardTitle></CardHeader>
          <CardContent>
            {ruleWarnings.map(([k, v]) => <p key={k}>{ruleLabels[k as RuleKey]}: {v} (target {rules[k as RuleKey]})</p>)}
            {!stats.equalPipDistribution && <p>Pip distribution is not equal across W/U/B/R/G.</p>}
          </CardContent>
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <Card><CardHeader><CardTitle>Mana Curve</CardTitle></CardHeader><CardContent className="h-72"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={stats.curve}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="cmc" /><YAxis allowDecimals={false} /><Tooltip /><Legend />{curveTypes.map((type) => <Bar key={type} dataKey={type} stackId="types" fill={curveTypeColors[type]} />)}<Line type="monotone" dataKey="expected" stroke="#0f172a" strokeWidth={2} dot={false} name="Expected Cube Curve" /></ComposedChart></ResponsiveContainer></CardContent></Card>
        <Card>
          <CardHeader><CardTitle>Pip Distribution <span className="text-sm font-normal text-muted-foreground">(coloured symbols in casting cost)</span></CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={stats.pipData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey="pip" tick={<PipAxisTick />} width={36} interval={0} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#1f2937" label={{ position: 'right', fill: '#0f172a', fontSize: 12 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <p className="text-sm text-muted-foreground">Mono: {stats.mono} · Multicolour: {stats.multi} · Land: {stats.landCount} · Colourless: {stats.colorless}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Colour Identity</CardTitle></CardHeader>
        <CardContent style={{ height: `${stats.colorIdentityChartHeight}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={stats.colorIdentityData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" allowDecimals={false} />
              <YAxis type="category" dataKey="identity" tick={<ColorIdentityTick />} width={132} interval={0} />
              <Tooltip labelFormatter={(value) => formatIdentityLabel(String(value))} />
              <Bar dataKey="count" fill="#0f766e">
                <LabelList dataKey="count" content={<CountLabel />} />
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Rarities</CardTitle></CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={stats.rarityData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="rarity" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="count">
                  {stats.rarityData.map((entry) => <Cell key={entry.rarity} fill={rarityColors[entry.rarity] ?? '#334155'} />)}
                </Bar>
                <Line type="monotone" dataKey="expected" stroke="#0f172a" strokeWidth={2} dot={false} name="Expected Rarity Curve" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div>{Object.entries(stats.rarities).map(([r, c]) => <p key={r} className="capitalize">{r}: {c}</p>)}</div>
        </CardContent>
      </Card>
    </main>
  )
}

export default App
