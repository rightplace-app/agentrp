// A picture or a page may take over a second on a busy computer. Waiting longer changes nothing a test asks for.
import { configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 10_000 });

// jsdom draws nothing: a page's pictures are left out, and a test that needs a drawing gives its own.
if (typeof HTMLCanvasElement !== "undefined") HTMLCanvasElement.prototype.getContext = (() => null) as never;
