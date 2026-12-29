import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@rightplace/ui";
import { ChevronRight, ImageUp, Laptop, MessageSquare, Plus, X } from "lucide-react";
import { AGENT_TYPE, ago, api, COLORS, handedAgent, messageOf, newSkill, withStored, type Agent, type AgentChat, type AgentRow, type Changes, type Choice, type Skill, type TeamRow } from "./agent.js";
import { Face, Faces } from "./Face.js";
import { Actions, ASIDE, COLS, COLUMN, HEAD, Head, ICON_BUTTON, Line, More, PLAIN, TITLE, useAutoHeight } from "./parts.js";
import { ProviderMark } from "./providerMarks.js";
import { portraitOf } from "./portrait.js";
import { startChat } from "./startChat.js";
import { useDraft } from "./useDraft.js";

const AGENT_CHAT = "@rightplace/agent-chat";
/** Radix has no empty value: the entry that leaves the choice to the provider. */
const DEFAULT = "-";

/** One agent of the Resource. */
export function AgentPage({ ctx, agentId, teams, agents, onOpenTeam, onDelete }: {
  ctx: AppletCtx; agentId: string; teams: TeamRow[]; agents: AgentRow[]; onOpenTeam: (teamId: string) => void; onDelete: () => void;
}) {
  const calls = useMemo(() => api(ctx, agentId), [ctx, agentId]);
  const [problem, setProblem] = useState<string | null>(null);
  const fail = useCallback((cause: unknown) => setProblem(messageOf(cause)), []);
  const stored = useAppletQuery(ctx, calls.get);
  const providers = useAppletQuery(ctx, calls.providers, { enabled: !!ctx.projectId });
  const chats = useAppletQuery(ctx, calls.chats, { enabled: !!ctx.projectId });
  const collected = useAppletQuery(ctx, calls.collected).data?.items ?? [];
  // Without an answer, as from an older RightPlace, the page says nothing of them.
  const instances = useAppletQuery(ctx, calls.instances);
  const { shown: agent, change, flush, pending } = useDraft(stored.data, async (changes: Changes) => { await calls.save(changes); setProblem(null); }, fail);
  const instructions = useAutoHeight(agent?.instructions ?? "");

  useEffect(() => ctx.viewActivity?.registerExitGuard(async () => {
    if (pending()) await flush();
    return pending() ? { safe: false, reason: "pending-write" as const } : { safe: true };
  }), [ctx, flush, pending]);

  /** The text being written in a dialog: a skill, or a new note. */
  const [writing, setWriting] = useState<{ kind: "skill"; id?: string; title: string; text: string } | { kind: "note"; text: string } | null>(null);
  const [deleting, setDeleting] = useState<Skill | null>(null);
  /** The collected notes that "Delete all" asks about. */
  const [emptying, setEmptying] = useState<string[] | null>(null);
  const [picking, setPicking] = useState(false);
  const run = (work: Promise<unknown>) => { setProblem(null); void work.catch(fail); };

  if (!agent) {
    return <div className="comp-agent-page comp-agent-page--empty flex h-full items-center justify-center p-6 opacity-70" role="status">
      {stored.error ? messageOf(stored.error) : "Loading…"}
    </div>;
  }
  const setPortrait = (file: File | null) => run((async () => { await calls.setPortrait(file && await portraitOf(file)); })());
  const inTeams = teams.filter((t) => t.members.includes(agentId));
  const provider = providers.data?.providers.find((p) => p.id === agent.provider);
  const openChat = (chat: AgentChat) => run(
    ctx.sdk.workspaces?.openResource?.({ resourceId: chat.resourceId, appletId: AGENT_CHAT, seed: { chatId: chat.id } }) as Promise<unknown> ?? Promise.reject(new Error("This RightPlace cannot open the chat from here.")));
  const noteCount = agent.notes.length + agent.deviceNotes.length;
  const save = () => {
    if (!writing) return;
    const text = writing.text.trim();
    const work = writing.kind === "note" ? calls.setNotes([...agent.notes, text])
      : calls.saveSkill(writing.id ? { id: writing.id, text: writing.text } : { name: /^name:\s*(.+)$/m.exec(writing.text)?.[1]?.trim() || "Skill", text: writing.text });
    run(work.then(() => setWriting(null)));
  };

  return (
    <div className="comp-agent-page h-full">
      {/* The dialogs are beside the container, not in it: WebKit would place them in it. */}
      <div className="comp-agent-page__scroll @container h-full overflow-y-auto"><div className={`comp-agent-page__column ${COLUMN}`}>
        {problem && <p className="comp-agent-page__problem mb-4 wrap-anywhere text-destructive" role="alert">{problem}</p>}

        <header className={`comp-agent-page__head ${HEAD}`}>
          <Look ctx={ctx} agent={agent} mark={agent.provider ? provider?.icon ?? agent.provider : null} onColor={(color) => change({ color }, true)} onPick={setPortrait} />
          <div className="flex min-w-0 flex-1 flex-col gap-[2px] @max-[520px]:basis-[55%]">
            <Line label="Name" className={`comp-agent-page__name ${TITLE}`} value={agent.name} maxLength={60} onChange={(name) => change({ name })} onDone={() => void flush()} />
            <Line label="Role" className="comp-agent-page__role text-foreground/70 focus-visible:text-foreground" value={agent.role ?? ""} maxLength={300} placeholder="What is this agent for?" onChange={(role) => change({ role })} onDone={() => void flush()} />
          </div>
          <div className="flex shrink-0 items-center gap-[10px]">
            <Actions ctx={ctx} row={{ kind: "agent", id: agentId, name: agent.name }} deleteLabel="Delete agent" onDelete={onDelete} />
            {/* What was just typed on this page counts for the chat. */}
            {agent.provider && <Button size="lg" className="comp-agent-page__chat" onClick={() => run(flush().then(() => startChat(ctx, agentId)))}><MessageSquare size={15} />Start a chat</Button>}
            {!agent.provider && providers.data?.available && <Button size="lg" onClick={() => setPicking(true)}>Choose a provider</Button>}
          </div>
        </header>

        <div className={`comp-agent-page__cols ${COLS}`}>
          <div className="comp-agent-page__main flex min-w-0 flex-1 flex-col gap-[36px]">
            <section className="comp-agent-page__instructions flex flex-col gap-[2px]">
              <Head title="Instructions" />
              <Textarea ref={instructions} rows={4} aria-label="Instructions" value={agent.instructions} placeholder={`How should ${agent.name} work? Write it as you would tell a colleague.`}
                className={`-ml-[9px] w-[calc(100%+18px)] max-w-[70ch] resize-none overflow-hidden px-[8px] py-[3px] leading-[1.7] ${PLAIN}`}
                onChange={(e) => change({ instructions: e.target.value })} onBlur={() => void flush()} />
            </section>

            {agent.skills.length > 0 && (
              <Part name="skills" title="Skills" about={`${agent.name} knows the name of each skill and reads it when the work needs it.`} add="Add a skill" onAdd={() => setWriting({ kind: "skill", title: "New skill", text: newSkill("New skill") })}>
                {agent.skills.map((s) => (
                  <Row key={s.id} className="comp-agent-page__skill" data-rp-id={s.id} data-rp-type="agent.skill" data-rp-label={s.name} data-rp-source={agent.resourceId}>
                    <button type="button" className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-[12px] py-[3px] text-left hover:underline hover:underline-offset-4" onClick={() => setWriting({ kind: "skill", id: s.id, title: s.name, text: s.text })}>
                      <span className="shrink-0 font-medium">{s.name}</span><span className="min-w-0 truncate opacity-70 @max-[520px]:hidden">{s.description}</span>
                    </button>
                    <More label={`More for ${s.name}`} items={[{ label: "Delete", onSelect: () => setDeleting(s) }]} />
                  </Row>
                ))}
              </Part>
            )}

            {noteCount > 0 && (
              <Part name="notes" title="Notes" about={`Read every time ${agent.name} is called.`} add="Add a note" onAdd={() => setWriting({ kind: "note", text: "" })}>
                {agent.notes.map((text, i) => (
                  <Row key={`${i}:${text}`} className="comp-agent-page__line" data-rp-id={`${i}:${text}`} data-rp-type="agent.note" data-rp-label={text} data-rp-source={agent.resourceId}>
                    <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
                    <More label="More for this note" items={[{ label: "Delete", onSelect: () => run(calls.setNotes(agent.notes.filter((_, at) => at !== i))) }]} />
                  </Row>
                ))}
                {agent.deviceNotes.map((note) => (
                  <Row key={note.id} className="comp-agent-page__line comp-agent-page__line--device" data-rp-id={note.id} data-rp-type="agent.device-note" data-rp-label={note.text} data-rp-source={agent.resourceId}>
                    <span className="min-w-0 flex-1 wrap-anywhere">{note.text}</span>
                    <DeviceMark agent={agent.name} chat={note.chatTitle} />
                    <More label="More for this note" items={[
                      { label: `Add to ${agent.name}'s notes`, onSelect: () => run(calls.setNotes([...agent.notes, note.text]).then(() => calls.deleteNote(note.id))) },
                      { label: "Delete", onSelect: () => run(calls.deleteNote(note.id)) },
                    ]} />
                  </Row>
                ))}
              </Part>
            )}

            {collected.length > 0 && (
              <Part name="collected" title="Collected" about={`What chats in other programs put forward for ${agent.name}. ${agent.name} reads none of it until you add it.`}>
                {collected.map((line) => (
                  <Row key={line.id} className="comp-agent-page__collected" data-rp-id={line.id} data-rp-type="agent.collected" data-rp-label={line.text} data-rp-source={agent.resourceId}>
                    <span className="min-w-0 flex-1 wrap-anywhere">{line.text}</span>
                    {line.chatTitle && <span className="max-w-[40%] shrink-0 truncate opacity-70 @max-[520px]:hidden">{line.chatTitle}</span>}
                    <More label="More for this collected note" items={[
                      { label: `Add to ${agent.name}'s notes`, onSelect: () => run(calls.ingest([line.id])) },
                      { label: "Delete", onSelect: () => run(calls.deleteCollected([line.id])) },
                    ]} />
                  </Row>
                ))}
                <div className="comp-agent-page__collected-all flex flex-wrap gap-2 pt-[10px]">
                  <Button variant="outline" size="lg" onClick={() => run(calls.ingest(collected.map((line) => line.id)))}>Add all to {agent.name}'s notes</Button>
                  <Button variant="ghost" size="lg" onClick={() => setEmptying(collected.map((line) => line.id))}>Delete all</Button>
                </div>
              </Part>
            )}

            {(!agent.skills.length || !noteCount) && (
              <div className="comp-agent-page__adds flex flex-wrap gap-2">
                {!agent.skills.length && <Button variant="outline" size="lg" onClick={() => setWriting({ kind: "skill", title: "New skill", text: newSkill("New skill") })}><Plus />Add a skill</Button>}
                {!noteCount && <Button variant="outline" size="lg" onClick={() => setWriting({ kind: "note", text: "" })}><Plus />Add a note</Button>}
              </div>
            )}

            {!!chats.data?.chats.length && (
              <Part name="chats" title="Chats" about={`Only your own chats, on this computer. To call ${agent.name}, type @${agent.name} in a chat, or drag its picture onto the message box.`}>
                {chats.data.chats.map((chat) => (
                  <button key={chat.id} type="button" className="comp-agent-page__chat flex min-h-[42px] w-full cursor-pointer items-center gap-[12px] border-b border-border py-[8px] text-left hover:bg-foreground/5"
                    data-rp-id={chat.id} data-rp-type="agent-chat.chat" data-rp-label={chat.title} data-rp-source={chat.resourceId} onClick={() => openChat(chat)}>
                    <span className="min-w-0 flex-1 truncate">{chat.title || "Chat"}</span>
                    {chat.parentTitle && <span className="min-w-0 truncate opacity-70 @max-[520px]:hidden">in {chat.parentTitle}</span>}
                    <span className="shrink-0 opacity-70">{ago(chat.lastUsedAt)}</span>
                  </button>
                ))}
              </Part>
            )}

            {instances.data?.available && instances.data.instances.length > 0 && (
              <Part name="instances" title="In other programs" about={`Chats outside RightPlace that took on ${agent.name} with inherit, on all your computers.`}>
                {instances.data.instances.map((chat) => (
                  <Row key={chat.connectionId} className="comp-agent-page__instance" data-rp-id={chat.connectionId} data-rp-type="agent.instance" data-rp-label={chat.name || "Chat"} data-rp-source={agent.resourceId}>
                    <span className="min-w-0 flex-1 truncate">{chat.name || "Chat"}</span>
                    {chat.product && <span className="shrink-0 opacity-70 @max-[520px]:hidden">{chat.product}</span>}
                    {!chat.here && chat.computer && <span className="min-w-0 truncate opacity-70">on {chat.computer}</span>}
                    {chat.lastSeenAt != null && <span className="shrink-0 opacity-70">{ago(chat.lastSeenAt * 1000)}</span>}
                  </Row>
                ))}
              </Part>
            )}
          </div>

          <aside className={`comp-agent-page__aside @max-[760px]:order-first ${ASIDE}`}>
            <dl className="comp-agent-page__facts flex flex-col gap-[10px]">
              {providers.data && !providers.data.available && <p className="opacity-70">Add Agent Chat to this project to choose a provider.</p>}
              <Fact name="Provider">
                <Choose label="Provider" value={agent.provider} none="Not chosen" open={picking} onOpenChange={setPicking}
                  choices={withStored(providers.data?.providers, agent.provider)} mark={(c) => <ProviderMark icon={providers.data?.providers.find((p) => p.id === c.id)?.icon ?? c.id} size={16} />}
                  onChange={(value) => change({ provider: value, model: null, mode: null }, true)} />
              </Fact>
              {agent.provider && <>
                <Fact name="Model"><Choose label="Model" value={agent.model} none="The provider's own" choices={withStored(provider?.models, agent.model)} onChange={(model) => change({ model }, true)} /></Fact>
                <Fact name="Permission"><Choose label="Permissions" value={agent.mode} none="As you last chose" choices={withStored(provider?.modes, agent.mode)} onChange={(mode) => change({ mode }, true)} /></Fact>
                <Fact name="Works in">
                  <Choose label="Works in" value={agent.worktree ? "worktree" : null} none="The chat's folder" choices={[{ id: "worktree", name: "Its own worktree" }]} onChange={(v) => change({ worktree: v === "worktree" }, true)} />
                </Fact>
              </>}
              {provider && !provider.models && <p className="opacity-70">Models show here after the first chat with {provider.name}.</p>}
            </dl>
            {inTeams.length > 0 && (
              <section className="comp-agent-page__teams flex flex-col gap-[4px] border-t border-border pt-[22px]">
                <Head title="Teams" />
                {inTeams.map((t) => (
                  <button key={t.id} type="button" className="comp-agent-page__team -mx-[8px] flex cursor-pointer items-center gap-[11px] rounded-lg px-[8px] py-[6px] text-left hover:bg-foreground/5"
                    data-rp-id={t.id} data-rp-type="team" data-rp-label={t.name} data-rp-source={agent.resourceId} onClick={() => onOpenTeam(t.id)}>
                    <Faces agents={t.members.slice(0, 4).map((id) => agents.find((a) => a.id === id))} size={24} />
                    <span className="min-w-0 truncate">{t.name}</span>
                    {t.leader === agentId && <span className="shrink-0 opacity-70">leads</span>}
                  </button>
                ))}
              </section>
            )}
          </aside>
        </div>
      </div></div>

      <Modal open={writing !== null} onClose={() => setWriting(null)} aria-label={writing?.kind === "note" ? "New note" : "Skill"} maxWidth={640} className="comp-agent-skill p-4">
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <span className="font-medium">{writing?.kind === "note" ? "New note" : writing?.title}</span>
          <Textarea className="comp-agent-skill__text" rows={writing?.kind === "note" ? 4 : 16} maxLength={writing?.kind === "note" ? 1000 : undefined} aria-label={writing?.kind === "note" ? "Note text" : "Skill text"} value={writing?.text ?? ""} autoFocus
            onChange={(e) => setWriting((prev) => prev && { ...prev, text: e.target.value })} />
          {problem && <p className="wrap-anywhere text-destructive" role="alert">{problem}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => setWriting(null)}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" disabled={!writing?.text.trim()}>Save</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={deleting !== null} kind="agent.delete-skill" variant="danger" title="Delete this skill?"
        description={deleting ? `"${deleting.name}" is deleted from ${agent.name}.` : ""} confirmLabel="Delete"
        onConfirm={() => { const id = deleting!.id; setDeleting(null); run(calls.deleteSkill(id)); }} onCancel={() => setDeleting(null)} />
      <ConfirmDialog open={emptying !== null} kind="agent.delete-collected" variant="danger" title={emptying?.length === 1 ? "Delete this collected note?" : `Delete all ${emptying?.length} collected notes?`}
        description={`${agent.name} never read ${emptying?.length === 1 ? "it" : "them"}.`} confirmLabel="Delete"
        onConfirm={() => { const ids = emptying!; setEmptying(null); run(calls.deleteCollected(ids)); }} onCancel={() => setEmptying(null)} />
    </div>
  );
}

