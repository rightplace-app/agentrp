/** What the agent page and the team page share: their head's actions, sections, and small menus. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Textarea } from "@rightplace/ui";
import { Ellipsis, Info, Plus, Trash2 } from "lucide-react";
import { CopyContextIcon } from "./CopyContextIcon.js";
import { useCopyContext, type Row } from "./copyContext.js";

export const ICON_BUTTON = "flex size-[28px] shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground/70 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Copy context, and what else is done with the whole of it. */
export function Actions({ ctx, row, deleteLabel, onDelete }: { ctx: AppletCtx; row: Row; deleteLabel: string; onDelete: () => void }) {
  const copy = useCopyContext(ctx);
  return (
    <div className="comp-agent-actions flex items-center gap-[4px]">
      <button type="button" className={`comp-copy-context ${ICON_BUTTON}`} aria-label="Copy context" title="Copy context" onClick={() => copy(row)}><CopyContextIcon size={18} /></button>
      <More label="More" items={[{ label: "Copy context", icon: <CopyContextIcon />, onSelect: () => copy(row) }, { label: deleteLabel, icon: <Trash2 />, onSelect: onDelete }]} />
    </div>
  );
}

export interface MenuEntry { label: string; icon?: ReactNode; onSelect: () => void }

export function More({ label, items }: { label: string; items: MenuEntry[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className={`comp-agent-more ${ICON_BUTTON}`} aria-label={label} title={label}><Ellipsis size={18} /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => <DropdownMenuItem key={item.label} onSelect={item.onSelect}>{item.icon}{item.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A heading, what it is about on request, and its "add". */
export function Head({ title, about, add, onAdd, fold }: { title: string; about?: string; add?: string; onAdd?: () => void; fold?: { open: boolean; icon: ReactNode; toggle: () => void } }) {
  return (
    <div className="comp-agent-section__head group/head -mb-px flex min-h-[28px] items-center gap-[4px]">
      {fold ? (
        <h2 className="text-base"><button type="button" className="flex cursor-pointer items-center rounded opacity-70 outline-none hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-expanded={fold.open} onClick={fold.toggle}>{title}</button></h2>
      ) : <h2 className="text-base opacity-70">{title}</h2>}
      {about && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" className={ICON_BUTTON} aria-label={`About ${title.toLowerCase()}`}><Info size={14} /></button></DropdownMenuTrigger>
          <DropdownMenuContent className="max-w-72 px-3 py-2">{about}</DropdownMenuContent>
        </DropdownMenu>
      )}
      {/* A part that is open shows that it folds only when the pointer or the focus is at its head. */}
      {fold && <button type="button" tabIndex={-1} aria-hidden className={`${ICON_BUTTON} ${fold.open ? "invisible group-focus-within/head:visible group-hover/head:visible" : ""}`} onClick={fold.toggle}>{fold.icon}</button>}
      {add && <button type="button" className={`-mr-[6px] ml-auto ${ICON_BUTTON}`} aria-label={add} title={add} onClick={onAdd}><Plus size={16} /></button>}
    </div>
  );
}

/** The page's width, and its edge by the width of the pane, not of the window. */
export const COLUMN = "mx-auto flex w-full max-w-[1000px] flex-col px-[40px] pt-[44px] pb-[72px] @max-[760px]:px-[24px] @max-[760px]:pt-[28px] @max-[760px]:pb-[56px] @max-[520px]:px-[16px] @max-[520px]:pt-[22px] @max-[520px]:pb-[48px]";
export const HEAD = "flex items-center gap-[20px] @max-[520px]:flex-wrap @max-[520px]:gap-[14px]";
export const COLS = "mt-[40px] flex gap-[64px] @max-[760px]:mt-[28px] @max-[760px]:flex-col @max-[760px]:gap-[32px]";
export const ASIDE = "flex w-[248px] shrink-0 flex-col gap-[22px] @max-[760px]:w-full";
/** The name of what the page is about. */
export const TITLE = "text-[2em] leading-[1.25] font-medium tracking-tight";

/** Text that is simply text until it is clicked. */
export const PLAIN = "border-transparent bg-transparent shadow-none placeholder:text-foreground/70 hover:bg-foreground/5 focus-visible:bg-transparent dark:bg-transparent";

/** A textarea as high as its text, also when its width changes. */
export function useAutoHeight(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [el, setEl] = useState<HTMLTextAreaElement | null>(null);
  const fit = (area: HTMLTextAreaElement) => { area.style.height = "auto"; area.style.height = `${area.scrollHeight + 2}px`; };
  // The area may come later than the hook: a page shows its text once it is read.
  useLayoutEffect(() => { setEl(ref.current); });
  useLayoutEffect(() => { if (el) fit(el); }, [el, value]);
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.offsetWidth;
    const watch = new ResizeObserver(() => { if (el.offsetWidth !== width) { width = el.offsetWidth; fit(el); } });
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return ref;
}

/** One line of text to change in place. A long one wraps instead of being cut; Enter is done with it, as a click elsewhere is. */
export function Line({ label, value, onChange, onDone, maxLength, placeholder, className }: { label: string; value: string; onChange: (value: string) => void; onDone?: () => void; maxLength: number; placeholder?: string; className: string }) {
  const ref = useAutoHeight(value);
  return (
    <Textarea ref={ref} rows={1} aria-label={label} value={value} maxLength={maxLength} placeholder={placeholder}
      className={`-ml-[9px] block w-[calc(100%+18px)] resize-none overflow-hidden px-[8px] py-0 ${PLAIN} ${className}`}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, " "))} onBlur={onDone}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}
