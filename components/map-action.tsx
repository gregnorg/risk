import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { territories } from "@/lib/world";

type MapActionProps = {
  from?: number;
  to?: number;
  holdings: { armies: number }[];
  label: string;
  onClose?: () => void;
  children: ReactNode;
};

type Bounds = { left: number; top: number; right: number; bottom: number };

function overlap(a: Bounds, b: Bounds) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

export function MapAction({ from, to, holdings, label, onClose, children }: MapActionProps) {
  const popup = useRef<HTMLElement>(null);
  const title = useId();

  useLayoutEffect(() => {
    const element = popup.current;
    const map = element?.parentElement;
    if (!element || !map) return;
    const phaseControls = map.querySelector<HTMLElement>(".map-phase-controls");

    function position() {
      if (!element || !map) return;
      const gap = 8;
      const width = map.clientWidth;
      const height = map.clientHeight;
      const popupWidth = element.offsetWidth;
      const popupHeight = element.offsetHeight;
      const protectedAreas = [from, to].flatMap((id) => {
        if (id === undefined) return [];
        const points = territories[id].shape.split(" ").map((point) => point.split(",").map(Number));
        const xs = points.map(([x]) => x * width / 1000);
        const ys = points.map(([, y]) => y * height / 450);
        return [{
          left: Math.min(...xs) - gap, right: Math.max(...xs) + gap,
          top: Math.min(...ys) - gap, bottom: Math.max(...ys) + gap,
        }];
      });
      if (phaseControls) protectedAreas.push({
        left: phaseControls.offsetLeft - gap, right: phaseControls.offsetLeft + phaseControls.offsetWidth + gap,
        top: phaseControls.offsetTop - gap, bottom: phaseControls.offsetTop + phaseControls.offsetHeight + gap,
      });

      const destination = to === undefined ? undefined : territories[to];
      const x = destination ? destination.x * width / 1000 : width / 2;
      const y = destination ? destination.y * height / 450 : height / 2;
      const rightLimit = width - popupWidth - gap;
      const bottomLimit = height - popupHeight - gap;
      const lefts = [gap, rightLimit, x - popupWidth / 2,
        ...protectedAreas.flatMap(({ left, right }) => [left - popupWidth, right])];
      const tops = [gap, bottomLimit, y - popupHeight / 2,
        ...protectedAreas.flatMap(({ top, bottom }) => [top - popupHeight, bottom])];
      let best = { left: gap, top: gap, area: Infinity, distance: Infinity };
      for (const candidateLeft of lefts) {
        for (const candidateTop of tops) {
          const left = Math.max(gap, Math.min(candidateLeft, rightLimit));
          const top = Math.max(gap, Math.min(candidateTop, bottomLimit));
          const bounds = { left, top, right: left + popupWidth, bottom: top + popupHeight };
          const area = protectedAreas.reduce((total, protectedArea) => total + overlap(bounds, protectedArea), 0);
          const distance = Math.hypot(left + popupWidth / 2 - x, top + popupHeight / 2 - y);
          if (area < best.area || (area === best.area && distance < best.distance)) {
            best = { left, top, area, distance };
          }
        }
      }
      element.style.left = `${best.left}px`;
      element.style.top = `${best.top}px`;
    }

    position();
    const observer = new ResizeObserver(position);
    observer.observe(map);
    observer.observe(element);
    if (phaseControls) observer.observe(phaseControls);
    return () => observer.disconnect();
  }, [from, to]);

  return <section className="map-action" ref={popup} aria-labelledby={title} onKeyDown={(event) => {
    if (event.key === "Escape") onClose?.();
  }}>
    <div className="map-action-heading">
      <strong id={title}>{label}</strong>
      {onClose && <button type="button" className="secondary" aria-label="Close action menu" onClick={onClose}>×</button>}
    </div>
    {to !== undefined && <small>
      {from !== undefined && `${territories[from].name} (${holdings[from].armies}) → `}
      {territories[to].name} ({holdings[to].armies})
    </small>}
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
    <div className="map-action-row" role="group" aria-label="Army count">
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
