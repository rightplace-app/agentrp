/** One plan: what it is for, and its steps from top to bottom. Nothing is kept until Save. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, Input, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@rightplace/ui";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { emptyStep, MAX_AT_ONCE, MAX_STEPS, messageOf, type AgentRow, type Member, type Plan, type PlanRun, type Step } from "./agent.js";
import { Face } from "./AgentPage.js";

/** The entry of a list of agents that makes one. */
export const NEW = "+";
const READINGS = ["Each works alone", "Then they read each other once", "Then they read each other twice"];

export function PlanDialog({ ctx, plan, isNew, agents, onNewAgent, onSave, onDelete, onClose }: {
  ctx: AppletCtx; plan: Plan; isNew: boolean; agents: AgentRow[]; onNewAgent: (then: (id: string) => void) => void;
  onSave: (plan: Plan) => Promise<void>; onDelete: () => Promise<void>; onClose: () => void;
}) {
  const id = useId();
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
          <div className="flex flex-col gap-6 px-6 pt-6 pb-5">
            <div className="comp-plan-dialog__about grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2">
              <label htmlFor={`${id}-name`} className="font-semibold">Plan</label>
              <Input id={`${id}-name`} placeholder="For example: New feature" value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <label htmlFor={`${id}-when`} className="font-semibold">Use it for</label>
              <Input id={`${id}-when`} placeholder="The leader reads this to pick a plan" value={draft.when} maxLength={300} onChange={(e) => setDraft({ ...draft, when: e.target.value })} />
            </div>

            <p className="-mb-2 opacity-80">Steps run in this order. Each one gets the results of the one before.</p>
            <ol className="comp-plan-dialog__steps @container flex flex-col">
              {steps.map((step, i) => (
                <li key={i} aria-label={`Step ${i + 1}`} className="comp-plan-dialog__step flex gap-3">
                  <Mark>{i + 1}</Mark>
                  <div className="flex min-w-0 flex-1 flex-col gap-2 pb-6">
                    <div className="flex items-center gap-1">
                      <Input className="-ml-2 h-7 min-w-0 flex-1 border-transparent bg-transparent px-2 font-semibold shadow-none hover:border-border" aria-label={`Name of step ${i + 1}`} placeholder="Name this step" value={step.name} maxLength={60} onChange={(e) => setStep(i, () => ({ name: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                      {i > 0 && <Act label={`Move step ${i + 1} up`} icon={ArrowUp} onClick={() => swap(i, i - 1)} />}
                      {i < steps.length - 1 && <Act label={`Move step ${i + 1} down`} icon={ArrowDown} onClick={() => swap(i, i + 1)} />}
                      {steps.length > 1 && <Act label={`Remove step ${i + 1}`} icon={X} onClick={() => setSteps((all) => all.filter((_, n) => n !== i))} />}
                    </div>
                    {step.agents.map((m) => (
                      <Part key={m.agent} member={m} step={i + 1} agent={agents.find((a) => a.id === m.agent)} onChange={(part) => setStep(i, (now) => ({ agents: now.agents.map((x) => (x.agent === m.agent ? { ...x, part } : x)) }))}
                        onRemove={() => setStep(i, (now) => ({ agents: now.agents.filter((x) => x.agent !== m.agent) }))} />
                    ))}
                    <div className="flex flex-wrap items-center gap-2">
                      {step.agents.length < MAX_AT_ONCE && (
                        <Select value="" onValueChange={(id: string) => (id === NEW ? onNewAgent((made) => add(i, made)) : add(i, id))}>
                          <SelectTrigger className="comp-plan-dialog__add h-7 w-auto rounded-md border-dashed px-2.5" aria-label={`Add an agent to step ${i + 1}`}><SelectValue placeholder="Add an agent" /></SelectTrigger>
                          <SelectContent>{agents.filter((a) => !step.agents.some((m) => m.agent === a.id)).map((a) => <SelectItem key={a.id} value={a.id} textValue={a.name}><Named agent={a} /></SelectItem>)}<SelectItem value={NEW}>New agent…</SelectItem></SelectContent>
                        </Select>
                      )}
                      {step.agents.length > 1 && (
                        <Select value={String(step.readings)} onValueChange={(n: string) => setStep(i, () => ({ readings: Number(n) }))}>
                          <SelectTrigger className="h-7 w-auto rounded-md px-2.5" aria-label={`How the agents of step ${i + 1} work together`}><SelectValue /></SelectTrigger>
                          <SelectContent>{READINGS.map((label, n) => <SelectItem key={n} value={String(n)}>{label}</SelectItem>)}</SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>
                </li>
              ))}
              {steps.length < MAX_STEPS && <li><Button type="button" variant="outline" size="lg" onClick={() => setSteps((all) => [...all, emptyStep()])}><Plus />Add step</Button></li>}
            </ol>

            {!!plan.runs?.length && <Uses runs={plan.runs} steps={plan.steps} />}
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
  return <span className="flex min-w-0 items-center gap-2"><Face name={agent.name} color={agent.color} portrait={agent.portrait ?? null} size={20} /><span className="truncate">{agent.name}</span></span>;
}

/** The number of a step, and the line down to the next. */
function Mark({ children }: { children: number }) {
  return (
    <span className="comp-plan-dialog__mark flex w-7 shrink-0 flex-col items-center" aria-hidden>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/10 font-semibold tabular-nums">{children}</span>
      <span className="w-px flex-1 bg-foreground/20" />
    </span>
  );
}

/** An agent in a step, and what it does there. */
function Part({ member, step, agent, onChange, onRemove }: { member: Member; step: number; agent?: AgentRow; onChange: (part: string) => void; onRemove: () => void }) {
  const name = agent?.name ?? "No longer here";
  // As high as its text.
  const text = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = text.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; } }, [member.part]);
  return (
    <div className="comp-plan-dialog__part flex flex-wrap items-start gap-x-2 gap-y-1 @md:flex-nowrap" data-rp-id={member.agent} data-rp-type="agent.member" data-rp-label={name}>
      <span className="flex h-12 w-32 min-w-0 grow items-center gap-2 @md:grow-0 @md:shrink-0"><Face name={agent?.name ?? "?"} color={agent?.color ?? "#64748b"} portrait={agent?.portrait ?? null} size={24} /><span className="truncate font-medium">{name}</span></span>
      <Textarea ref={text} className="order-last max-h-48 min-h-12 w-full resize-none @md:order-none @md:flex-1" rows={1} aria-label={`What ${name} does in step ${step}`} placeholder={`What ${agent ? name : "it"} does`} value={member.part} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
      <span className="flex h-12 items-center"><Act label={`Take ${name} out of step ${step}`} icon={X} onClick={onRemove} /></span>
    </div>
  );
}

/** What was thought of the plan's last uses, step by step. */
function Uses({ runs, steps }: { runs: PlanRun[]; steps: Step[] }) {
  return (
    <section className="comp-plan-dialog__uses flex flex-col gap-2 border-t border-border pt-5" aria-label="Last uses">
      <h3 className="font-semibold">Last uses</h3>
      {[...runs].reverse().slice(0, 5).map((run) => (
        <div key={run.id} className="flex flex-col" data-rp-id={run.id} data-rp-type="agent.plan-run" data-rp-label={run.for}>
          <span className="truncate">{run.for || "No title"}</span>
          {run.steps.map((step, i) => {
            const word = [step.leader, step.good === null ? "" : step.good ? "you: good" : "you: not good"].filter(Boolean).join(", ");
            return word && <span key={i} className="wrap-anywhere opacity-70">{steps[i]?.name || `Step ${i + 1}`}: {word}</span>;
          })}
        </div>
      ))}
    </section>
  );
}

function Act({ label, icon: Icon, onClick }: { label: string; icon: typeof X; onClick: () => void }) {
  return <button type="button" className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 hover:bg-foreground/10 hover:opacity-100" aria-label={label} title={label} onClick={onClick}><Icon size={14} /></button>;
}
