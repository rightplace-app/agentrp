/** The first screen while there is neither an agent nor a team: two large buttons, and below them the way to have it done. */
import { Button } from "@rightplace/ui";
import { Bot, Users } from "lucide-react";

import { CopyContextIcon } from "./CopyContextIcon.js";

const KINDS = [
  { kind: "agent", icon: Bot, label: "New agent", text: "Does one job for you", look: "border-transparent bg-primary text-primary-foreground hover:bg-primary/90" },
  { kind: "team", icon: Users, label: "New team", text: "Agents that follow a plan", look: "border-foreground/25 bg-foreground/[0.06] hover:bg-foreground/10" },
] as const;

export function Onboarding({ onNew, onCopy }: { onNew: (kind: "agent" | "team") => void; onCopy: () => void }) {
  return (
    <div className="comp-agents-onboarding @container h-full overflow-x-hidden overflow-y-auto">
      <div className="comp-agents-onboarding__column flex min-h-full flex-col items-center justify-center gap-7 px-5 py-8">
        <h1 className="comp-agents-onboarding__title text-center text-2xl font-semibold tracking-tight text-balance">What do you want to make?</h1>
        <div className="comp-agents-onboarding__kinds flex w-full max-w-xl flex-col gap-3 @lg:flex-row">
          {KINDS.map(({ kind, icon: Icon, label, text, look }) => (
            <button key={kind} type="button" aria-label={label} onClick={() => onNew(kind)}
              className={`comp-agents-onboarding__kind comp-agents-onboarding__kind--${kind} flex min-w-0 flex-1 cursor-pointer flex-col items-center rounded-xl border px-5 py-7 text-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${look}`}>
              <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
              <span className="mt-3 text-lg leading-snug font-semibold">{label}</span>
              <span className="mt-1 text-pretty opacity-80">{text}</span>
            </button>
          ))}
        </div>
        <div className="comp-agents-onboarding__hand-over flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-center">
          <span className="opacity-80">Or have your coding agent make them.</span>
          <Button variant="outline" size="lg" title="Copy it, and paste it to your coding agent" onClick={onCopy}><CopyContextIcon />Copy context</Button>
        </div>
      </div>
    </div>
  );
}
