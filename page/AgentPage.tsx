import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppletQuery, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, ConfirmDialog, Input, Modal, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, Textarea } from "@rightplace/ui";
import { ChevronRight, ImageUp, MessageSquare, Plus, X } from "lucide-react";
import { AGENT_TYPE, ago, api, COLORS, handedAgent, messageOf, newSkill, withPicked, withStored, type Agent, type AgentChat, type Choice, type Skill, type TeamRow } from "./agent.js";
import { portraitOf } from "./portrait.js";
import { useDraft } from "./useDraft.js";

const AGENT_CHAT = "@rightplace/agent-chat";
/** Radix has no empty value: the entry that leaves the choice to the provider. */
const DEFAULT = "-";

/** One agent of the Resource. */
export function AgentPage({ ctx, agentId, teams }: { ctx: AppletCtx; agentId: string; teams: TeamRow[] }) {
  const calls = useMemo(() => api(ctx, agentId), [ctx, agentId]);
  const [problem, setProblem] = useState<string | null>(null);
  const fail = useCallback((cause: unknown) => setProblem(messageOf(cause)), []);
  const stored = useAppletQuery(ctx, calls.get);
  const providers = useAppletQuery(ctx, calls.providers, { enabled: !!ctx.projectId });
  const silos = useAppletQuery(ctx, calls.silos);
  const chats = useAppletQuery(ctx, calls.chats, { enabled: !!ctx.projectId });
  const { shown: agent, change, flush, pending } = useDraft(stored.data, async (changes) => { await calls.save(changes); setProblem(null); }, fail);

  useEffect(() => ctx.viewActivity?.registerExitGuard(async () => {
    if (pending()) await flush();
    return pending() ? { safe: false, reason: "pending-write" as const } : { safe: true };
  }), [ctx, flush, pending]);

  const [skill, setSkill] = useState<{ id?: string; text: string } | null>(null);
  const [deleting, setDeleting] = useState<Skill | null>(null);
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

  return (
    <div className="comp-agent-page h-full overflow-y-auto">
      <div className="comp-agent-page__column mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-6">
        {problem && <p className="comp-agent-page__problem wrap-anywhere text-destructive" role="alert">{problem}</p>}

        <header className="comp-agent-page__head flex items-center gap-3">
          <Grip ctx={ctx} agent={agent} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Input className="comp-agent-page__name font-semibold" aria-label="Name" value={agent.name} maxLength={60}
              onChange={(e) => change({ name: e.target.value })} onBlur={() => void flush()} />
            <div className="comp-agent-page__colors flex flex-wrap items-center gap-1.5" role="group" aria-label="Colour">
              {COLORS.map((color) => (
                <button key={color} type="button" aria-label={color} aria-pressed={color === agent.color}
                  className={`comp-agent-page__color size-5 rounded-md ${color === agent.color ? "outline-2 outline-offset-2 outline-foreground" : ""}`}
                  style={{ background: color }} onClick={() => change({ color }, true)} />
              ))}
              <PortraitButtons has={!!agent.portrait} onPick={setPortrait} />
            </div>
          </div>
        </header>

        <Field label="Role" name="role">{(id) => (
          <Input id={id} value={agent.role ?? ""} maxLength={300} placeholder="One line: what this agent is for"
            onChange={(e) => change({ role: e.target.value })} onBlur={() => void flush()} />)}</Field>

        <Field label="Instructions" name="instructions">{(id) => (
          <Textarea id={id} rows={8} value={agent.instructions} placeholder="How this agent works and talks"
            onChange={(e) => change({ instructions: e.target.value })} onBlur={() => void flush()} />)}</Field>

        <section className="comp-agent-page__runs flex flex-col gap-2">
          <h2 className="font-semibold">Runs on</h2>
          {providers.data && !providers.data.available && <p className="opacity-70">Add Agent Chat to this project to choose a provider.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Choose label="Provider" value={agent.provider} none="Choose a provider" choices={withStored(providers.data?.providers, agent.provider)}
              onChange={(value) => change({ provider: value, model: null, mode: null }, true)} />
            {agent.provider && <>
              <Choose label="Model" value={agent.model} none="The provider's model" choices={withStored(provider?.models, agent.model)} onChange={(model) => change({ model }, true)} />
              <Choose label="Permissions" value={agent.mode} none="The mode you last chose" choices={withStored(provider?.modes, agent.mode)} onChange={(mode) => change({ mode }, true)} />
            </>}
          </div>
          {provider && !provider.models && <p className="opacity-70">Models show here after the first chat with {provider.name}.</p>}
          <label className="comp-agent-page__worktree flex items-center gap-2">
            <Switch checked={agent.worktree} onCheckedChange={(worktree: boolean) => change({ worktree }, true)} />
            <span>Work in its own git worktree, apart from the chat's folder</span>
          </label>
        </section>

        <Part name="skills" title="Skills" count={agent.skills.length} hint={`${agent.name} is told each skill's name and reads it when the work needs it.`}>
          {agent.skills.map((s) => (
            <div key={s.id} className="comp-agent-page__skill flex items-center gap-1" data-rp-id={s.id} data-rp-type="agent.skill" data-rp-label={s.name} data-rp-source={agent.resourceId}>
              <button type="button" className="min-w-0 flex-1 truncate rounded px-2 py-1 text-left hover:bg-foreground/5" onClick={() => setSkill({ id: s.id, text: s.text })}>
                <span className="font-medium">{s.name}</span> <span className="opacity-70">{s.description}</span>
              </button>
              <Remove label={`Delete ${s.name}`} onClick={() => setDeleting(s)} />
            </div>
          ))}
          <Button variant="outline" size="lg" className="self-start" onClick={() => setSkill({ text: newSkill("New skill") })}><Plus />Add skill</Button>
        </Part>

        <Part name="notes" title={`${agent.name}'s notes`} count={agent.notes.length} hint={`Part of the agent, read each time ${agent.name} is called. Only you add to them.`}>
          <Lines lines={agent.notes.map((text, i) => ({ id: `${i}:${text}`, text }))} type="agent.note" source={agent.resourceId}
            onRemove={(i) => run(calls.setNotes(agent.notes.filter((_, at) => at !== i)))} />
          <AddLine label="Add a note" onAdd={(text) => run(calls.setNotes([...agent.notes, text]))} />
        </Part>

        <Part name="device-notes" title="Notes on this computer" count={agent.deviceNotes.length} hint={`What ${agent.name} wrote down in your chats, read as well. They never leave this computer.`}>
          {agent.deviceNotes.map((note) => (
            <div key={note.id} className="comp-agent-page__line flex items-center gap-2 px-2 py-0.5" data-rp-id={note.id} data-rp-type="agent.device-note" data-rp-label={note.text} data-rp-source={agent.resourceId}>
              <span className="min-w-0 flex-1 wrap-anywhere">{note.text}</span>
              {note.chatTitle && <span className="max-w-40 truncate opacity-70" title={note.chatTitle}>{note.chatTitle}</span>}
              <Button variant="ghost" size="sm" title={`Move it into ${agent.name}'s notes`}
                onClick={() => run(calls.setNotes([...agent.notes, note.text]).then(() => calls.deleteNote(note.id)))}>Add to {agent.name}'s notes</Button>
              <Remove label="Delete note" onClick={() => run(calls.deleteNote(note.id))} />
            </div>
          ))}
          {!agent.deviceNotes.length && <p className="px-2 opacity-70">Nothing yet.</p>}
        </Part>

        <Part name="memory" title="Memory" count={agent.silos.length} hint={`The silos of RightPlace's Memory ${agent.name} may search when it is called on this computer. Without one it searches none. This choice stays on this computer.`}>
          {silos.error ? <p className="px-2 wrap-anywhere opacity-70">The silos cannot be listed: {messageOf(silos.error)}</p>
            : silos.data && !silos.data.silos.length && !agent.silos.length ? <p className="px-2 opacity-70">There is no silo yet. Make one in Memory.</p> : null}
          {withPicked(silos.data?.silos, agent.silos).map((silo) => {
            const on = agent.silos.some((s) => s.id === silo.id);
            return (
              <label key={silo.id} className="comp-agent-page__silo flex items-center gap-2 rounded px-2 py-0.5" data-rp-id={silo.id} data-rp-type="memory.silo" data-rp-label={silo.name}>
                <Switch checked={on} aria-label={silo.name} onCheckedChange={(next: boolean) => run(calls.setSilos(next ? [...agent.silos, silo] : agent.silos.filter((s) => s.id !== silo.id)))} />
                <span className="min-w-0 truncate">{silo.name}</span>
                {silo.gone && <span className="shrink-0 opacity-70">not found</span>}
              </label>
            );
          })}
        </Part>

        <Part name="chats" title="Chats on this computer" count={chats.data?.chats.length ?? 0} hint={`Only your own chats. To call ${agent.name}, type @${agent.name} in a chat, or drag its picture onto the message box.`}>
          {chats.data?.chats.map((chat) => (
            <button key={chat.id} type="button" className="comp-agent-page__chat flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-foreground/5"
              data-rp-id={chat.id} data-rp-type="agent-chat.chat" data-rp-label={chat.title} data-rp-source={chat.resourceId} onClick={() => openChat(chat)}>
              <MessageSquare size={14} className="shrink-0 opacity-70" />
              <span className="min-w-0 truncate">{chat.title || "Chat"}</span>
              {chat.parentTitle && <span className="min-w-0 truncate opacity-70">in {chat.parentTitle}</span>}
              <span className="ml-auto shrink-0 opacity-70">{ago(chat.lastUsedAt)}</span>
            </button>
          ))}
        </Part>

        {inTeams.length > 0 && <p className="comp-agent-page__teams border-t border-border/60 pt-4"><span className="font-semibold">In teams</span> <span className="opacity-70">{inTeams.map((t) => `${t.name}${t.leader === agentId ? " (leads)" : ""}`).join(", ")}</span></p>}
      </div>

      <Modal open={skill !== null} onClose={() => setSkill(null)} aria-label="Skill" maxWidth={640} className="comp-agent-skill p-4">
        <form className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault();
          if (!skill) return;
          const name = /^name:\s*(.+)$/m.exec(skill.text)?.[1]?.trim() || "Skill";
          run(calls.saveSkill(skill.id ? { id: skill.id, text: skill.text } : { name, text: skill.text }).then(() => setSkill(null)));
        }}>
          <span className="font-medium">{skill?.id ? "Edit skill" : "New skill"}</span>
          <Textarea className="comp-agent-skill__text" rows={16} aria-label="Skill text" value={skill?.text ?? ""} onChange={(e) => setSkill((prev) => prev && { ...prev, text: e.target.value })} />
          {problem && <p className="wrap-anywhere text-destructive" role="alert">{problem}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="lg" className="flex-1" onClick={() => setSkill(null)}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" disabled={!skill?.text.trim()}>Save</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={deleting !== null} kind="agent.delete-skill" variant="danger" title="Delete this skill?"
        description={deleting ? `"${deleting.name}" is deleted from ${agent.name}.` : ""} confirmLabel="Delete"
        onConfirm={() => { const id = deleting!.id; setDeleting(null); run(calls.deleteSkill(id)); }} onCancel={() => setDeleting(null)} />
    </div>
  );
}

