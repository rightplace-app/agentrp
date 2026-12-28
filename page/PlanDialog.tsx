/** One plan: what it is for, and its steps from top to bottom. Nothing is kept until Save. */
import { useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, Input, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@rightplace/ui";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { emptyStep, MAX_AT_ONCE, MAX_STEPS, messageOf, type AgentRow, type Member, type Plan, type Step } from "./agent.js";
import { Face, NoFace } from "./Face.js";
import { ICON_BUTTON, More, PLAIN, useAutoHeight } from "./parts.js";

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
      <Modal open onClose={close} aria-label={isNew ? "New plan" : "Plan"} maxWidth={680} className="comp-plan-dialog">
        <form className="flex flex-col" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="flex flex-col px-6 pt-6 pb-3 sm:px-8 sm:pt-7">
            <div className="comp-plan-dialog__about flex flex-col gap-1">
              <Input className={`-ml-2 h-9 px-2 text-xl font-medium ${PLAIN}`} aria-label="Plan" placeholder="Name this plan" value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <Input className={`-ml-2 h-7 px-2 opacity-70 ${PLAIN}`} aria-label="Use it for" placeholder="When should the leader use it?" value={draft.when} maxLength={300} onChange={(e) => setDraft({ ...draft, when: e.target.value })} />
            </div>

            <ol className="comp-plan-dialog__steps mt-7 flex flex-col">
              {steps.map((step, i) => (
                <li key={i} aria-label={`Step ${i + 1}`} className="comp-plan-dialog__step flex gap-4">
                  <Mark>{i + 1}</Mark>
                  <div className="flex min-w-0 flex-1 flex-col gap-3 pb-7">
                    <div className="flex items-center gap-1">
                      <Input className={`-ml-2 h-7 min-w-0 flex-1 px-2 font-medium ${PLAIN}`} aria-label={`Name of step ${i + 1}`} placeholder="Name this step" value={step.name} maxLength={60} onChange={(e) => setStep(i, () => ({ name: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                      {step.agents.length > 0 && step.agents.length < MAX_AT_ONCE && <AddAgent step={i + 1} agents={agents} taken={step.agents} onAdd={(id) => add(i, id)} onNewAgent={() => onNewAgent((made) => add(i, made))} icon />}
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
                        <SelectTrigger className={`-ml-2 h-7 w-auto self-start gap-2 px-2 opacity-70 ${PLAIN}`} aria-label={`How the agents of step ${i + 1} work together`}><SelectValue /></SelectTrigger>
                        <SelectContent>{READINGS.map((label, n) => <SelectItem key={n} value={String(n)}>{label}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                </li>
              ))}
              {steps.length < MAX_STEPS && (
                <li className="flex items-center gap-4">
                  <span className="flex w-8 shrink-0 justify-center" aria-hidden><Plus size={15} /></span>
                  <button type="button" className="cursor-pointer rounded py-1 opacity-70 hover:opacity-100" onClick={() => setSteps((all) => [...all, emptyStep()])}>Add step</button>
                </li>
              )}
            </ol>
          </div>

          <div className="comp-plan-dialog__foot sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-card px-6 py-4">
            {problem && <p className="w-full wrap-anywhere text-destructive" role="alert">{problem}</p>}
            {!isNew && <Button type="button" variant="ghost" size="lg" className="-ml-3 text-destructive hover:text-destructive" disabled={busy} onClick={() => setAsking("delete")}>Delete plan</Button>}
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
export function Named({ agent }: { agent: AgentRow }) {
  return <span className="flex min-w-0 items-center gap-2"><Face name={agent.name} color={agent.color} portrait={agent.portrait} size={20} /><span className="truncate">{agent.name}</span></span>;
}

/** The number of a step, and the line down to the next. */
function Mark({ children }: { children: number }) {
  return (
    <span className="comp-plan-dialog__mark flex w-8 shrink-0 flex-col items-center" aria-hidden>
      <span className="flex h-7 shrink-0 items-center justify-center font-medium tabular-nums">{children}</span>
      <span className="w-px flex-1 bg-foreground/35" />
    </span>
  );
}

/** Takes an agent into a step. */
function AddAgent({ step, agents, taken, onAdd, onNewAgent, icon }: { step: number; agents: AgentRow[]; taken: Member[]; onAdd: (id: string) => void; onNewAgent: () => void; icon?: boolean }) {
  return (
    <Select value="" onValueChange={(id: string) => (id === NEW ? onNewAgent() : onAdd(id))}>
      {icon
        ? <SelectTrigger className={`comp-plan-dialog__add h-7 w-auto shrink-0 gap-1 px-2 opacity-70 ${PLAIN}`} aria-label={`Add an agent to step ${step}`} title="Add an agent"><Plus size={14} /></SelectTrigger>
        : <SelectTrigger className={`comp-plan-dialog__add -ml-1 h-9 w-auto gap-2 self-start px-1 opacity-80 ${PLAIN}`} aria-label={`Add an agent to step ${step}`}><NoFace size={28}><Plus size={14} /></NoFace><SelectValue placeholder="Add an agent" /></SelectTrigger>}
      <SelectContent>{agents.filter((a) => !taken.some((m) => m.agent === a.id)).map((a) => <SelectItem key={a.id} value={a.id} textValue={a.name}><Named agent={a} /></SelectItem>)}<SelectItem value={NEW}>New agent…</SelectItem></SelectContent>
    </Select>
  );
}

/** An agent in a step, and what it does there. */
function Part({ member, step, agent, onChange, onRemove }: { member: Member; step: number; agent?: AgentRow; onChange: (part: string) => void; onRemove: () => void }) {
  const name = agent?.name ?? "No longer here";
  const text = useAutoHeight(member.part);
  return (
    <div className="comp-plan-dialog__part grid grid-cols-[1.75rem_minmax(0,1fr)_1.75rem] items-start gap-3" data-rp-id={member.agent} data-rp-type="agent.member" data-rp-label={name}>
      <Face name={agent?.name ?? "?"} color={agent?.color} portrait={agent?.portrait} size={28} />
      <div className="min-w-0">
        <span className="block truncate">{name}</span>
        <Textarea ref={text} className={`-ml-2 max-h-48 min-h-7 w-full resize-none px-2 py-0.5 opacity-80 ${PLAIN}`} rows={1} aria-label={`What ${name} does in step ${step}`} placeholder={`What ${agent ? name : "it"} does`} value={member.part} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
      </div>
      <button type="button" className={ICON_BUTTON} aria-label={`Take ${name} out of step ${step}`} title="Take out" onClick={onRemove}><X size={14} /></button>
    </div>
  );
}
