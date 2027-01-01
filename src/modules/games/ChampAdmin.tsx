import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { LIST_TRAITS, TRAIT_NAMES, TRAIT_VALUES, searchChampions, type Champion, type ChampTraits } from '../../lib/champ'
import { useReady } from '../../lib/nest-context'
import { useToast } from '../../lib/toast-context'
import { Portrait } from './ChampParts'

/** In Run the nest: the champions waiting for traits, and fixing any of them. */
export function ChampAdmin() {
  const { api } = useReady()
  const [roster, setRoster] = useState<Champion[] | null>(null)
  const [version, setVersion] = useState<string | undefined>()
  const [find, setFind] = useState('')
  const [editing, setEditing] = useState<Champion | null>(null)

  useEffect(() => {
    let alive = true
    api.champions().then(
      (all) => alive && setRoster(all),
      () => undefined,
    )
    api.champToday().then(
      (t) => alive && setVersion(t.dd_version),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api])

  const waiting = useMemo(() => (roster ?? []).filter((c) => !c.ready), [roster])
  const found = searchChampions(roster ?? [], find, new Set(), 6)

  if (!roster) return null
  const pick = (c: Champion) => {
    setFind('')
    setEditing(c)
  }

  return (
    <section className="panel" aria-labelledby="admin-champs">
      <h2 className="panel__label" id="admin-champs">
        Daily Champ champions
      </h2>
      <p className="champ-admin__count">
        {roster.length - waiting.length} in the daily draw
        {waiting.length > 0 && `, ${waiting.length} waiting for their traits`}
      </p>
      {waiting.length > 0 && (
        <ul className="champ-admin__list" aria-label="Waiting for traits">
          {waiting.map((c) => (
            <li key={c.key}>
              <ChampButton c={c} version={version} onPick={pick} />
            </li>
          ))}
        </ul>
      )}
      <input
        className="champ-admin__find"
        aria-label="Find a champion to change"
        placeholder="Find a champion to change…"
        value={find}
        onChange={(e) => setFind(e.target.value)}
      />
      {find.trim() && (
        <ul className="champ-admin__list" aria-label="Champions found">
          {found.map((c) => (
            <li key={c.key}>
              <ChampButton c={c} version={version} onPick={pick} />
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ChampSheet
          champion={editing}
          version={version}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setRoster((all) => (all ?? []).map((c) => (c.key === saved.key ? saved : c)))
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}

function ChampButton({ c, version, onPick }: { c: Champion; version?: string; onPick: (c: Champion) => void }) {
  return (
    <button type="button" className="champ-admin__item squish" onClick={() => onPick(c)}>
      <Portrait version={version} ddId={c.dd_id} name={c.name} size={32} />
      <span>
        <strong>{c.name}</strong>
        <small>{c.ready ? 'In the draw' : 'Needs traits'}</small>
      </span>
    </button>
  )
}

/** A friendlier line for the database's refusals. */
function saveError(message: string): string {
  if (message.includes('ready_means_complete'))
    return 'Fill in every trait, the title, a region, a weapon, how they get around, a lore fact and an ability before it joins the draw.'
  if (message.includes('lore fact gives'))
    return "A lore fact says the name or a word from the title. Leave it out so the hint doesn't give it away."
  if (message.includes('ability gives'))
    return "An ability says the name or a word from the title. Leave it out (or pick another) so the hint doesn't give it away."
  if (message.includes('known_values')) return "One of the values isn't on the list, or a number is out of range."
  return "That didn't save. Try again in a moment."
}

function ChampSheet({
  champion,
  version,
  onClose,
  onSaved,
}: {
  champion: Champion
  version?: string
  onClose: () => void
  onSaved: (c: Champion) => void
}) {
  const { api } = useReady()
  const toast = useToast()
  const [draft, setDraft] = useState(() => ({
    ...champion,
    regions: champion.regions ?? [],
    weapons: champion.weapons ?? [],
    mobility: champion.mobility ?? [],
    lore: [0, 1, 2].map((i) => champion.lore[i] ?? ''),
    abilities: [0, 1, 2, 3].map((i) => champion.abilities?.[i] ?? ''),
    ultimate: champion.ultimate ?? '',
  }))
  const number = (trait: 'difficulty' | 'skins' | 'ult_cooldown', label: string, min: number, max: number) => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft[trait] ?? ''}
        onChange={(e) => setDraft({ ...draft, [trait]: e.target.value ? Number(e.target.value) : null })}
      />
    </label>
  )
  const [busy, setBusy] = useState(false)

  const toggle = (trait: (typeof LIST_TRAITS)[number], value: string) =>
    setDraft((d) => ({
      ...d,
      [trait]: d[trait].includes(value) ? d[trait].filter((v) => v !== value) : [...d[trait], value],
    }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const traits: ChampTraits = {
      title: draft.title,
      ...Object.fromEntries(LIST_TRAITS.map((t) => [t, draft[t]])),
      damage: draft.damage,
      gender: draft.gender,
      release_year: draft.release_year,
      difficulty: draft.difficulty,
      skins: draft.skins,
      ult_cooldown: draft.ult_cooldown,
      size: draft.size,
      age: draft.age,
      lore: draft.lore.map((l) => l.trim()).filter(Boolean),
      abilities: draft.abilities.map((a) => a.trim()).filter(Boolean),
      ultimate: draft.ultimate.trim() || null,
      ready: draft.ready,
    }
    try {
      const saved = await api.champSave(champion.key, traits)
      toast(saved.ready ? `${saved.name} is in the daily draw` : `${saved.name} is saved`)
      onSaved(saved)
    } catch (err) {
      toast(saveError(err instanceof Error ? err.message : ''))
    } finally {
      setBusy(false)
    }
  }

  // In a portal, so the screen's entry animation can't pin it to the page.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className="sheet rise champ-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`Change ${champion.name}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void save(e)}
      >
        <div className="champ-sheet__head">
          <Portrait version={version} ddId={champion.dd_id} name={champion.name} size={56} />
          <h2 className="screen__title">{champion.name}</h2>
        </div>
        <label className="field">
          <span>Title</span>
          <input value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>
        {LIST_TRAITS.map((trait) => (
          <fieldset key={trait} className="champ-sheet__chips">
            <legend>{TRAIT_NAMES[trait]}</legend>
            {TRAIT_VALUES[trait].map((v) => (
              <button
                key={v}
                type="button"
                className="chip squish"
                aria-pressed={draft[trait].includes(v)}
                onClick={() => toggle(trait, v)}
              >
                {v}
              </button>
            ))}
          </fieldset>
        ))}
        {(['damage', 'gender', 'size', 'age'] as const).map((trait) => (
          <fieldset key={trait} className="champ-sheet__chips">
            <legend>{TRAIT_NAMES[trait]}</legend>
            {TRAIT_VALUES[trait].map((v) => (
              <button
                key={v}
                type="button"
                className="chip squish"
                aria-pressed={draft[trait] === v}
                onClick={() => setDraft({ ...draft, [trait]: v })}
              >
                {v}
              </button>
            ))}
          </fieldset>
        ))}
        <label className="field">
          <span>First released (year)</span>
          <input
            type="number"
            inputMode="numeric"
            min={2009}
            max={2100}
            value={draft.release_year ?? ''}
            onChange={(e) => setDraft({ ...draft, release_year: e.target.value ? Number(e.target.value) : null })}
          />
        </label>
        {number('difficulty', "Difficulty (Riot's 1 to 10)", 1, 10)}
        {number('skins', 'Skins (no chromas)', 0, 500)}
        {number('ult_cooldown', 'Ultimate cooldown at rank 1 (seconds, 0 for none)', 0, 1000)}
        {draft.abilities.map((name, i) => (
          <label key={`a${i}`} className="field">
            <span>Ability {i + 1}</span>
            <input
              value={name}
              maxLength={80}
              onChange={(e) => setDraft({ ...draft, abilities: draft.abilities.map((a, j) => (j === i ? e.target.value : a)) })}
            />
          </label>
        ))}
        <label className="field">
          <span>Ultimate (leave it empty if it gives the name away)</span>
          <input value={draft.ultimate} maxLength={80} onChange={(e) => setDraft({ ...draft, ultimate: e.target.value })} />
        </label>
        {draft.lore.map((fact, i) => (
          <label key={i} className="field">
            <span>Lore fact {i + 1} (without the name)</span>
            <textarea
              rows={2}
              value={fact}
              onChange={(e) => setDraft({ ...draft, lore: draft.lore.map((l, j) => (j === i ? e.target.value : l)) })}
            />
          </label>
        ))}
        <label className="champ-sheet__ready">
          <span>In the daily draw</span>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={draft.ready}
            aria-label="In the daily draw"
            onClick={() => setDraft({ ...draft, ready: !draft.ready })}
          />
        </label>
        <div className="sheet__actions">
          <button type="button" className="button button--soft squish" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button squish" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
