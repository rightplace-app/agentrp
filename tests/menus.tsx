/** RightPlace's dropdown menu, standing in: an opened Radix menu brings a second React into the test. */
import { createContext, useContext, useState, type ReactElement, type ReactNode } from "react";
import { cloneElement } from "react";

const Open = createContext<{ open: boolean; set: (open: boolean) => void }>({ open: false, set: () => {} });

export const menus = {
  DropdownMenu({ open, onOpenChange, children }: { open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }) {
    const [own, setOwn] = useState(false);
    return <Open.Provider value={{ open: open ?? own, set: (next) => { setOwn(next); onOpenChange?.(next); } }}>{children}</Open.Provider>;
  },
  DropdownMenuTrigger({ children }: { children: ReactElement<{ onClick?: () => void }> }) {
    const menu = useContext(Open);
    return cloneElement(children, { onClick: () => menu.set(!menu.open) });
  },
  DropdownMenuContent({ children }: { children: ReactNode }) {
    return useContext(Open).open ? <div role="menu">{children}</div> : null;
  },
  DropdownMenuItem({ children, onSelect, "aria-label": label }: { children?: ReactNode; onSelect?: () => void; "aria-label"?: string }) {
    const menu = useContext(Open);
    return <button type="button" role="menuitem" aria-label={label} onClick={() => { menu.set(false); onSelect?.(); }}>{children}</button>;
  },
  DropdownMenuSeparator: () => <hr />,
};
