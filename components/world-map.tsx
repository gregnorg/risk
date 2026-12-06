import { useId } from "react";
import { connections, continentBorders, landmasses, regions, territories } from "@/lib/world";

export const playerColors = ["#f2b45d", "#54cfcc", "#eb827a", "#b7a1ff", "#a9d37d", "#f19bca"];
type Point = [number, number];

const labelsAboveMarkers = new Set(["Northwest Territory", "Iceland", "Scandinavia", "Madagascar", "Afghanistan"]);
const sideLabels = new Map<string, { x: number; textAnchor: "start" | "end" }>([
  ["Great Britain", { x: -16, textAnchor: "end" }],
  ["Northern Europe", { x: 16, textAnchor: "start" }],
]);

// Routes whose territory polygons do not share a border on this drawing.
const dashedRoutes = new Set([
  "1-2", "2-5", "3-5", "4-5", "5-13", "10-19",
  "13-15", "13-17", "14-17", "14-19", "15-17", "16-17", "18-19", "18-20",
  "19-23", "20-30", "21-23", "21-24", "23-30", "29-31", "30-31",
  "26-33", "26-34", "28-32", "28-35", "25-33", "34-35", "37-38",
]);

const cells = territories.map((site) => {
  if (site.island) return site.island;
  let shape: Point[] = [[0, 0], [1000, 0], [1000, 450], [0, 450]];
  for (const neighbor of territories) {
    if (neighbor.id === site.id || neighbor.region !== site.region || neighbor.island) continue;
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
    {territories.map((territory) => {
      return <polygon key={territory.id} points={cells[territory.id]}
        clipPath={territory.island ? undefined : `url(#${clip}-${territory.region})`}
        fill={regions[territory.region].color} fillOpacity=".54" stroke="#142a32" strokeWidth="1.5"
        className={onSelect ? "map-cell" : undefined} onClick={onSelect ? () => onSelect(territory.id) : undefined} />;
    })}
    <g pointerEvents="none">
      {landmasses.map((shape) => <polygon key={shape} points={shape} fill="none" stroke="#92a6a8" strokeOpacity=".7" strokeWidth="2" />)}
      {territories.filter((territory) => territory.island).map(({ id, island }) =>
        <polygon key={id} points={island} fill="none" stroke="#92a6a8" strokeOpacity=".7" strokeWidth="2" />)}
      {continentBorders.map((border) => <polyline key={border} points={border} fill="none" stroke="#142a32" strokeWidth="1.5" />)}
      {connections.filter(([a, b]) => dashedRoutes.has(`${a}-${b}`)).map(([a, b]) => {
        const first = territories[a];
        const second = territories[b];
        const linked = source === a || source === b;
        return <line key={`${a}-${b}`} x1={first.x} y1={first.y} x2={second.x} y2={second.y}
          stroke={linked ? "#fff3d8" : "#dfdfc6"} strokeOpacity={linked ? ".9" : ".45"} strokeWidth={linked ? 2 : 1}
          strokeDasharray="4 4" />;
      })}
      <path d="M101 85 L3 85 M997 78 L888 78" stroke="#dfdfc6" strokeOpacity=".68" strokeDasharray="4 4" />
    </g>
    {territories.map(({ id, x, y, name, region }) => {
      const holding = holdings?.[id];
      const color = holding?.owner == null ? regions[region].color : playerColors[holding.owner];
      const labelLines = name.length > 13 ? name.replace(" ", "\n").split("\n") : [name];
      const sideLabel = sideLabels.get(name);
      const labelX = sideLabel?.x ?? 0;
      const labelY = sideLabel ? 4 : labelsAboveMarkers.has(name) ? -17 - 11 * (labelLines.length - 1) : 23;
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
        <text className="map-territory-name" aria-hidden="true" textAnchor={sideLabel?.textAnchor ?? "middle"} y={labelY}>
          {labelLines.map((line, index) => <tspan key={line} x={labelX} dy={index === 0 ? 0 : 11}>{line}</tspan>)}
        </text>
      </g>;
    })}
  </svg>;
}
