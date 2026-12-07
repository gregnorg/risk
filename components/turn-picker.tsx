import { useId, useRef, useState } from "react";

type Option = { value: number; label: string };
type PickerProps = {
  label: string;
  options: Option[];
  sideways: boolean;
  name?: string;
} & ({ value: number; onChange: (value: number) => void; defaultValue?: never }
  | { defaultValue: number; value?: never; onChange?: never });

export function armyOptions(minimum: number, maximum: number) {
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => {
    const value = minimum + index;
    return { value, label: String(value) };
  });
}

export function TurnPicker({ label, options, sideways, name, value, onChange, defaultValue }: PickerProps) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === (value ?? selection)) ?? options[0];

  function choose(next: number) {
    if (onChange) onChange(next);
    else setSelection(next);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="turn-picker">
    <span id={`${id}-label`}>{label}</span>
    <select className="turn-picker-native" aria-labelledby={`${id}-label`} name={name} required={Boolean(name)}
      value={selected?.value ?? ""} onChange={(event) => choose(Number(event.target.value))}>
      {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
    {sideways && <div className="turn-picker-inline" onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    }}>
      <button ref={trigger} id={`${id}-selection`} type="button" className="secondary turn-picker-trigger"
        aria-labelledby={`${id}-label ${id}-selection`} aria-expanded={open} aria-controls={`${id}-options`}
        disabled={options.length < 2} onClick={() => setOpen(!open)}>
        {selected?.label || "\u00a0"}
      </button>
      <ul id={`${id}-options`} className="turn-picker-options" hidden={!open}>
        {options.map(({ value, label }) => <li key={value}>
          <button type="button" className="secondary" aria-pressed={selected?.value === value}
            onClick={() => { choose(value); close(); }}>{label}</button>
        </li>)}
      </ul>
    </div>}
  </div>;
}