/** The agent's picture, which can be dragged onto another Applet as the agent (`@rightplace/agent:agent`). */
function Grip({ ctx, agent }: { ctx: AppletCtx; agent: Agent }) {
  const ref = useRef<HTMLSpanElement>(null);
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
    <span ref={ref} className={`comp-agent-grip shrink-0 ${source ? "cursor-grab" : ""}`} data-rp-data={JSON.stringify([AGENT_TYPE])}
      data-rp-id={agent.id} data-rp-type="agent" data-rp-label={agent.name} title={source ? `Drag onto a chat to call ${agent.name}` : undefined}>
      <Face name={agent.name} color={agent.color} portrait={agent.portrait} />
    </span>
  );
}

/** Uploads a picture as the portrait, or takes it away. */
function PortraitButtons({ has, onPick }: { has: boolean; onPick: (file: File | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="comp-agent-page__portrait ml-auto flex items-center gap-1">
      <input ref={input} type="file" hidden accept="image/*" className="comp-agent-page__portrait-file" aria-label="Portrait file"
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPick(file); }} />
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}><ImageUp />{has ? "Change portrait" : "Upload portrait"}</Button>
      {has && <Remove label="Remove portrait" onClick={() => onPick(null)} />}
    </span>
  );
}

export function Face({ name, color, portrait, size = 64 }: { name: string; color: string; portrait: string | null; size?: number }) {
  const box = { width: size, height: size, borderRadius: Math.round(size / 5) };
  if (portrait) return <img className="comp-agent-face comp-agent-face--portrait shrink-0 object-cover" src={portrait} alt="" draggable={false} style={box} />;
  return <span className="comp-agent-face flex shrink-0 items-center justify-center font-semibold text-white" style={{ ...box, background: color, fontSize: Math.round(size * 0.5), lineHeight: 1 }} aria-hidden>
    {[...name.trim()][0]?.toUpperCase() ?? "?"}
  </span>;
}

