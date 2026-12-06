import { useId } from "react";
import { connections, regions, territories } from "@/lib/world";

export const playerColors = ["#f2b45d", "#54cfcc", "#eb827a", "#b7a1ff", "#a9d37d", "#f19bca"];

const labelsAboveMarkers = new Set(["Northwest Territory", "Iceland", "Scandinavia", "Madagascar", "Afghanistan"]);
const sideLabels = new Map<string, { x: number; textAnchor: "start" | "end" }>([
  ["Great Britain", { x: -16, textAnchor: "end" }],
  ["Northern Europe", { x: 16, textAnchor: "start" }],
]);

const edges = new Map<string, number[]>();
for (const { id, shape } of territories) {
  const vertices = shape.split(" ");
  for (const [index, from] of vertices.entries()) {
    const to = vertices[(index + 1) % vertices.length];
    const edge = [from, to].sort().join(" ");
    const owners = edges.get(edge) ?? [];
    owners.push(id);
    edges.set(edge, owners);
  }
}

const borderRoutes = new Set<string>();
const coastline: string[] = [];
for (const [edge, owners] of edges) {
  if (owners.length === 2) {
    borderRoutes.add(owners.join("-"));
  } else {
    coastline.push(`M${edge}`);
  }
}

const waterRoutes = connections.filter(([a, b]) =>
  !borderRoutes.has(`${a}-${b}`) && (a !== 0 || b !== 28));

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
      <pattern id={`${clip}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 H 0 V 40" fill="none" stroke="#f2e4ca" strokeOpacity=".09" />
      </pattern>
    </defs>
    <rect width="1000" height="450" fill={`url(#${clip}-grid)`} />
    {territories.map((territory) => {
      return <polygon key={territory.id} points={territory.shape}
        fill={regions[territory.region].color} fillOpacity=".54" stroke="#142a32" strokeWidth="1.5"
        className={onSelect ? "map-cell" : undefined} onClick={onSelect ? () => onSelect(territory.id) : undefined} />;
    })}
    <g pointerEvents="none">
      <path d={coastline.join(" ")} fill="none" stroke="#92a6a8" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
      {waterRoutes.map(([a, b]) => {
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