/**
 * The agent's picture: its colour and portrait are chosen from it, and it can be
 * dragged onto another Applet as the agent (`@rightplace/agent:agent`).
 */
function Look({ ctx, agent, mark, onColor, onPick }: { ctx: AppletCtx; agent: Agent; mark: string | null; onColor: (color: string) => void; onPick: (file: File | null) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const latest = useRef(agent);
  latest.current = agent;
  const source = ctx.sdk.dataTypes?.source;
  useEffect(() => {
    const el = ref.current;
    if (!el || !source) return;
    try {
      return source(el, { label: () => latest.current.name, get: (wants) => handedAgent(latest.current, wants) });
    } catch {
      return; // "Hand over items" is not allowed for Agents: the picture is only a picture.
    }
  }, [source]);
  return (
    <span ref={ref} className={`comp-agent-grip relative shrink-0 ${source ? "cursor-grab" : ""}`} data-rp-data={JSON.stringify([AGENT_TYPE])}
      data-rp-id={agent.id} data-rp-type="agent" data-rp-label={agent.name} title={source ? `Drag onto a chat to call ${agent.name}` : undefined}>
      {/* The menu opens on a click, not on the press that starts a drag. */}
      <button type="button" className="comp-agent-page__look cursor-pointer rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Change picture or colour" aria-haspopup="menu" onClick={() => setOpen(true)}>
        <Face name={agent.name} color={agent.color} portrait={agent.portrait} size={72} mark={mark} />
      </button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild><span className="absolute bottom-0 left-0 size-0" aria-hidden /></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="comp-agent-page__look-menu">
          <div className="comp-agent-page__colors flex gap-[8px] px-[9px] py-[8px]" role="group" aria-label="Colour">
            {COLORS.map((color) => (
              <DropdownMenuItem key={color} aria-label={color} aria-pressed={color === agent.color} onSelect={() => onColor(color)}
                className={`comp-agent-page__color size-[22px] cursor-pointer rounded-full p-0 ${color === agent.color ? "ring-2 ring-foreground ring-offset-2 ring-offset-popover" : ""}`}
                style={{ background: color }} />
            ))}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => input.current?.click()}><ImageUp />{agent.portrait ? "Change portrait" : "Upload portrait"}</DropdownMenuItem>
          {!!agent.portrait && <DropdownMenuItem onSelect={() => onPick(null)}><X />Remove portrait</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <input ref={input} type="file" hidden accept="image/*" className="comp-agent-page__portrait-file" aria-label="Portrait file"
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPick(file); }} />
    </span>
  );
}