function Field({ label, name, children }: { label: string; name: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className={`comp-agent-page__field comp-agent-page__field--${name} flex flex-col gap-1.5`}><label htmlFor={id} className="font-semibold">{label}</label>{children(id)}</div>;
}

/** A part of the page that folds. */
function Part({ name, title, count, hint, children }: { name: string; title: string; count: number; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`comp-agent-page__part comp-agent-page__part--${name} border-t border-border/60 pt-4`}>
      <button type="button" className="flex w-full items-center gap-1.5 text-left font-semibold" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronRight size={14} className={`shrink-0 opacity-70 ${open ? "rotate-90" : ""}`} />
        <span className="min-w-0 truncate">{title}</span><span className="font-normal opacity-70">{count || ""}</span>
      </button>
      {open && <div className="mt-1 flex flex-col gap-1.5 pl-5"><p className="opacity-70">{hint}</p>{children}</div>}
    </section>
  );
}

function Choose({ label, value, none, choices, onChange }: { label: string; value: string | null; none: string; choices: Choice[]; onChange: (value: string | null) => void }) {
  return (
    <Select value={value ?? DEFAULT} onValueChange={(next: string) => onChange(next === DEFAULT ? null : next)}>
      <SelectTrigger className="comp-agent-page__choose max-w-64" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={DEFAULT}>{none}</SelectItem>
        {choices.map((choice) => <SelectItem key={choice.id} value={choice.id}>{choice.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="comp-agent-page__remove flex size-6 shrink-0 items-center justify-center rounded opacity-70 hover:bg-foreground/10 hover:opacity-100" aria-label={label} title={label} onClick={onClick}><X size={13} /></button>;
}

function Lines({ lines, type, source, onRemove }: { lines: { id: string; text: string }[]; type: string; source: string; onRemove: (index: number) => void }) {
  return <>{lines.map((line, i) => (
    <div key={line.id} className="comp-agent-page__line flex items-center gap-2 px-2 py-0.5" data-rp-id={line.id} data-rp-type={type} data-rp-label={line.text} data-rp-source={source}>
      <span className="min-w-0 flex-1 wrap-anywhere">{line.text}</span><Remove label="Remove" onClick={() => onRemove(i)} />
    </div>
  ))}</>;
}

function AddLine({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form className="comp-agent-page__add flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText(""); } }}>
      <Input className="flex-1" aria-label={label} placeholder={label} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant="outline" size="lg" disabled={!text.trim()}>Add</Button>
    </form>
  );
}
