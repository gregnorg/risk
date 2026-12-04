import { useId } from "react";
import { connections, regions, territories } from "@/lib/world";

export const playerColors = ["#f2b45d", "#54cfcc", "#eb827a", "#b7a1ff", "#a9d37d", "#f19bca"];
type Point = [number, number];

const cells = territories.map((site) => {
  let shape: Point[] = [[0, 0], [1000, 0], [1000, 450], [0, 450]];
  for (const neighbor of territories) {
    if (neighbor.id === site.id || neighbor.region !== site.region) continue;
    const distance = ([x, y]: Point) =>
      (x - site.x) ** 2 + (y - site.y) ** 2 - (x - neighbor.x) ** 2 - (y - neighbor.y) ** 2;
    const clipped: Point[] = [];
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i];
      const b = shape[(i + 1) % shape.length];
      const da = distance(a);
      const db = distance(b);
      if (da <= 0) clipped.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const ratio = da / (da - db);
        clipped.push([a[0] + ratio * (b[0] - a[0]), a[1] + ratio * (b[1] - a[1])]);
      }
    }
    shape = clipped;
  }
  return shape.map((point) => point.map((value) => value.toFixed(2)).join(",")).join(" ");
});

type MapProps = {
  holdings?: { owner: number | null; armies: number }[];
  source?: number;
  target?: number;
  onSelect?: (id: number) => void;
};

export function WorldMap({ holdings, source, target, onSelect }: MapProps) {
  const clip = useId();
  return <svg className="world-map" viewBox="0 0 1000 450" role={onSelect ? undefined : "img"} aria-label="World conquest map">
    <defs>
      {regions.map((region, id) => <clipPath key={region.name} id={`${clip}-${id}`}><polygon points={region.shape} /></clipPath>)}
      <pattern id={`${clip}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 H 0 V 40" fill="none" stroke="#f2e4ca" strokeOpacity=".09" />
      </pattern>
    </defs>
    <rect width="1000" height="450" fill={`url(#${clip}-grid)`} />
    {regions.map((region, id) => <polygon key={region.name} points={region.shape} fill={region.color} fillOpacity=".24"
      stroke={region.color} strokeOpacity=".65" strokeWidth="2" data-region={id} />)}
    {territories.map((territory) => {
      const holding = holdings?.[territory.id];
      const color = holding?.owner == null ? regions[territory.region].color : playerColors[holding.owner];
      return <polygon key={territory.id} points={cells[territory.id]} clipPath={`url(#${clip}-${territory.region})`}
        fill={color} fillOpacity={holding ? ".27" : ".40"} stroke="#142a32" strokeWidth="1.5"
        className={onSelect ? "map-cell" : undefined} onClick={onSelect ? () => onSelect(territory.id) : undefined} />;
    })}
    <g pointerEvents="none">
      {connections.filter(([a, b]) => a !== 0 || territories[b].name !== "Chukotka").map(([a, b]) => {
        const first = territories[a];
        const second = territories[b];
        const linked = (source === a || source === b);
        return <line key={`${a}-${b}`} x1={first.x} y1={first.y} x2={second.x} y2={second.y}
          stroke={linked ? "#fff3d8" : "#dfdfc6"} strokeOpacity={linked ? ".9" : ".45"} strokeWidth={linked ? 2 : 1}
          strokeDasharray={first.region === second.region ? undefined : "4 4"} />;
      })}
      <path d="M101 85 L3 85 M997 78 L888 78" stroke="#dfdfc6" strokeOpacity=".68" strokeDasharray="4 4" />
    </g>
    {territories.map(({ id, x, y, name, region }) => {
      const holding = holdings?.[id];
      const color = holding?.owner == null ? regions[region].color : playerColors[holding.owner];
      return <g key={id} className={onSelect ? "map-marker" : undefined} transform={`translate(${x} ${y})`}
        role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined}
        aria-label={`${name}${holding ? `, ${holding.armies} armies` : ""}`}
        aria-pressed={onSelect ? source === id || target === id : undefined}
        onClick={onSelect ? () => onSelect(id) : undefined}
        onKeyDown={onSelect ? (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(id); }
        } : undefined}>
        <title>{holding ? `${name} · ${holding.armies} armies` : name}</title>
        <circle r={holding ? 12 : 4} fill={color} stroke={source === id || target === id ? "#fff" : "#182b32"}
          strokeWidth={source === id || target === id ? 3 : 1.5} />
        {holding && <text textAnchor="middle" dominantBaseline="central">{holding.armies}</text>}
      </g>;
    })}
  </svg>;
}