function DeviceMark({ agent, chat }: { agent: string; chat: string | null }) {
  const text = `${agent} wrote this${chat ? ` in "${chat}"` : ""}. It stays on this computer until you add it to the agent.`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className={`comp-agent-page__device ${ICON_BUTTON}`} aria-label="Only on this computer" title={text}><Laptop size={16} /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72 px-3 py-2">{text}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A part of the page: it folds, and says what it is on request. */
function Part({ name, title, about, add, onAdd, children }: { name: string; title: string; about: string; add?: string; onAdd?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`comp-agent-page__part comp-agent-page__part--${name} flex flex-col gap-[6px]`}>
      <Head title={title} about={about} add={add} onAdd={onAdd} fold={{ open, toggle: () => setOpen((v) => !v), icon: <ChevronRight size={14} className={open ? "rotate-90" : ""} /> }} />
      {open && <div className="border-t border-border">{children}</div>}
    </section>
  );
}

function Row({ className, children, ...anchors }: { className: string; children: ReactNode; "data-rp-id": string; "data-rp-type": string; "data-rp-label": string; "data-rp-source": string }) {
  return <div className={`${className} flex min-h-[42px] items-center gap-[12px] border-b border-border py-[6px]`} {...anchors}>{children}</div>;
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div className="comp-agent-page__fact grid min-h-[26px] grid-cols-[86px_minmax(0,1fr)] items-center gap-[10px]"><dt className="opacity-70">{name}</dt><dd className="min-w-0">{children}</dd></div>;
}

function Choose({ label, value, none, choices, mark, open, onOpenChange, onChange }: {
  label: string; value: string | null; none: string; choices: Choice[]; mark?: (choice: Choice) => ReactNode;
  open?: boolean; onOpenChange?: (open: boolean) => void; onChange: (value: string | null) => void;
}) {
  return (
    <Select value={value ?? DEFAULT} open={open} onOpenChange={onOpenChange} onValueChange={(next: string) => onChange(next === DEFAULT ? null : next)}>
      <SelectTrigger className={`comp-agent-page__choose -ml-[8px] h-[26px] w-auto max-w-[calc(100%+16px)] gap-[7px] px-[7px] py-0 [&>span]:line-clamp-none [&>span]:min-w-0 ${PLAIN}`} aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={DEFAULT} textValue={none}><span className={`block truncate ${mark ? "opacity-70" : ""}`}>{none}</span></SelectItem>
        {choices.map((choice) => <SelectItem key={choice.id} value={choice.id} textValue={choice.name}><span className="flex min-w-0 items-center gap-[8px]">{mark?.(choice)}<span className="truncate">{choice.name}</span></span></SelectItem>)}
      </SelectContent>
    </Select>
  );
}
