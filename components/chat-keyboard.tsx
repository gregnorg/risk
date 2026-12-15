import { useState, type RefObject } from "react";

const letters = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const symbols = ["1234567890", "-/:;()$&@", "%+?!'\"#"];

export function ChatKeyboard({ input, disabled, onChange, onDone }: {
  input: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onChange: (text: string) => void;
  onDone: () => void;
}) {
  const [shift, setShift] = useState(false);
  const [numeric, setNumeric] = useState(false);

  function edit(text: string) {
    const field = input.current;
    if (!field || disabled) return;
    let start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    if (!text && start === end && start > 0) {
      // A draft entered with the system keyboard may contain multi-part emoji.
      const segments = new Intl.Segmenter().segment(field.value);
      start = segments.containing(start - 1)?.index ?? start - 1;
    }
    if (field.value.length - (end - start) + text.length > field.maxLength) return;
    field.setRangeText(text, start, end, "end");
    onChange(field.value);
    if (text) setShift(false);
  }

  return <fieldset className="chat-keyboard" aria-label="Landscape keyboard" disabled={disabled}
    onMouseDown={event => event.preventDefault()}>
    {(numeric ? symbols : letters).map((row, index) => (
      <div key={index}>
        {index === 2 && <button type="button" className="modifier" aria-pressed={numeric ? undefined : shift}
          onClick={() => numeric ? edit("_") : setShift(!shift)}>{numeric ? "_" : "Shift"}</button>}
        {Array.from(shift ? row.toUpperCase() : row, key =>
          <button key={key} type="button" onClick={() => edit(key)}>{key}</button>)}
        {index === 2 && <button type="button" className="modifier" aria-label="Backspace" onClick={() => edit("")}>⌫</button>}
      </div>
    ))}
    <div>
      <button type="button" className="modifier" onClick={() => { setNumeric(!numeric); setShift(false); }}>
        {numeric ? "ABC" : "123"}
      </button>
      <button type="button" onClick={() => edit(",")}>,</button>
      <button type="button" className="space" onClick={() => edit(" ")}>Space</button>
      <button type="button" onClick={() => edit(".")}>.</button>
      <button type="button" className="modifier" onClick={onDone}>Done</button>
    </div>
  </fieldset>;
}
