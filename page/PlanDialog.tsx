/** One plan: what it is for, and its steps from top to bottom. Nothing is kept until Save. */
import { useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@rightplace/ui";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { emptyStep, MAX_AT_ONCE, MAX_STEPS, messageOf, type AgentRow, type Member, type Plan, type Step } from "./agent.js";
import { Face, NoFace } from "./Face.js";
import { ICON_BUTTON, Line, More, PLAIN, useAutoHeight } from "./parts.js";

/** The entry of a list of agents that makes one. */
export const NEW = "+";
const READINGS = ["Each works alone", "Then they read each other once", "Then they read each other twice"];

export function PlanDialog({ ctx, plan, isNew, agents, onNewAgent, onSave, onDelete, onClose }: {
  ctx: AppletCtx; plan: Plan; isNew: boolean; agents: AgentRow[]; onNewAgent: (then: (id: string) => void) => void;
  onSave: (plan: Plan) => Promise<void>; onDelete: () => Promise<void>; onClose: () => void;
}) {
  const [draft, setDraft] = useState(plan);
  const [asking, setAsking] = useState<"delete" | "discard" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { steps } = draft;
  const setSteps = (next: (steps: Step[]) => Step[]) => setDraft((now) => ({ ...now, steps: next(now.steps) }));
  const setStep = (at: number, next: (step: Step) => Partial<Step>) => setSteps((all) => all.map((step, i) => (i === at ? { ...step, ...next(step) } : step)));
  const add = (at: number, agent: string) => setStep(at, (step) => (step.agents.length < MAX_AT_ONCE && !step.agents.some((m) => m.agent === agent) ? { agents: [...step.agents, { agent, part: "" }] } : {}));
  const swap = (a: number, b: number) => setSteps((all) => all.map((step, i) => (i === a ? all[b]! : i === b ? all[a]! : step)));

  const dirty = draft !== plan;
  useEffect(() => (dirty ? ctx.viewActivity?.registerExitGuard(async () => ({ safe: false, reason: "dirty" as const })) : undefined), [ctx, dirty]);
  const close = () => (dirty ? setAsking("discard") : onClose());
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); onClose(); } catch (cause) { setProblem(messageOf(cause)); setBusy(false); }
  };
  const save = () => {
    const name = draft.name.trim();
    if (!name) return setProblem("Give the plan a name.");
    if (!steps.some((step) => step.agents.length)) return setProblem("Add an agent to a step.");
    void run(() => onSave({ ...draft, name, when: draft.when.trim(), steps: steps.filter((step) => step.name.trim() || step.agents.length) }));
  };

  return (
    <>
      <Modal open onClose={close} aria-label={isNew ? "New plan" : "Plan"} maxWidth={620} className="comp-plan-dialog">
        <form className="@container flex flex-col" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="flex flex-col px-[30px] pt-[28px] pb-[12px] @max-[480px]:px-[18px] @max-[480px]:pt-[22px]">
            <div className="comp-plan-dialog__about flex flex-col gap-[2px]">
              <Line label="Plan" className="text-[1.55em] leading-[1.3] font-medium" placeholder="Name this plan" value={draft.name} maxLength={60} onChange={(name) => setDraft((now) => ({ ...now, name }))} />
              <Line label="Use it for" className="text-foreground/70 focus-visible:text-foreground" placeholder="When should the leader use it?" value={draft.when} maxLength={300} onChange={(when) => setDraft((now) => ({ ...now, when }))} />
            </div>

            <ol className="comp-plan-dialog__steps mt-[24px] flex flex-col">
              {steps.map((step, i) => (
                <li key={i} aria-label={`Step ${i + 1}`} className="comp-plan-dialog__step flex gap-[16px]">
                  <Mark>{i + 1}</Mark>
                  <div className="flex min-w-0 flex-1 flex-col gap-[12px] pb-[24px]">
                    <div className="flex items-center gap-[2px]">
                      <div className="min-w-0 flex-1 pr-[10px]"><Line label={`Name of step ${i + 1}`} className="font-medium" placeholder="Name this step" value={step.name} maxLength={60} onChange={(name) => setStep(i, () => ({ name }))} /></div>
                      {step.agents.length > 0 && step.agents.length < MAX_AT_ONCE && <AddAgent step={i + 1} agents={agents} taken={step.agents} onAdd={(id) => add(i, id)} onNewAgent={() => onNewAgent((made) => add(i, made))} small />}
                      <More label={`More for step ${i + 1}`} items={[
                        ...(i > 0 ? [{ label: "Move up", icon: <ArrowUp />, onSelect: () => swap(i, i - 1) }] : []),
                        ...(i < steps.length - 1 ? [{ label: "Move down", icon: <ArrowDown />, onSelect: () => swap(i, i + 1) }] : []),
                        ...(steps.length > 1 ? [{ label: "Remove step", icon: <Trash2 />, onSelect: () => setSteps((all) => all.filter((_, n) => n !== i)) }] : []),
                      ]} />
                    </div>
                    {step.agents.map((m) => (
                      <Part key={m.agent} member={m} step={i + 1} agent={agents.find((a) => a.id === m.agent)} onChange={(part) => setStep(i, (now) => ({ agents: now.agents.map((x) => (x.agent === m.agent ? { ...x, part } : x)) }))}
                        onRemove={() => setStep(i, (now) => ({ agents: now.agents.filter((x) => x.agent !== m.agent) }))} />
                    ))}
                    {!step.agents.length && <AddAgent step={i + 1} agents={agents} taken={step.agents} onAdd={(id) => add(i, id)} onNewAgent={() => onNewAgent((made) => add(i, made))} />}
                    {step.agents.length > 1 && (
                      <Select value={String(step.readings)} onValueChange={(n: string) => setStep(i, () => ({ readings: Number(n) }))}>
                        <SelectTrigger className={`-ml-[9px] h-[26px] w-auto max-w-full gap-[6px] self-start px-[8px] py-0 opacity-70 ${PLAIN}`} aria-label={`How the agents of step ${i + 1} work together`}><SelectValue /></SelectTrigger>
                        <SelectContent>{READINGS.map((label, n) => <SelectItem key={n} value={String(n)}>{label}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                </li>
              ))}
              {steps.length < MAX_STEPS && (
                <li className="flex items-center gap-[16px] pb-[12px]">
                  <span className="flex w-[34px] shrink-0 justify-center" aria-hidden><Plus size={15} /></span>
                  <button type="button" className="cursor-pointer rounded py-1 opacity-70 hover:opacity-100" onClick={() => setSteps((all) => [...all, emptyStep()])}>Add a step</button>
                </li>
              )}
            </ol>
          </div>

          <div className="comp-plan-dialog__foot sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-card px-[22px] py-[14px]">
            {problem && <p className="w-full wrap-anywhere text-destructive" role="alert">{problem}</p>}
            {!isNew && <Button type="button" variant="ghost" size="lg" className="-ml-[8px] font-normal opacity-70 hover:opacity-100" disabled={busy} onClick={() => setAsking("delete")}>Delete plan</Button>}
            <Button type="button" variant="outline" size="lg" className="ml-auto" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="submit" size="lg" disabled={busy}>Save</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={asking === "delete"} kind="agent.delete-plan" variant="danger" title="Delete this plan?" description={`"${plan.name}" is deleted from the team. Its agents stay.`} confirmLabel="Delete"
        onConfirm={() => { setAsking(null); void run(onDelete); }} onCancel={() => setAsking(null)} />
      <ConfirmDialog open={asking === "discard"} kind="agent.discard-plan" variant="warning" title="Discard your changes?" description="This plan has changes that are not saved." confirmLabel="Discard" cancelLabel="Keep editing"
        onConfirm={onClose} onCancel={() => setAsking(null)} />
    </>
  );
}

/** An agent in a list: its picture and its name. */
export function Named({ agent, size = 22 }: { agent: AgentRow; size?: number }) {
  return <span className="flex min-w-0 items-center gap-[9px]"><Face name={agent.name} color={agent.color} portrait={agent.portrait} size={size} /><span className="truncate">{agent.name}</span></span>;
}

/** The number of a step, and the line down to the next. */
function Mark({ children }: { children: number }) {
  return (
    <span className="comp-plan-dialog__mark flex w-[34px] shrink-0 flex-col items-center" aria-hidden>
      <span className="flex h-[28px] shrink-0 items-center justify-center font-medium tabular-nums">{children}</span>
      <span className="w-px flex-1 bg-foreground/35" />
    </span>
  );
}

/** Takes an agent into a step: a plus in the step's line, or the open place of a step without one. */
function AddAgent({ step, agents, taken, onAdd, onNewAgent, small }: { step: number; agents: AgentRow[]; taken: Member[]; onAdd: (id: string) => void; onNewAgent: () => void; small?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {small
          ? <button type="button" className={`comp-plan-dialog__add ${ICON_BUTTON}`} aria-label={`Add an agent to step ${step}`} title="Add an agent"><Plus size={16} /></button>
          : <button type="button" className="comp-plan-dialog__add flex cursor-pointer items-center gap-[12px] self-start rounded-md opacity-70 outline-none hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label={`Add an agent to step ${step}`}><NoFace size={28}><Plus size={14} /></NoFace>Add an agent</button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={small ? "end" : "start"} className="max-h-[320px] min-w-[200px] overflow-y-auto">
        {agents.filter((a) => !taken.some((m) => m.agent === a.id)).map((a) => <DropdownMenuItem key={a.id} aria-label={a.name} onSelect={() => onAdd(a.id)}><Named agent={a} /></DropdownMenuItem>)}
        <DropdownMenuItem onSelect={onNewAgent}><Plus />New agent…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** An agent in a step, and what it does there. */
function Part({ member, step, agent, onChange, onRemove }: { member: Member; step: number; agent?: AgentRow; onChange: (part: string) => void; onRemove: () => void }) {
  const name = agent?.name ?? "No longer here";
  const text = useAutoHeight(member.part);
  return (
    <div className="comp-plan-dialog__part grid grid-cols-[28px_minmax(0,1fr)_28px] items-start gap-[12px]" data-rp-id={member.agent} data-rp-type="agent.member" data-rp-label={name}>
      <Face name={agent?.name ?? "?"} color={agent?.color} portrait={agent?.portrait} size={28} />
      <div className="min-w-0">
        <span className="block truncate">{name}</span>
        <Textarea ref={text} className={`-ml-[9px] block max-h-[190px] w-[calc(100%+18px)] resize-none px-[8px] py-0 text-foreground/70 focus-visible:text-foreground ${PLAIN}`} rows={1} aria-label={`What ${name} does in step ${step}`} placeholder={`What ${agent ? name : "it"} does`} value={member.part} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
      </div>
      <button type="button" className={ICON_BUTTON} aria-label={`Take ${name} out of step ${step}`} title="Take out" onClick={onRemove}><X size={14} /></button>
    </div>
  );
}
