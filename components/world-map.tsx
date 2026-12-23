import { useId, type ReactNode } from "react";
import { regions, territories, waterCrossings } from "@/lib/world";

export const playerColors = ["#f2b45d", "#54cfcc", "#eb827a", "#b7a1ff", "#a9d37d", "#f19bca"];

const neutralArmyColor = "#bdbdbd";

const labelsAboveMarkers = new Set([
  "Northwest Territory", "Iceland", "Scandinavia", "Ukraine", "Yakutsk", "Afghanistan",
]);
const sideLabels = new Map<string, { x: number; textAnchor: "start" | "end" }>([
  ["Alberta", { x: -15, textAnchor: "end" }],
  ["Central America", { x: -15, textAnchor: "end" }],
  ["Great Britain", { x: -15, textAnchor: "end" }],
  ["Northern Europe", { x: 15, textAnchor: "start" }],
  ["Madagascar", { x: 15, textAnchor: "start" }],
  ["Japan", { x: 15, textAnchor: "start" }],
]);
const shortLabels = new Map([
  ["Western United States", "Western U.S."],
  ["Eastern United States", "Eastern U.S."],
]);

const edges = new Map<string, number>();
for (const { shape } of territories) {
  const vertices = shape.split(" ");
  for (const [index, from] of vertices.entries()) {
    const to = vertices[(index + 1) % vertices.length];
    const edge = [from, to].sort().join(" ");
    edges.set(edge, (edges.get(edge) ?? 0) + 1);
  }
}

const coastline = [...edges].filter(([, count]) => count === 1)
  .map(([edge]) => `M${edge}`).join(" ");

type MapProps = {
  holdings?: { owner: number | null; armies: number }[];
  source?: number;
  target?: number;
  children?: ReactNode;
  route?: number[];
  destinations?: number[];
  highlights?: number[];
  onSelect?: (id: number) => void;
};

export function WorldMap({ holdings, source, target, onSelect, children, destinations, route, highlights }: MapProps) {
  const clip = useId();
  return <div className="world-map">
    <svg viewBox="0 0 1000 450" role={onSelect ? undefined : "img"} aria-label="World conquest map">
      <defs>
        <pattern id={`${clip}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 H 0 V 40" fill="none" stroke="#f2e4ca" strokeOpacity=".09" />
        </pattern>
      </defs>
      <rect width="1000" height="450" fill={`url(#${clip}-grid)`} />
      {territories.map((territory) => {
        return <polygon key={territory.id} points={territory.shape}
          fill={regions[territory.region].color} fillOpacity={destinations?.includes(territory.id) ? ".88" : ".54"}
          stroke={destinations?.includes(territory.id) ? "#fff3d8" : "#142a32"} strokeWidth="1.5"
          className={onSelect ? "map-cell" : undefined} onClick={onSelect ? () => onSelect(territory.id) : undefined} />;
      })}
      <g pointerEvents="none">
        {waterCrossings.map(([a, b, ...legs]) => {
          const linked = source === a || source === b;
          return <path key={`${a}-${b}`} d={legs.map((leg) => `M${leg}`).join(" ")}
            fill="none" stroke={linked ? "#fff3d8" : "#dfdfc6"} strokeOpacity={linked ? ".9" : ".65"}
            strokeWidth={linked ? 2 : 1.25} strokeDasharray="3 3" />;
        })}
        {highlights?.map(id => <polygon key={id} points={territories[id].shape}
          fill="#ffce6b" fillOpacity=".36" stroke="#fff3b0" strokeWidth="4" strokeLinejoin="round" />)}
        {route?.slice(1).map((to, index) => {
          const from = route[index];
          const crossing = waterCrossings.find(([a, b]) => (a === from && b === to) || (a === to && b === from));
          const start = territories[from];
          const end = territories[to];
          const path = crossing ? crossing.slice(2).map((leg) => `M${leg}`).join(" ")
            : `M${start.x},${start.y} L${end.x},${end.y}`;
          return <path key={to} d={path} fill="none" stroke="#fff3d8" strokeWidth="3" strokeDasharray="5 3" />;
        })}
        <path d={coastline} fill="none" stroke="#92a6a8" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
      </g>
      {territories.map(({ id, x, y, name, region }) => {
        const holding = holdings?.[id];
        const color = !holding ? regions[region].color
          : holding.owner === null ? neutralArmyColor : playerColors[holding.owner];
        const label = holding
          ? `${name}, ${holding.armies} ${holding.owner === null ? "neutral " : ""}${holding.armies === 1 ? "army" : "armies"}`
          : name;
        return <g key={id} className={onSelect ? "map-marker" : undefined}
          role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined}
          aria-label={label}
          aria-pressed={onSelect ? source === id || target === id : undefined}
          onClick={onSelect ? () => onSelect(id) : undefined}
          onKeyDown={onSelect ? (event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(id); }
          } : undefined}>
          <title>{label}</title>
          <circle cx={x} cy={y} r={holding ? 10 : 4} fill={color} stroke={source === id || target === id ? "#fff" : "#182b32"}
            strokeWidth={source === id || target === id ? 3 : 1.5} />
        </g>;
      })}
    </svg>
    <div className="map-labels" aria-hidden="true">
      {territories.map(({ id, x, y, name }) => {
        const holding = holdings?.[id];
        const label = shortLabels.get(name) ?? name;
        const labelLines = label.length > 13 ? label.replace(" ", "\n").split("\n") : [label];
        const sideLabel = sideLabels.get(name);
        const labelX = sideLabel?.x ?? 0;
        const labelY = sideLabel ? 4 : labelsAboveMarkers.has(name) ? -15 - 11 * (labelLines.length - 1) : 20;
        return <div key={id} className="map-label" style={{ left: `${x / 10}%`, top: `${y / 4.5}%` }}>
          {holding && <span className="map-army-count">{holding.armies}</span>}
          {labelLines.map((line, index) => (
            <span key={line} className="map-territory-name" style={{
              left: `${labelX / 10}cqw`,
              top: `${(labelY + index * 11 - 3) / 10}cqw`,
              translate: `${sideLabel?.textAnchor === "start" ? 0 : sideLabel?.textAnchor === "end" ? -100 : -50}% -50%`,
            }}>{line}</span>
          ))}
        </div>;
      })}
    </div>
    {children}
  </div>;
}
