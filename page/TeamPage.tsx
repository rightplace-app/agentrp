/** One team: what happens when it is called, who leads, and its plans in a table. A plan opens in a dialog. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rightplace/ui";
import { ArrowRight, Plus } from "lucide-react";
import { agentsApi, MAX_PLANS, messageOf, newPlan, record, type AgentRow, type Plan, type Step } from "./agent.js";
import { CopyContext, Face } from "./AgentPage.js";
import { Named, NEW, PlanDialog } from "./PlanDialog.js";
import { useDraft } from "./useDraft.js";

const NOBODY = "-";
type Find = (id: string) => AgentRow | undefined;

export function TeamPage({ ctx, teamId, agents, onNewAgent }: { ctx: AppletCtx; teamId: string; agents: AgentRow[]; onNewAgent: (then: (id: string) => void) => void }) {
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
  const leader = team.leader ? of(team.leader)?.name ?? "The leader" : null;
  const keep = async (next: Plan[]) => {
    setSaved(next);
    try { await calls.saveTeam(teamId, { plans: next }); } catch (cause) { setSaved(null); throw cause; }
  };

  return (
    <div className="comp-team-page h-full overflow-y-auto">
      <div className="comp-team-page__column @container mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-7">
        {problem && <p className="comp-team-page__problem wrap-anywhere text-destructive" role="alert">{problem}</p>}
        <header className="comp-team-page__head flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <Input className="comp-team-page__name -ml-2 h-11 min-w-0 flex-1 border-transparent bg-transparent px-2 text-2xl font-semibold shadow-none hover:border-border" aria-label="Team name" value={team.name} maxLength={60}
              onChange={(e) => change({ name: e.target.value })} onBlur={() => void flush()} />
            <CopyContext ctx={ctx} row={{ kind: "team", id: teamId, name: team.name }} />
          </div>
          <p className="comp-team-page__about max-w-prose text-pretty opacity-80">
            {leader ? <>Write <strong className="font-semibold">@{team.name || "Team"}</strong> in a chat. {leader} picks the plan that fits, the agents do its steps, and you get one result.</>
              : "Choose who leads. The leader picks the plan for each thing you ask of the team."}
          </p>
        </header>

        <div className="comp-team-page__leader flex items-center gap-3">
          <span className="font-semibold">Leader</span>
          <Select value={team.leader ?? NOBODY} onValueChange={(id: string) => (id === NEW ? onNewAgent((made) => change({ leader: made }, true)) : change({ leader: id === NOBODY ? null : id }, true))}>
            <SelectTrigger className="comp-team-page__leader-pick w-56" aria-label="Leader"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NOBODY}>Choose a leader</SelectItem>
              {agents.map((a) => <SelectItem key={a.id} value={a.id} textValue={a.name}><Named agent={a} /></SelectItem>)}
              {team.leader && !of(team.leader) && <SelectItem value={team.leader}>No longer here</SelectItem>}
              <SelectItem value={NEW}>New agent…</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <section className="comp-team-page__plans flex flex-col gap-1" aria-label="Plans">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Plans</h2>
            {plans.length > 0 && plans.length < MAX_PLANS && <Button size="lg" onClick={() => setOpen(newPlan())}><Plus />New plan</Button>}
          </div>
          {plans.length === 0 ? (
            <div className="comp-team-page__no-plans mt-2 flex flex-col items-start gap-4 rounded-xl border border-border px-5 py-5">
              <p className="max-w-prose text-pretty">A plan says which agents work on something, and in which order. Without one, {leader ?? "the leader"} makes one up each time.</p>
              <Button size="lg" onClick={() => setOpen(newPlan())}><Plus />New plan</Button>
            </div>
          ) : (
            <table className="comp-team-page__table block w-full border-collapse text-left @lg:table">
              <thead className="hidden @lg:table-header-group">
                <tr className="border-b border-border [&>th]:py-2 [&>th]:font-normal [&>th]:opacity-70"><th className="w-1/3 pr-6">Plan</th><th className="pr-6">Who does what</th><th className="w-px whitespace-nowrap">So far</th></tr>
              </thead>
              <tbody className="block @lg:table-row-group">
                {plans.map((plan, i) => (
                  <tr key={plan.id ?? i} className="comp-team-page__plan block cursor-pointer border-b border-border py-3 hover:bg-foreground/5 @lg:table-row @lg:[&>td]:py-3.5" onClick={() => setOpen(plan)}
                    data-rp-id={plan.id ?? String(i)} data-rp-type="agent.plan" data-rp-label={plan.name}>
                    <td className="block align-top @lg:table-cell @lg:pr-6">
                      <button type="button" className="comp-team-page__open cursor-pointer rounded text-left font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{plan.name}</button>
                      {plan.when && <span className="block text-pretty wrap-anywhere opacity-80">{plan.when}</span>}
                    </td>
                    <td className="mt-2 block align-top @lg:mt-0 @lg:table-cell @lg:pr-6"><Flow steps={plan.steps} of={of} /></td>
                    <td className="mt-2 block align-top whitespace-nowrap opacity-80 @lg:mt-0 @lg:table-cell">{record(plan)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {open && (
        <PlanDialog key={open.id} ctx={ctx} plan={open} isNew={!plans.some((p) => p.id === open.id)} agents={agents} onNewAgent={onNewAgent} onClose={() => setOpen(null)}
          onSave={(next) => keep(plans.some((p) => p.id === next.id) ? plans.map((p) => (p.id === next.id ? next : p)) : [...plans, next])}
          onDelete={() => keep(plans.filter((p) => p.id !== open.id))} />
      )}
    </div>
  );
}

/** What happens, in order: what each step is, and whose it is. */
function Flow({ steps, of }: { steps: Step[]; of: Find }) {
  return (
    <ol className="comp-team-page__flow flex flex-wrap gap-y-3">
      {steps.map((step, i) => {
        const names = step.agents.map((m) => of(m.agent)?.name ?? "No longer here").join(", ");
        return (
          <li key={i} className="flex min-w-0 items-start gap-2">
            <span className="flex shrink-0 -space-x-1">
              {step.agents.map((m) => { const a = of(m.agent); return <span key={m.agent} className="rounded-md ring-2 ring-background"><Face name={a?.name ?? "?"} color={a?.color ?? "#64748b"} portrait={a?.portrait ?? null} size={24} /></span>; })}
            </span>
            <span className="flex min-w-0 flex-col">
              {step.name && <span className="truncate">{step.name}</span>}
              <span className={`truncate ${step.name ? "opacity-70" : ""}`}>{names || "Nobody yet"}</span>
            </span>
            {i < steps.length - 1 && <ArrowRight size={14} className="mx-2 mt-1 shrink-0 opacity-70" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
