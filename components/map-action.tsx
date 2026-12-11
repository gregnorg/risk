import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { territories } from "@/lib/world";

type MapActionProps = {
  frame: RefObject<HTMLDivElement | null>;
  from: number;
  to: number;
  holdings: { armies: number }[];
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

export function MapAction({ frame, from, to, holdings, label, onClose, children }: MapActionProps) {
  const popup = useRef<HTMLElement>(null);
  const title = useId();

  useLayoutEffect(() => {
    const element = popup.current;
    const viewport = frame.current;
    const map = element?.parentElement;
    if (!element || !viewport || !map) return;
    const destination = territories[to];

    function position() {
      if (!element || !viewport || !map) return;
      const gap = 12;
      const width = viewport.clientWidth;
      element.style.maxWidth = `${width - 2 * gap}px`;
      const x = map.clientWidth * destination.x / 1000;
      const y = map.clientHeight * destination.y / 450;
      const leftEdge = viewport.scrollLeft + gap;
      const rightEdge = viewport.scrollLeft + width - gap;
      const popupWidth = element.offsetWidth;
      const popupHeight = element.offsetHeight;
      const fitsRight = x + gap + popupWidth <= rightEdge;
      const fitsLeft = x - gap - popupWidth >= leftEdge;
      const preferredLeft = fitsRight ? x + gap : fitsLeft ? x - gap - popupWidth : x - popupWidth / 2;
      const preferredTop = fitsRight || fitsLeft ? y - popupHeight / 2
        : y + gap + popupHeight <= map.clientHeight - gap ? y + gap : y - gap - popupHeight;
      const left = Math.max(leftEdge, Math.min(preferredLeft, rightEdge - popupWidth));
      const top = Math.max(gap, Math.min(preferredTop, map.clientHeight - popupHeight - gap));
      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
    }

    position();
    const observer = new ResizeObserver(position);
    observer.observe(viewport);
    observer.observe(map);
    observer.observe(element);
    viewport.addEventListener("scroll", position, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", position);
    };
  }, [frame, to]);

  return <section className="map-action" ref={popup} aria-labelledby={title} onKeyDown={(event) => {
    if (event.key === "Escape") onClose?.();
  }}>
    <div className="map-action-heading">
      <strong id={title}>{label}</strong>
      {onClose && <button type="button" className="secondary" aria-label="Close action menu" onClick={onClose}>×</button>}
    </div>
    <small>{territories[from].name} ({holdings[from].armies}) → {territories[to].name} ({holdings[to].armies})</small>
    {children}
  </section>;
}

export function ArmyStepper({ minimum, maximum, initial, action, onSubmit }: {
  minimum: number;
  maximum: number;
  initial: number;
  action: string;
  onSubmit: (count: number) => void;
}) {
  const [count, setCount] = useState(initial);
  return <>
    <div className="map-action-row" role="group" aria-label="Armies to move">
      <button type="button" className="secondary" aria-label="Fewer armies" disabled={count <= minimum}
        onClick={() => setCount(count - 1)}>−</button>
      <output aria-label="Armies">{count}</output>
      <button type="button" className="secondary" aria-label="More armies" disabled={count >= maximum}
        onClick={() => setCount(count + 1)}>+</button>
      <button type="button" className="secondary" disabled={count >= maximum} onClick={() => setCount(maximum)}>Max</button>
    </div>
    <button type="button" onClick={() => onSubmit(count)}>{action}</button>
  </>;
}
