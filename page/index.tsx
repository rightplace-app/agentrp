import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ToastProvider } from "@rightplace/ui";
import { AgentsApp } from "./AgentsApp.js";

export function mount(container: HTMLElement, ctx: AppletCtx & { tabPath?: string }): { unmount: () => void } {
  // RightPlace draws these tabs itself.
  if (ctx.tabPath === "settings" || ctx.tabPath === "agent" || ctx.tabPath === "automate") return { unmount: () => {} };
  const root = createRoot(container);
  root.render(createElement(ToastProvider, null, createElement(AgentsApp, { ctx })));
  return { unmount: () => root.unmount() };
}
