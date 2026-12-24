import { useState } from 'react';
import { DEFAULT_PHRASES, type Phrase } from './content';
import { MAX_PHRASES, cleanPhrases } from './phrases';

interface Props {
  phrases: Phrase[];
  onSave: (phrases: Phrase[]) => void;
  onCancel: () => void;
}

const field = 'border-line-strong bg-bg min-h-10 rounded-lg border px-3 text-base';

/** Caregiver screen for adding, changing and grouping the quick phrases. */
export function PhraseEditor({ phrases, onSave, onCancel }: Props) {
  const [rows, setRows] = useState(phrases);
  const change = (id: string, patch: Partial<Phrase>) => setRows((r) => r.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const groups = [...new Set(rows.map((p) => p.group))];

  return (
    <div>
      <p className="text-muted mt-2 text-sm">
        Phrases with the same group name are scanned together. They are saved on this computer only.
      </p>
      <datalist id="phrase-groups">
        {groups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <ul className="mt-4 grid max-h-[50vh] gap-2 overflow-y-auto pr-1">
        {rows.map((p, i) => (
          <li key={p.id} className="grid grid-cols-[1fr_10rem_auto] gap-2">
            <input
              className={field}
              aria-label={'Phrase ' + (i + 1)}
              placeholder="What should be said"
              maxLength={80}
              value={p.text}
              // A hint written for the old words would mislead under new ones.
              onChange={(e) => change(p.id, { text: e.target.value, hint: undefined })}
            />
            <input
              className={field}
              aria-label={'Group of phrase ' + (i + 1)}
              placeholder="Group"
              list="phrase-groups"
              maxLength={24}
              value={p.group}
              onChange={(e) => change(p.id, { group: e.target.value })}
            />
            <button type="button" className="btn btn-ghost px-3 text-sm" onClick={() => setRows((r) => r.filter((x) => x.id !== p.id))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn min-h-11 px-4"
          disabled={rows.length >= MAX_PHRASES}
          onClick={() => setRows((r) => [...r, { id: crypto.randomUUID(), text: '', group: groups.at(-1) ?? 'My phrases' }])}
        >
          Add phrase
        </button>
        <button type="button" className="btn btn-ghost min-h-11 px-4" onClick={() => setRows(DEFAULT_PHRASES)}>
          Restore defaults
        </button>
        <span className="flex-1" />
        <button type="button" className="btn btn-ghost min-h-11 px-4" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary min-h-11 px-5" onClick={() => onSave(cleanPhrases(rows))}>
          Save phrases
        </button>
      </div>
    </div>
  );
}
