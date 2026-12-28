/** What the agent page and the team page share: their head's actions, sections, and small menus. */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@rightplace/ui";
import { Ellipsis, Info, Plus, Trash2 } from "lucide-react";
import { CopyContextIcon } from "./CopyContextIcon.js";
import { useCopyContext, type Row } from "./copyContext.js";

export const ICON_BUTTON = "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 outline-none hover:bg-foreground/10 hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Copy context, and what else is done with the whole of it. */
export function Actions({ ctx, row, deleteLabel, onDelete }: { ctx: AppletCtx; row: Row; deleteLabel: string; onDelete: () => void }) {
  const copy = useCopyContext(ctx);
  return (
    <div className="comp-agent-actions flex items-center gap-1">
      <button type="button" className={`comp-copy-context ${ICON_BUTTON}`} aria-label="Copy context" title="Copy context" onClick={() => copy(row)}><CopyContextIcon /></button>
      <More label="More" items={[{ label: "Copy context", icon: <CopyContextIcon />, onSelect: () => copy(row) }, { label: deleteLabel, icon: <Trash2 />, onSelect: onDelete }]} />
    </div>
  );
}

export interface MenuEntry { label: string; icon?: ReactNode; onSelect: () => void }

export function More({ label, items }: { label: string; items: MenuEntry[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className={`comp-agent-more ${ICON_BUTTON}`} aria-label={label} title={label}><Ellipsis size={16} /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => <DropdownMenuItem key={item.label} onSelect={item.onSelect}>{item.icon}{item.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A heading, what it is about on request, and its "add". */
export function Head({ title, about, add, onAdd, fold }: { title: string; about?: string; add?: string; onAdd?: () => void; fold?: { open: boolean; icon: ReactNode; toggle: () => void } }) {
  return (
    <div className="comp-agent-section__head flex min-h-7 items-center gap-1">
      {fold ? (
        <h2><button type="button" className="flex cursor-pointer items-center gap-1 rounded opacity-70 hover:opacity-100" aria-expanded={fold.open} onClick={fold.toggle}>{title}{fold.icon}</button></h2>
      ) : <h2 className="opacity-70">{title}</h2>}
      {about && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" className={ICON_BUTTON} aria-label={`About ${title.toLowerCase()}`}><Info size={14} /></button></DropdownMenuTrigger>
          <DropdownMenuContent className="max-w-72 px-3 py-2">{about}</DropdownMenuContent>
        </DropdownMenu>
      )}
      {add && <button type="button" className={`ml-auto ${ICON_BUTTON}`} aria-label={add} title={add} onClick={onAdd}><Plus size={16} /></button>}
    </div>
  );
}

/** Text that is simply text until it is clicked. */
export const PLAIN = "border-transparent bg-transparent shadow-none hover:bg-foreground/5 focus-visible:bg-transparent dark:bg-transparent";

/** A textarea as high as its text. */
export function useAutoHeight(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; } }, [value]);
  return ref;
}
