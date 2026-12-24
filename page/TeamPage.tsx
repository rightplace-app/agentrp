/** One team: who leads, and the plans the leader picks from. A plan is a board of steps with agents in them. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@rightplace/ui";
import { ArrowRight, Plus, X } from "lucide-react";
import { agentsApi, MAX_AT_ONCE, MAX_PLANS, MAX_STEPS, messageOf, placed, record, type AgentRow, type Plan, type Step, type Team } from "./agent.js";
import { CopyContext, Face } from "./AgentPage.js";

const NOBODY = "-";
/** The entry of a list of agents that makes one. */
const NEW = "+";
const SAVE_AFTER_MS = 700;
const SHOW_STORED_MS = 1500;
const emptyStep = (): Step => ({ name: "", agents: [], readings: 0 });

export function TeamPage({ ctx, teamId, agents, onNewAgent }: { ctx: AppletCtx; teamId: string; agents: AgentRow[]; onNewAgent: (then: (id: string) => void) => void }) {
  const calls = useMemo(() => agentsApi(ctx), [ctx]);
  const stored = useAppletQuery(ctx, useCallback(() => calls.getTeam(teamId), [calls, teamId]));
  const [draft, setDraft] = useState<Partial<Pick<Team, "name" | "leader" | "plans">>>({});
  const unsaved = useRef<typeof draft>({});
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [over, setOver] = useState<number | null>(null);
  const drag = useRef<{ agent: string; from?: number } | null>(null);

  /** What is stored shows again, except where something is not saved yet. */
  const settle = useRef(() => {});
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    while (saving.current) await saving.current;
    const changes = unsaved.current;
    if (!Object.keys(changes).length) return;
    unsaved.current = {};
    saving.current = calls.saveTeam(teamId, changes).then(() => setProblem(null), (cause) => { unsaved.current = { ...changes, ...unsaved.current }; setProblem(messageOf(cause)); });
    await saving.current;
    saving.current = null;
    // The stored team follows shortly after; until then the page shows what was saved.
    setTimeout(() => settle.current(), SHOW_STORED_MS);
  }, [calls, teamId]);
  settle.current = () => { if (!saving.current) setDraft((now) => (Object.keys(now).some((key) => !(key in unsaved.current)) ? Object.fromEntries(Object.entries(now).filter(([key]) => key in unsaved.current)) : now)); };
  useEffect(() => settle.current(), [stored.data]);
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => { void flushRef.current(); }, []);
  useEffect(() => ctx.viewActivity?.registerExitGuard(async () => {
    await flushRef.current();
    return Object.keys(unsaved.current).length ? { safe: false, reason: "pending-write" as const } : { safe: true };
  }), [ctx]);
  const change = (changes: typeof draft, now = false) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    unsaved.current = { ...unsaved.current, ...changes };
    if (unsaved.current.name !== undefined && !unsaved.current.name.trim()) delete unsaved.current.name;
    // A plan without a name is not saved yet.
    if (unsaved.current.plans?.some((p) => !p.name.trim())) delete unsaved.current.plans;
    clearTimeout(timer.current);
    if (now) void flush(); else timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  if (!stored.data) return <div className="comp-team-page comp-team-page--empty flex h-full items-center justify-center p-6 opacity-70" role="status">{stored.error ? messageOf(stored.error) : "Loading…"}</div>;
  const team: Team = { ...stored.data, ...draft };
  const { plans } = team;
  const plan = plans[at] as Plan | undefined;
  const of = (id: string) => agents.find((a) => a.id === id);
  const setPlan = (next: Plan, now = false) => change({ plans: plans.map((p, i) => (i === at ? next : p)) }, now);
  const setStep = (index: number, step: Partial<Step>, now = false) => plan && setPlan({ ...plan, steps: plan.steps.map((s, i) => (i === index ? { ...s, ...step } : s)) }, now);
  const put = (agent: string, to: number, from?: number) => { if (plan) { const next = placed(plan, agent, to, from); if (next !== plan) setPlan(next, true); } };
  const addPlan = () => { change({ plans: [...plans, { id: `plan-${Math.random().toString(36).slice(2, 10)}`, name: `Plan ${plans.length + 1}`, when: "", steps: [emptyStep()] }] }, true); setAt(plans.length); };

  return (
    <div className="comp-team-page h-full overflow-y-auto">
      <div className="comp-team-page__column mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-6">
        {problem && <p className="comp-team-page__problem wrap-anywhere text-destructive" role="alert">{problem}</p>}
        <div className="comp-team-page__head flex items-center gap-2">
          <Input className="comp-team-page__name min-w-0 flex-1 font-semibold" aria-label="Team name" value={team.name} maxLength={60} onChange={(e) => change({ name: e.target.value })} onBlur={() => void flush()} />
          <CopyContext ctx={ctx} row={{ kind: "team", id: teamId, name: team.name }} />
        </div>

        <section className="comp-team-page__leader flex flex-col gap-1.5">
          <h2 className="font-semibold">Leader</h2>
          <p className="opacity-70">Reads the request and picks the plan that fits, or writes a new one. At the end it judges every step.</p>
          <Select value={team.leader ?? NOBODY} onValueChange={(id: string) => (id === NEW ? onNewAgent((made) => change({ leader: made }, true)) : change({ leader: id === NOBODY ? null : id }, true))}>
            <SelectTrigger className="comp-team-page__leader-pick max-w-64" aria-label="Leader"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NOBODY}>Choose a leader</SelectItem>
              {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              {team.leader && !of(team.leader) && <SelectItem value={team.leader}>No longer here</SelectItem>}
              <SelectItem value={NEW}>New agent…</SelectItem>
            </SelectContent>
          </Select>
        </section>

        <section className="comp-team-page__plans flex flex-col gap-1.5">
          <h2 className="font-semibold">Plans</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Plans">
            {plans.map((p, i) => (
              <button key={p.id ?? i} type="button" aria-pressed={i === at} onClick={() => setAt(i)} data-rp-id={p.id ?? String(i)} data-rp-type="agent.plan" data-rp-label={p.name}
                className={`comp-team-page__plan flex w-56 min-w-0 flex-col rounded-xl border px-3 py-2 text-left hover:bg-foreground/5 ${i === at ? "border-foreground" : "border-border"}`}>
                <span className="truncate font-medium">{p.name || "Plan"}</span>
                {p.when && <span className="line-clamp-2 opacity-70">{p.when}</span>}
                <span className="opacity-70">{record(p)}</span>
              </button>
            ))}
            {plans.length < MAX_PLANS && <button type="button" className="comp-team-page__plan-new flex w-56 items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-4 hover:bg-foreground/5" onClick={addPlan}><Plus size={14} />New plan</button>}
          </div>
        </section>

        {plan && (
          <section className="comp-team-page__board flex flex-col gap-3" aria-label={plan.name}>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-64 flex-1 font-semibold" aria-label="Plan name" value={plan.name} maxLength={60} onChange={(e) => setPlan({ ...plan, name: e.target.value })} onBlur={() => void flush()} />
              <Input className="min-w-48 flex-[2]" aria-label="When to use it" placeholder="When to use it: the leader reads this" value={plan.when} maxLength={300} onChange={(e) => setPlan({ ...plan, when: e.target.value })} onBlur={() => void flush()} />
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { change({ plans: plans.filter((_, i) => i !== at) }, true); setAt(Math.max(0, at - 1)); }}>Delete plan</Button>
            </div>
            <p className="opacity-70">Steps run one after another; each gets the results of the step before. Agents in one step work at the same time.{agents.length > 0 && " Drag an agent into a step."}</p>
            <div className="comp-team-page__pool flex flex-wrap gap-1.5">
              {agents.map((a) => (
                <span key={a.id} draggable className="comp-team-page__pool-item inline-flex cursor-grab items-center gap-1.5 rounded-lg border border-border py-0.5 pr-2 pl-1" data-rp-id={a.id} data-rp-type="agent" data-rp-label={a.name}
                  onDragStart={(e) => { drag.current = { agent: a.id }; e.dataTransfer.setData("text/plain", a.name); }} onDragEnd={() => { drag.current = null; setOver(null); }}><Face name={a.name} color={a.color} portrait={a.portrait ?? null} size={20} />{a.name}</span>
              ))}
            </div>
            <div className="comp-team-page__steps flex items-stretch gap-2 overflow-x-auto pb-2">
              {plan.steps.map((step, i) => (
                <div key={i} className="contents">
                  {i > 0 && <ArrowRight size={16} className="shrink-0 self-center opacity-70" />}
                  <div className={`comp-team-page__step flex w-60 shrink-0 flex-col gap-2 rounded-xl border bg-foreground/[0.03] p-2.5 ${over === i ? "border-foreground" : "border-border"}`} aria-label={`Step ${i + 1}`} role="group"
                    onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver(i); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
                    onDrop={(e) => { e.preventDefault(); const d = drag.current; drag.current = null; setOver(null); if (d) put(d.agent, i, d.from); }}>
                    <div className="flex items-center gap-1">
                      <Input className="h-7 flex-1" aria-label={`Name of step ${i + 1}`} placeholder={`Step ${i + 1}`} value={step.name} maxLength={60} onChange={(e) => setStep(i, { name: e.target.value })} onBlur={() => void flush()} />
                      {plan.steps.length > 1 && <Cross label={`Remove step ${i + 1}`} onClick={() => setPlan({ ...plan, steps: plan.steps.filter((_, n) => n !== i) }, true)} />}
                    </div>
                    {step.agents.map((m) => {
                      const a = of(m.agent);
                      return (
                        <div key={m.agent} draggable className="comp-team-page__member flex cursor-grab flex-col gap-1.5 rounded-lg border border-border bg-background p-2" data-rp-id={m.agent} data-rp-type="agent.member" data-rp-label={a?.name ?? "No longer here"}
                          onDragStart={(e) => { drag.current = { agent: m.agent, from: i }; e.dataTransfer.setData("text/plain", a?.name ?? ""); }} onDragEnd={() => { drag.current = null; setOver(null); }}>
                          <div className="flex min-w-0 items-center gap-1.5"><Face name={a?.name ?? "?"} color={a?.color ?? "#64748b"} portrait={a?.portrait ?? null} size={20} /><span className="min-w-0 flex-1 truncate font-medium">{a?.name ?? "No longer here"}</span>
                            <Cross label={`Take ${a?.name ?? "it"} out of step ${i + 1}`} onClick={() => setStep(i, { agents: step.agents.filter((x) => x.agent !== m.agent) }, true)} /></div>
                          <Textarea rows={2} aria-label={`Part of ${a?.name ?? "it"} in step ${i + 1}`} placeholder="What it does here" value={m.part} maxLength={2000}
                            onChange={(e) => setStep(i, { agents: step.agents.map((x) => (x.agent === m.agent ? { ...x, part: e.target.value } : x)) })} onBlur={() => void flush()} />
                        </div>
                      );
                    })}
                    {step.agents.length < MAX_AT_ONCE && (
                      <Select value="" onValueChange={(id: string) => (id === NEW ? onNewAgent((made) => put(made, i)) : put(id, i))}>
                        <SelectTrigger className="h-7" aria-label={`Add an agent to step ${i + 1}`}><SelectValue placeholder="Add an agent" /></SelectTrigger>
                        <SelectContent>{agents.filter((a) => !step.agents.some((m) => m.agent === a.id)).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}<SelectItem value={NEW}>New agent…</SelectItem></SelectContent>
                      </Select>
                    )}
                    {step.agents.length > 1 && (
                      <div className="mt-auto flex flex-wrap items-center gap-1" role="group" aria-label="Read each other's answers"><span className="opacity-70">Read each other</span>
                        {["No", "Once", "Twice"].map((label, n) => <button key={label} type="button" aria-pressed={step.readings === n} className={`rounded px-1.5 ${step.readings === n ? "bg-foreground/10 font-medium" : "hover:bg-foreground/5"}`} onClick={() => setStep(i, { readings: n }, true)}>{label}</button>)}</div>
                    )}
                  </div>
                </div>
              ))}
              {plan.steps.length < MAX_STEPS && <Button variant="outline" size="sm" className="shrink-0 self-center" onClick={() => setPlan({ ...plan, steps: [...plan.steps, emptyStep()] }, true)}><Plus />Step</Button>}
            </div>
            {(plan.runs?.length ?? 0) > 0 && (
              <div className="comp-team-page__runs flex flex-col gap-1">
                <h3 className="font-semibold">Last uses</h3>
                {[...plan.runs!].reverse().slice(0, 5).map((run) => (
                  <div key={run.id} className="flex flex-col rounded px-2 py-1" data-rp-id={run.id} data-rp-type="agent.plan-run" data-rp-label={run.for}>
                    <span className="truncate">{run.for || "A use"}</span>
                    <span className="wrap-anywhere opacity-70">{run.steps.map((s, i) => `${plan.steps[i]?.name || `Step ${i + 1}`}: ${[s.leader, s.good === null ? null : s.good ? "you: good" : "you: not good"].filter(Boolean).join("; ") || "no word"}`).join(" · ")}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <p className="opacity-70">Call it from any chat of this project: type @{team.name || "Team"}. The leader hands the chat the result; the chat, or you, decide.</p>
      </div>
    </div>
  );
}

function Cross({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="flex size-6 shrink-0 items-center justify-center rounded opacity-70 hover:bg-foreground/10 hover:opacity-100" aria-label={label} title={label} onClick={onClick}><X size={13} /></button>;
}
