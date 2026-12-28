/** The Resource: its agents and teams in the left sidebar, the chosen one in the pane. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppletQuery, useSidebarHost, type AppletCtx, type SidebarAction, type SidebarHostMenuPresenter, type SidebarModel } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, Input, Modal } from "@rightplace/ui";
import { Plus, Trash2, Users } from "lucide-react";
import { CopyContextIcon } from "./CopyContextIcon.js";
import { agentsApi, messageOf, type AgentRow } from "./agent.js";
import { AgentPage } from "./AgentPage.js";
import { Face } from "./Face.js";
import { useCopyContext } from "./copyContext.js";
import { Onboarding } from "./Onboarding.js";
import { useSidebarFaces } from "./sidebarFaces.js";
import { TeamPage } from "./TeamPage.js";

type Kind = "agent" | "team";
interface Picked { kind: Kind; id: string }
const PICKED = "picked";
const NONE = { agent: "No agents yet", team: "No teams yet" } as const;

export function AgentsApp({ ctx }: { ctx: AppletCtx }) {
  const calls = useMemo(() => agentsApi(ctx), [ctx]);
  const listed = useAppletQuery(ctx, calls.overview);
  const agents = listed.data?.agents ?? [], teams = listed.data?.teams ?? [];
  const [picked, setPicked] = useState<Picked | null>(null);
  const [making, setMaking] = useState<Kind | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const copy = useCopyContext(ctx);

  useEffect(() => {
    let live = true;
    void ctx.sdk.viewState?.get<Picked>(PICKED).then((kept) => { if (live && kept) setPicked((now) => now ?? kept); }).catch(() => {});
    return () => { live = false; };
  }, [ctx]);
  const pick = useCallback((next: Picked | null) => {
    setPicked(next);
    void ctx.sdk.viewState?.set(PICKED, next).catch(() => {});
  }, [ctx]);
  const has = (p: Picked | null) => !!p && (p.kind === "agent" ? agents : teams).some((row) => row.id === p.id);
  // The one shown: the picked one, else the first there is.
  const shown: Picked | null = has(picked) ? picked : agents[0] ? { kind: "agent", id: agents[0].id } : teams[0] ? { kind: "team", id: teams[0].id } : null;

  // With nothing made yet, the pane offers both; the sidebar only says what there is.
  const loaded = !!listed.data, bare = !shown;
  const faces = useSidebarFaces(agents);
  const model: SidebarModel = useMemo(() => ({
    body: ([["agent", "Agents", "Bot", agents], ["team", "Teams", "Users", teams]] as const).map(([kind, label, icon, rows]) => ({
      type: "section" as const, id: kind, label, loading: !loaded, ...(loaded ? { emptyText: NONE[kind] } : {}),
      actions: bare ? [] : [{ type: "button" as const, id: `new-${kind}`, icon: "Plus", label: kind === "agent" ? "New agent" : "New team" }],
      content: { type: "list" as const, id: `${kind}-list`, selected: shown?.kind === kind ? [shown.id] : [], items: rows.map((row) => ({ id: row.id, label: row.name, ...(kind === "agent" && faces.has(row.id) ? { iconImage: faces.get(row.id)! } : { icon }) })) },
    })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [listed.data, shown?.kind, shown?.id, faces]);
  /** What is done with a new one other than to show it: a team takes it in. */
  const then = useRef<((id: string) => void) | undefined>(undefined);
  const begin = useCallback((kind: Kind, take?: (id: string) => void) => { then.current = take; setName(""); setProblem(null); setMaking(kind); }, []);
  const onAction = useCallback((action: SidebarAction, host: SidebarHostMenuPresenter) => {
    if (action.type === "sectionAction" && (action.id === "new-agent" || action.id === "new-team")) begin(action.id === "new-agent" ? "agent" : "team");
    if (action.type !== "select" && action.type !== "contextMenu") return;
    const kind: Kind | null = action.blockId === "agent-list" ? "agent" : action.blockId === "team-list" ? "team" : null;
    if (!kind || !action.id) return;
    const row: Picked = { kind, id: action.id };
    if (action.type === "select") pick(row);
    else {
      const name = (kind === "agent" ? listed.data?.agents : listed.data?.teams)?.find((r) => r.id === action.id)?.name ?? "";
      host.presentMenu(action.token, [{ label: "Copy context", icon: CopyContextIcon, onAction: () => copy({ ...row, name }) }, { separator: true }, { label: "Delete", icon: Trash2, danger: true, onAction: () => setDeleting(row) }]);
    }
  }, [begin, copy, listed.data, pick]);
  const { hostSidebar } = useSidebarHost({ ctx, model, onAction });

  const make = async () => {
    const kind = making!;
    try {
      const { id } = kind === "agent" ? await calls.addAgent(name.trim()) : await calls.saveTeam(null, { name: name.trim() });
      setMaking(null);
      // The list is read again by itself after a change; the new one shows as soon as it is in it.
      if (then.current) then.current(id); else pick({ kind, id });
    } catch (cause) { setProblem(messageOf(cause)); }
  };
  const remove = async ({ kind, id }: Picked) => {
    setDeleting(null);
    try { await (kind === "agent" ? calls.deleteAgent(id) : calls.deleteTeam(id)); } catch (cause) { setProblem(messageOf(cause)); }
  };
  const doomed = deleting && (deleting.kind === "agent" ? agents : teams).find((row) => row.id === deleting.id);
  const led = deleting?.kind === "agent" ? teams.filter((t) => t.members.includes(deleting.id)).map((t) => t.name) : [];

  const cancel = () => { setMaking(null); setProblem(null); };
  return (
    <div className="comp-agents-app flex h-full min-w-0">
      {!hostSidebar && (
        <nav className="comp-agents-app__list flex w-52 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border/60 p-2" aria-label="Agents and teams">
          {([["agent", agents], ["team", teams]] as const).map(([kind, rows]) => (
            <div key={kind} className="flex flex-col gap-0.5">
              <span className="flex items-center px-2 pt-2 opacity-70">{kind === "agent" ? "Agents" : "Teams"}
                {!bare && <button type="button" className="ml-auto flex size-6 items-center justify-center rounded hover:bg-foreground/10" aria-label={kind === "agent" ? "New agent" : "New team"} onClick={() => begin(kind)}><Plus size={14} /></button>}</span>
              {loaded && !rows.length && <span className="px-2 py-1 opacity-70">{NONE[kind]}</span>}
              {rows.map((row) => (
                <button key={row.id} type="button" aria-current={shown?.kind === kind && shown.id === row.id ? "true" : undefined} data-rp-id={row.id} data-rp-type={kind} data-rp-label={row.name}
                  className={`flex min-w-0 items-center gap-2 rounded px-2 py-1 text-left ${shown?.kind === kind && shown.id === row.id ? "bg-foreground/10" : "hover:bg-foreground/5"}`} onClick={() => pick({ kind, id: row.id })}>
                  {kind === "agent" ? <Face name={row.name} color={(row as AgentRow).color} portrait={(row as AgentRow).portrait} size={20} /> : <Users size={14} className="shrink-0" />}<span className="min-w-0 truncate">{row.name}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
      )}
      <main className="comp-agents-app__pane min-w-0 flex-1">
        {problem && !making && <p className="comp-agents-app__problem px-5 pt-3 wrap-anywhere text-destructive" role="alert">{problem}</p>}
        {shown?.kind === "agent" ? <AgentPage key={shown.id} ctx={ctx} agentId={shown.id} teams={teams} agents={agents} onOpenTeam={(id) => pick({ kind: "team", id })} onDelete={() => setDeleting(shown)} />
          : shown ? <TeamPage key={shown.id} ctx={ctx} teamId={shown.id} agents={agents} onNewAgent={(take) => begin("agent", take)}
              onOpenAgent={(id) => pick({ kind: "agent", id })} onDelete={() => setDeleting(shown)} />
          : loaded && !listed.error ? <Onboarding onNew={(kind) => begin(kind)} onCopy={() => copy({ kind: "all" })} />
          : (
            <div className="comp-agents-app__empty flex h-full items-center justify-center p-6" role="status">
              {listed.error ? <span className="wrap-anywhere">{messageOf(listed.error)}</span> : <span className="opacity-70">Loading…</span>}
            </div>
          )}
      </main>
      <Modal open={making !== null} onClose={cancel} aria-label={making === "team" ? "New team" : "New agent"} maxWidth={420} className="comp-agents-new p-4">
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void make(); }}>
          <span className="font-medium">{making === "team" ? "New team" : "New agent"}</span>
          <Input aria-label="Name" placeholder="Name" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} />
          {problem && <p className="wrap-anywhere text-destructive" role="alert">{problem}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={cancel}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" disabled={!name.trim()}>Create</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={!!doomed} kind={deleting?.kind === "team" ? "agent.delete-team" : "agent.delete-agent"} variant="danger" title={deleting?.kind === "team" ? "Delete this team?" : "Delete this agent?"}
        description={!doomed ? "" : deleting?.kind === "team" ? `"${doomed.name}" and its plans are deleted. Its agents stay.` : `"${doomed.name}" is deleted with its instructions, skills and notes. Its chats stay.${led.length ? ` It is in ${led.join(", ")}.` : ""}`}
        confirmLabel="Delete" onConfirm={() => void remove(deleting!)} onCancel={() => setDeleting(null)} />
    </div>
  );
}
