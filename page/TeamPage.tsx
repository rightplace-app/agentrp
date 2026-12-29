/** One team: what happens when it is called, its plans, what they did so far, who leads and who takes part. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rightplace/ui";
import { Check, ChevronRight, MessageSquare, Plus, Users, X } from "lucide-react";
import { ago, agentsApi, MAX_PLANS, messageOf, newPlan, record, type AgentRow, type Plan, type PlanRun, type Step } from "./agent.js";
import { Face, Faces, NoFace } from "./Face.js";
import { Actions, ASIDE, COLS, COLUMN, HEAD, Head, Line, PLAIN, TITLE } from "./parts.js";
import { Named, NEW, PlanDialog } from "./PlanDialog.js";
import { startChat } from "./startChat.js";
import { useDraft } from "./useDraft.js";

const NOBODY = "-";
const RUNS_SHOWN = 20;
/** More steps than this go on in another row. */
const IN_A_ROW = 5;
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
    <section className="comp-team-page__plans flex flex-col gap-[6px]" aria-label="Plans">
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
            <li key={plan.id ?? i} className="comp-team-page__plan group/plan cursor-pointer border-b border-border pt-[20px] pb-[22px]" onClick={() => setOpen(plan)}
              data-rp-id={plan.id ?? String(i)} data-rp-type="agent.plan" data-rp-label={plan.name}>
              <div className="flex items-baseline gap-x-[16px] @max-[520px]:flex-wrap">
                <button type="button" className="comp-team-page__open cursor-pointer rounded text-left text-lg leading-[1.6] font-medium decoration-foreground/35 underline-offset-4 outline-none group-hover/plan:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">{plan.name}</button>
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
    <div className="comp-team-page h-full">
      {/* The plan's dialog is beside the container, not in it: WebKit would place it in it. */}
      <div className="comp-team-page__scroll @container h-full overflow-y-auto"><div className={`comp-team-page__column ${COLUMN}`}>
        {problem && <p className="comp-team-page__problem mb-4 wrap-anywhere text-destructive" role="alert">{problem}</p>}
        <header className={`comp-team-page__head ${HEAD}`}>
          {members.length ? <Faces agents={members.slice(0, 4)} size={52} /> : <NoFace size={72}><Users size={26} /></NoFace>}
          <div className="flex min-w-0 flex-1 flex-col gap-[4px] @max-[520px]:basis-[60%]">
            <Line label="Team name" className={`comp-team-page__name ${TITLE}`} value={team.name} maxLength={60} onChange={(name) => change({ name })} onDone={() => void flush()} />
            <p className="comp-team-page__about text-pretty wrap-anywhere opacity-70">
              {lead ? <>Write <strong className="font-semibold">@{team.name || "Team"}</strong> in a chat. {lead.name} picks the plan that fits, and you get one result.</> : "Agents that follow a plan and hand you one result."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-[10px]">
            <Actions ctx={ctx} row={{ kind: "team", id: teamId, name: team.name }} deleteLabel="Delete team" onDelete={onDelete} />
            {lead && <Button size="lg" className="comp-team-page__chat" onClick={() => { setProblem(null); void flush().then(() => startChat(ctx, teamId)).catch((cause) => setProblem(messageOf(cause))); }}><MessageSquare size={15} />Start a chat</Button>}
          </div>
        </header>

        {!lead ? (
          <div className="comp-team-page__ask mt-[44px] flex flex-col gap-[40px]">
            <section className="w-full max-w-[420px]" aria-label="Who leads?">
              <h2 className="mb-[10px] text-xl font-medium">Who leads?</h2>
              {team.leader && <p className="mb-2 opacity-70">The leader is no longer here.</p>}
              <div className="border-t border-border">
                {agents.map((a) => (
                  <button key={a.id} type="button" aria-label={a.name} className="comp-team-page__candidate flex min-h-[58px] w-full cursor-pointer items-center gap-[12px] border-b border-border py-[8px] text-left hover:bg-foreground/5" onClick={() => appoint(a.id)}>
                    <Face name={a.name} color={a.color} portrait={a.portrait} size={34} />
                    <span className="min-w-0 flex-1 leading-[1.45]"><span className="block truncate font-medium">{a.name}</span><span className="block truncate opacity-70">{a.provider ? a.role : "No provider chosen yet"}</span></span>
                  </button>
                ))}
                <button type="button" className="comp-team-page__candidate comp-team-page__candidate--new flex min-h-[58px] w-full cursor-pointer items-center gap-[12px] border-b border-border py-[8px] text-left hover:bg-foreground/5" onClick={() => onNewAgent(appoint)}>
                  <NoFace size={34}><Plus size={15} /></NoFace><span>New agent</span>
                </button>
              </div>
            </section>
            {plans.length > 0 && planList}
          </div>
        ) : (
          <div className={`comp-team-page__cols ${COLS}`}>
            <div className="comp-team-page__main flex min-w-0 flex-1 flex-col gap-[36px]">
              {planList}
              <Runs plans={plans} of={of} />
            </div>
            <aside className={`comp-team-page__aside ${ASIDE}`}>
              <section className="comp-team-page__leader flex flex-col gap-[4px]">
                <Head title="Leader" />
                <Select value={team.leader ?? NOBODY} onValueChange={chooseLeader}>
                  <SelectTrigger className={`comp-team-page__leader-pick -ml-[8px] h-[34px] w-auto max-w-[calc(100%+16px)] gap-[7px] self-start px-[7px] py-0 [&>span]:line-clamp-none [&>span]:min-w-0 ${PLAIN}`} aria-label="Leader"><SelectValue><Named agent={lead} size={28} /></SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>No leader</SelectItem>
                    {agents.map((a) => <SelectItem key={a.id} value={a.id} textValue={a.name}><Named agent={a} /></SelectItem>)}
                    <SelectItem value={NEW}>New agent…</SelectItem>
                  </SelectContent>
                </Select>
              </section>
              {others.length > 0 && (
                <section className="comp-team-page__members flex flex-col gap-[4px] border-t border-border pt-[22px]">
                  <Head title="Members" about="Everyone who has a part in a plan." />
                  {others.map((a) => (
                    <button key={a.id} type="button" className="comp-team-page__member -mx-[8px] flex cursor-pointer items-center gap-[11px] rounded-lg px-[8px] py-[6px] text-left hover:bg-foreground/5"
                      data-rp-id={a.id} data-rp-type="agent" data-rp-label={a.name} onClick={() => onOpenAgent(a.id)}>
                      <Face name={a.name} color={a.color} portrait={a.portrait} size={32} />
                      <span className="min-w-0 leading-[1.4]"><span className="block truncate">{a.name}</span>{a.role && <span className="block truncate opacity-70">{a.role}</span>}</span>
                    </button>
                  ))}
                </section>
              )}
            </aside>
          </div>
        )}
      </div></div>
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
    <ol className={`comp-team-page__flow mt-[18px] @max-[520px]:flex ${steps.length > IN_A_ROW ? "grid grid-cols-4 gap-y-[18px]" : "flex"} @max-[520px]:flex-col @max-[520px]:gap-[14px]`}>
      {steps.map((step, i) => {
        const names = step.agents.map((m) => of(m.agent)?.name ?? "No longer here").join(", ");
        const last = i === steps.length - 1;
        return (
          <li key={i} className="relative flex min-w-0 flex-1 basis-0 flex-col items-start gap-[9px] pr-[14px] @max-[520px]:flex-none @max-[520px]:flex-row @max-[520px]:gap-[10px] @max-[520px]:pr-0">
            {!last && <span className="absolute top-[17px] right-[9px] left-0 h-px bg-foreground/35 @max-[520px]:top-[34px] @max-[520px]:right-auto @max-[520px]:-bottom-[14px] @max-[520px]:left-[16px] @max-[520px]:h-auto @max-[520px]:w-px" aria-hidden />}
            <span className="relative flex shrink-0 bg-background pr-[9px] @max-[520px]:min-w-[62px] @max-[520px]:bg-transparent @max-[520px]:pr-0">
              {step.agents.length ? <Faces agents={step.agents.map((m) => of(m.agent) ?? { id: m.agent })} size={34} /> : <NoFace size={34} />}
            </span>
            <span className="flex w-full min-w-0 flex-col leading-[1.4]">
              <span className="wrap-anywhere">{step.name || "Step"}</span>
              <span className="wrap-anywhere opacity-70">{names || "Nobody yet"}</span>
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
    <section className="comp-team-page__runs flex flex-col gap-[6px]" aria-label="Done so far">
      <Head title="Done so far" />
      <ul className="border-t border-border">
        {(all ? runs : runs.slice(0, RUNS_SHOWN)).map(({ plan, run, key }) => {
          const good = run.steps.every((step) => step.good !== false);
          const expanded = openRun === key;
          return (
            <li key={key} className="comp-team-page__run border-b border-border" data-rp-id={run.id} data-rp-type="agent.plan-run" data-rp-label={run.for || "No title"}>
              <button type="button" aria-expanded={expanded} className="flex min-h-[42px] w-full cursor-pointer items-center gap-[12px] py-[8px] text-left hover:bg-foreground/5" onClick={() => setOpenRun(expanded ? null : key)}>
                <ChevronRight size={14} className={`shrink-0 opacity-70 ${expanded ? "rotate-90" : ""}`} />
                <span className="min-w-0 flex-1 truncate">{run.for || "No title"}</span>
                <span className="max-w-[30%] shrink-0 truncate opacity-70 @max-[520px]:hidden">{plan.name}</span>
                <span className={`flex shrink-0 items-center gap-[6px] ${good ? "opacity-70" : "text-destructive"}`}>{good ? <><Check size={14} />Good</> : <><X size={14} />Not good</>}</span>
                <span className="min-w-[66px] shrink-0 text-right whitespace-nowrap opacity-70">{ago(run.at)}</span>
              </button>
              {expanded && (
                <div className="flex flex-col gap-[8px] pt-[4px] pb-[14px] pl-[26px]">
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
