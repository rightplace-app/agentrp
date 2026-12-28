/** An agent's face: round and ringed, as agents are everywhere in RightPlace. */
import { ProviderMark } from "./providerMarks.js";

const NEUTRAL = "#64748b";
const mix = (color: string, share: number, other: string) => `color-mix(in oklab, ${color} ${share}%, var(--${other}))`;

export function Face({ name, color = NEUTRAL, portrait = null, size = 64, mark }: { name: string; color?: string; portrait?: string | null; size?: number; mark?: string | null }) {
  const box = { width: size, height: size };
  const ring = `inset 0 0 0 ${Math.max(1.25, size * 0.028)}px ${mix(color, 82, "foreground")}`;
  const face = portrait
    ? <img className="comp-agent-face comp-agent-face--portrait shrink-0 rounded-full object-cover" src={portrait} alt="" draggable={false} style={box} />
    : <span className="comp-agent-face flex shrink-0 items-center justify-center rounded-full font-semibold" aria-hidden
        style={{ ...box, color: mix(color, 38, "foreground"), background: mix(color, 38, "background"), boxShadow: ring, fontSize: Math.round(size * 0.42), lineHeight: 1 }}>
        {[...name.trim()][0]?.toUpperCase() ?? "?"}
      </span>;
  if (!mark) return face;
  return (
    <span className="comp-agent-face-marked relative flex shrink-0" style={box}>
      {face}
      <span className="comp-agent-face__mark absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full bg-background" style={{ width: size * 0.4, height: size * 0.4 }}>
        <ProviderMark icon={mark} size={Math.round(size * 0.26)} />
      </span>
    </span>
  );
}

/** The place of an agent nobody chose yet. */
export function NoFace({ size, children = "?" }: { size: number; children?: React.ReactNode }) {
  return <span className="comp-agent-face comp-agent-face--none flex shrink-0 items-center justify-center rounded-full border border-dashed border-foreground/35 opacity-80" style={{ width: size, height: size }} aria-hidden>{children}</span>;
}

/** Several faces, each over the one before it. */
export function Faces({ agents, size }: { agents: ({ id: string; name?: string; color?: string; portrait?: string | null } | undefined)[]; size: number }) {
  return (
    <span className="comp-agent-faces flex shrink-0">
      {agents.map((a, i) => (
        <span key={a?.id ?? i} className="flex rounded-full ring-2 ring-background" style={i ? { marginLeft: -size * 0.24 } : undefined}>
          <Face name={a?.name ?? "?"} color={a?.color} portrait={a?.portrait} size={size} />
        </span>
      ))}
    </span>
  );
}
