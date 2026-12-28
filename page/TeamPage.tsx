/** One team: what happens when it is called, its plans, what they did so far, who leads and who takes part. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rightplace/ui";
import { Check, ChevronRight, Plus, Users, X } from "lucide-react";
import { ago, agentsApi, MAX_PLANS, messageOf, newPlan, record, type AgentRow, type Plan, type PlanRun, type Step } from "./agent.js";
import { Face, Faces, NoFace } from "./Face.js";
import { Actions, Head, PLAIN } from "./parts.js";
import { Named, NEW, PlanDialog } from "./PlanDialog.js";
import { useDraft } from "./useDraft.js";

const NOBODY = "-";
const RUNS_SHOWN = 20;
type Find = (id: string) => AgentRow | undefined;

export function TeamPage({ ctx, teamId, agents, onNewAgent, onOpenAgent, onDelete }: {
  ctx: AppletCtx; teamId: string; agents: AgentRow[]; onNewAgent: (then: (id: string) => void) => void; onOpenAgent: (agentId: string) => void; onDelete: () => void;
}) {
  const calls = useMemo(() => agentsApi(ctx), [ctx]);
  const stored = useAppletQuery(ctx, useCallback(() => calls.getTeam(teamId), [calls, teamId]));
  const [problem, setProblem] = useState<string | null>(null);
  const { shown: team, change, flush, pending } = useDraft(stored.data, async (changes: { name?: string; leader?: string | null }) => { await calls.saveTeam(teamId, changes); setProblem(null); }, useCallback((cause: unknown) => setProblem(messageOf(cause)), []));
  const [open, setOpen] = useState<Plan | null>(null);
  /** Plans just saved, until the stored team has them. */
  const [saved, setSaved] = useState<Plan[] | null>(null);
  useEffect(() => setSaved(null), [stored.data]);
  useEffect(() => ctx.viewActivity?.registerExitGuard(async () => {
    if (pending()) await flush();
    return pending() ? { safe: false, reason: "pending-write" as const } : { safe: true };
  }), [ctx, flush, pending]);

  if (!team) return <div className="comp-team-page comp-team-page--empty flex h-full items-center justify-center p-6 opacity-70" role="status">{stored.error ? messageOf(stored.error) : "Loading…"}</div>;
  const plans = saved ?? team.plans;
  const of: Find = (id) => agents.find((a) => a.id === id);
  const lead = team.leader ? of(team.leader) : undefined;
  /** Everyone with a part in a plan, the leader first. */
  const members = [...new Set([team.leader, ...plans.flatMap((p) => p.steps.flatMap((s) => s.agents.map((m) => m.agent)))])].flatMap((id) => (id && of(id) ? [of(id)!] : []));
  const others = members.filter((a) => a.id !== team.leader);
  const keep = async (next: Plan[]) => {
    setSaved(next);
    try { await calls.saveTeam(teamId, { plans: next }); } catch (cause) { setSaved(null); throw cause; }
  };
  const appoint = (id: string) => change({ leader: id }, true);
  const chooseLeader = (id: string) => (id === NEW ? onNewAgent(appoint) : change({ leader: id === NOBODY ? null : id }, true));

  const planList = (
    <section className="comp-team-page__plans flex flex-col gap-1.5" aria-label="Plans">
      <Head title="Plans" about={`A plan says who works on something, and in which order. When none fits, ${lead?.name ?? "the leader"} makes one up.`}
        add={plans.length > 0 && plans.length < MAX_PLANS ? "New plan" : undefined} onAdd={() => setOpen(newPlan())} />
      {plans.length === 0 ? (
        <div className="comp-team-page__no-plans flex flex-col items-start gap-3">
          <p className="max-w-prose text-pretty">No plans yet. {lead?.name ?? "The leader"} makes one up each time.</p>
          <Button variant="outline" size="lg" onClick={() => setOpen(newPlan())}><Plus />New plan</Button>
        </div>
      ) : (
        <ul className="border-t border-border">
          {plans.map((plan, i) => (
            <li key={plan.id ?? i} className="comp-team-page__plan cursor-pointer border-b border-border py-5 hover:bg-foreground/5" onClick={() => setOpen(plan)}
              data-rp-id={plan.id ?? String(i)} data-rp-type="agent.plan" data-rp-label={plan.name}>
              <div className="flex flex-wrap items-baseline gap-x-4">
                <button type="button" className="comp-team-page__open cursor-pointer rounded text-left text-base font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{plan.name}</button>
                <span className="ml-auto whitespace-nowrap opacity-70">{record(plan)}</span>
              </div>
              {plan.when && <p className="text-pretty wrap-anywhere opacity-70">{plan.when}</p>}
              <Flow steps={plan.steps} of={of} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="comp-team-page h-full overflow-y-auto">
      <div className="comp-team-page__column @container mx-auto flex w-full max-w-[62.5rem] flex-col px-4 py-6 sm:px-10 sm:py-11">
        {problem && <p className="comp-team-page__problem mb-4 wrap-anywhere text-destructive" role="alert">{problem}</p>}
        <header className="comp-team-page__head flex flex-wrap items-center gap-x-5 gap-y-3">
          {members.length ? <Faces agents={members.slice(0, 4)} size={52} /> : <NoFace size={72}><Users size={26} /></NoFace>}
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <Input className={`comp-team-page__name -ml-2 h-10 px-2 text-2xl font-medium ${PLAIN}`} aria-label="Team name" value={team.name} maxLength={60}
              onChange={(e) => change({ name: e.target.value })} onBlur={() => void flush()} />
            <p className="comp-team-page__about max-w-prose text-pretty opacity-70">
              {lead ? <>Write <strong className="font-semibold">@{team.name || "Team"}</strong> in a chat. {lead.name} picks the plan that fits, and you get one result.</> : "Agents that follow a plan and hand you one result."}
            </p>
          </div>
          <Actions ctx={ctx} row={{ kind: "team", id: teamId, name: team.name }} deleteLabel="Delete team" onDelete={onDelete} />
        </header>

        {!lead ? (
          <div className="comp-team-page__ask mt-11 flex flex-col gap-10">
            <section className="max-w-md" aria-label="Who leads?">
              <h2 className="mb-2.5 text-lg font-medium">Who leads?</h2>
              {team.leader && <p className="mb-2 opacity-70">The leader is no longer here.</p>}
              <div className="border-t border-border">
                {agents.map((a) => (
                  <button key={a.id} type="button" aria-label={a.name} className="comp-team-page__candidate flex min-h-14 w-full cursor-pointer items-center gap-3 border-b border-border py-2 text-left hover:bg-foreground/5" onClick={() => appoint(a.id)}>
                    <Face name={a.name} color={a.color} portrait={a.portrait} size={34} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="block truncate opacity-70">{a.provider ? a.role : "No provider chosen yet"}</span></span>
                  </button>
                ))}
                <button type="button" className="comp-team-page__candidate comp-team-page__candidate--new flex min-h-14 w-full cursor-pointer items-center gap-3 border-b border-border py-2 text-left hover:bg-foreground/5" onClick={() => onNewAgent(appoint)}>
                  <NoFace size={34}><Plus size={15} /></NoFace><span>New agent</span>
                </button>
              </div>
            </section>
            {plans.length > 0 && planList}
          </div>
        ) : (
          <div className="comp-team-page__cols mt-8 flex flex-col gap-8 @3xl:flex-row @3xl:gap-16">
            <div className="comp-team-page__main flex min-w-0 flex-1 flex-col gap-9">
              {planList}
              <Runs plans={plans} of={of} />
            </div>
            <aside className="comp-team-page__aside flex flex-col gap-6 @3xl:w-62 @3xl:shrink-0">
              <section className="comp-team-page__leader flex flex-col gap-1.5">
                <Head title="Leader" />
                <Select value={team.leader ?? NOBODY} onValueChange={chooseLeader}>
                  <SelectTrigger className={`comp-team-page__leader-pick -ml-2 h-9 w-auto max-w-full gap-2 self-start px-2 ${PLAIN}`} aria-label="Leader"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>No leader</SelectItem>
                    {agents.map((a) => <SelectItem key={a.id} value={a.id} textValue={a.name}><Named agent={a} /></SelectItem>)}
                    <SelectItem value={NEW}>New agent…</SelectItem>
                  </SelectContent>
                </Select>
              </section>
              {others.length > 0 && (
                <section className="comp-team-page__members flex flex-col gap-1 border-t border-border pt-5">
                  <Head title="Members" about="Everyone who has a part in a plan." />
                  {others.map((a) => (
                    <button key={a.id} type="button" className="comp-team-page__member -mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-foreground/5"
                      data-rp-id={a.id} data-rp-type="agent" data-rp-label={a.name} onClick={() => onOpenAgent(a.id)}>
                      <Face name={a.name} color={a.color} portrait={a.portrait} size={32} />
                      <span className="min-w-0 leading-snug"><span className="block truncate">{a.name}</span>{a.role && <span className="block truncate opacity-70">{a.role}</span>}</span>
                    </button>
                  ))}
                </section>
              )}
            </aside>
          </div>
        )}
      </div>
      {open && (
        <PlanDialog key={open.id} ctx={ctx} plan={open} isNew={!plans.some((p) => p.id === open.id)} agents={agents} onNewAgent={onNewAgent} onClose={() => setOpen(null)}
          onSave={(next) => keep(plans.some((p) => p.id === next.id) ? plans.map((p) => (p.id === next.id ? next : p)) : [...plans, next])}
          onDelete={() => keep(plans.filter((p) => p.id !== open.id))} />
      )}
    </div>
  );
}

/** A plan's steps as the work passes along them: who, what the step is, along a line. */
function Flow({ steps, of }: { steps: Step[]; of: Find }) {
  return (
    <ol className="comp-team-page__flow mt-4 flex flex-col gap-3.5 @lg:flex-row @lg:gap-0">
      {steps.map((step, i) => {
        const names = step.agents.map((m) => of(m.agent)?.name ?? "No longer here").join(", ");
        const last = i === steps.length - 1;
        return (
          <li key={i} className="relative flex min-w-0 items-start gap-2.5 @lg:flex-1 @lg:basis-0 @lg:flex-col @lg:gap-2 @lg:pr-3.5">
            {!last && <span className="absolute top-9 -bottom-3.5 left-4 w-px bg-foreground/35 @lg:top-4 @lg:right-2 @lg:bottom-auto @lg:left-0 @lg:h-px @lg:w-auto" aria-hidden />}
            <span className="relative flex shrink-0 bg-background @lg:pr-2">
              {step.agents.length ? <Faces agents={step.agents.map((m) => of(m.agent) ?? { id: m.agent })} size={34} /> : <NoFace size={34} />}
            </span>
            <span className="flex min-w-0 flex-col leading-snug">
              <span className="truncate">{step.name || "Step"}</span>
              <span className="truncate opacity-70">{names || "Nobody yet"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** What the plans did so far, newest first; one opens to what was thought of each step. */
function Runs({ plans, of }: { plans: Plan[]; of: Find }) {
  const [openRun, setOpenRun] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const runs = plans.flatMap((plan) => (plan.runs ?? []).map((run): { plan: Plan; run: PlanRun; key: string } => ({ plan, run, key: `${plan.id}/${run.id}` }))).sort((a, b) => b.run.at - a.run.at);
  if (!runs.length) return null;
  return (
    <section className="comp-team-page__runs flex flex-col gap-1.5" aria-label="Done so far">
      <Head title="Done so far" />
      <ul className="border-t border-border">
        {(all ? runs : runs.slice(0, RUNS_SHOWN)).map(({ plan, run, key }) => {
          const good = run.steps.every((step) => step.good !== false);
          const expanded = openRun === key;
          return (
            <li key={key} className="comp-team-page__run border-b border-border" data-rp-id={run.id} data-rp-type="agent.plan-run" data-rp-label={run.for || "No title"}>
              <button type="button" aria-expanded={expanded} className="flex min-h-10 w-full cursor-pointer items-center gap-3 py-2 text-left hover:bg-foreground/5" onClick={() => setOpenRun(expanded ? null : key)}>
                <ChevronRight size={14} className={`shrink-0 opacity-70 ${expanded ? "rotate-90" : ""}`} />
                <span className="min-w-0 flex-1 truncate">{run.for || "No title"}</span>
                <span className="min-w-0 truncate opacity-70 @max-lg:hidden">{plan.name}</span>
                <span className={`flex shrink-0 items-center gap-1.5 ${good ? "" : "text-destructive"}`}>{good ? <><Check size={14} />Good</> : <><X size={14} />Not good</>}</span>
                <span className="w-16 shrink-0 text-right opacity-70">{ago(run.at)}</span>
              </button>
              {expanded && (
                <div className="flex flex-col gap-2 pb-3.5 pl-6">
                  {run.steps.map((said, i) => {
                    const step = plan.steps[i];
                    const word = [said.leader, said.good === null ? "" : said.good ? "you: good" : "you: not good"].filter(Boolean).join(", ");
                    return (
                      <div key={i} className="flex items-start gap-2.5">
                        {step?.agents.length ? <Faces agents={step.agents.map((m) => of(m.agent) ?? { id: m.agent })} size={24} /> : <NoFace size={24} />}
                        <span className="min-w-0 wrap-anywhere"><span className="font-medium">{step?.name || `Step ${i + 1}`}</span>{word && <span className="opacity-70"> {word}</span>}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!all && runs.length > RUNS_SHOWN && <Button variant="outline" size="lg" className="self-start" onClick={() => setAll(true)}>Show all {runs.length}</Button>}
    </section>
  );
}
