import { beforeEach, describe, expect, it } from "vitest";
import { unzlibSync, strFromU8 } from "fflate";
import {
  addressWithoutShare,
  decodeShare,
  encodeShare,
  PUBLIC_URL,
  shareBase,
  shareLink,
  sharedCodeIn,
} from "./share";
import {
  adoptSharedAtBoot,
  blankDoc,
  linkDocName,
  markLinkDoc,
  mayReplaceWithLink,
  type WorkspaceState,
} from "./workspace";

const FLOW = `flowchart TD\n  a["Ciao — è già"] --> b["日本語 ✓"]\n%% graph:positions {"a":{"x":0,"y":0}}\n`;

/**
 * Copied from Mermaid's own README, where it links its example to Mermaid
 * Live: a fragment produced by pako and js-base64, not by this module — so
 * the round trip below cannot pass by agreeing with itself.
 */
const MERMAID_LIVE =
  "pako:eNpNkMtqwzAQRX9FzKqFJK7t1km8KDQP6KJQSLOLvZhIY1tgS0GWmgbb_165IaFaiXvOFTPqgGtBkEJR6zOv0Fj2scsU8-ft8I5G5Gw6fe339GN7tnrYaafE45WvRsLW3Ya4bKVWwzVe_xU-FfVsc9hR62rLwvw_2591z7Y3FuUwgYZMg1L4ObrRzMBW1FAGqb8KKtCLGWRq8Ko7CbS0FdJqA2mBdUsTQGf110VxSK1xdJM2EkuDzd2qNQrypQ7s5TQuXcrW-ie5VoUsx9yZ2seVtac2DYIRz0ppK3eccd0ErRTjD1XfyyRIomSBUUzJPMaXOBb8GC4XRfQcFmL-FEYIwzD8AggvcHE";

describe("the fragment a share link carries", () => {
  it("round-trips any source, Unicode and layout comments included", () => {
    expect(decodeShare(encodeShare(FLOW))).toBe(FLOW);
    expect(decodeShare("#" + encodeShare(FLOW))).toBe(FLOW);
  });

  it("reads a link Mermaid Live made", () => {
    expect(decodeShare(MERMAID_LIVE)).toBe(
      "flowchart LR\n    A[Hard] -->|Text| B(Round)\n    B --> C{Decision}\n" +
        "    C -->|One| D[Result 1]\n    C -->|Two| E[Result 2]",
    );
  });

  it("writes what Mermaid Live reads: zlib JSON with a code field and its config", () => {
    const fragment = encodeShare(FLOW);
    expect(fragment).toMatch(/^pako:[A-Za-z0-9_-]+$/);
    const b64 = fragment.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) =>
      c.charCodeAt(0),
    );
    const state = JSON.parse(strFromU8(unzlibSync(bytes))) as Record<string, unknown>;
    expect(state.code).toBe(FLOW);
    expect(JSON.parse(state.mermaid as string)).toEqual({ theme: "default" });
  });

  it("reads the older uncompressed #base64: form", () => {
    const b64 = btoa(JSON.stringify({ code: "graph TD\n  a --> b" }));
    expect(decodeShare(`#base64:${b64}`)).toBe("graph TD\n  a --> b");
  });

  it("is a fraction of the length of the ?code= link it replaces", () => {
    const big =
      "flowchart TD\n" +
      Array.from({ length: 200 }, (_, i) => `  n${i}["Step ${i}"] --> n${i + 1}`).join("\n");
    expect(encodeShare(big).length).toBeLessThan(encodeURIComponent(big).length / 3);
  });

  it("answers null, never throws, for anything that is not a diagram", () => {
    for (const junk of [
      "",
      "#",
      "#section-2",
      "#pako:",
      "#pako:!!!",
      "#pako:AAAA",
      `#base64:${btoa("not json")}`,
      `#base64:${btoa(JSON.stringify({ code: 42 }))}`,
      `#base64:${btoa(JSON.stringify({ code: "   " }))}`,
    ]) {
      expect(decodeShare(junk)).toBeNull();
    }
  });

  it("survives a diagram too large for one String.fromCharCode call", () => {
    const huge = "flowchart TD\n" + "%% " + "x".repeat(400_000) + "\n";
    expect(decodeShare(encodeShare(huge))).toBe(huge);
  });
});

describe("where a share link points", () => {
  const at = (url: string) => {
    const u = new URL(url);
    return {
      protocol: u.protocol,
      hostname: u.hostname,
      origin: u.origin,
      pathname: u.pathname,
    };
  };

  it("at the page itself when others can reach it — the demo, or a self-hosted copy", () => {
    expect(shareBase(at("https://archyne.github.io/archyne/"))).toBe(PUBLIC_URL);
    expect(shareBase(at("https://diagrams.example.com/tools/archyne/?embed=1"))).toBe(
      "https://diagrams.example.com/tools/archyne/",
    );
  });

  it("at the public demo from anywhere a recipient cannot open", () => {
    for (const url of [
      "http://localhost:4173/",
      "https://localhost:5173/",
      "http://127.0.0.1:4173/",
      "https://app.localhost/",
      "http://intranet.example.com/",
      "file:///C:/Program%20Files/Archyne/resources/app/dist/index.html",
      "vscode-webview://abc123/index.html",
    ]) {
      expect(shareBase(at(url))).toBe(PUBLIC_URL);
    }
  });

  it("puts the diagram after the #, never in the query", () => {
    const link = shareLink(FLOW, at("http://localhost:4173/"));
    const u = new URL(link);
    expect(u.search).toBe("");
    expect(decodeShare(u.hash)).toBe(FLOW);
  });
});

describe("the diagram the address holds", () => {
  it("reads the fragment, and the legacy ?code= links already sent", () => {
    expect(sharedCodeIn({ search: "", hash: "#" + encodeShare(FLOW) })).toBe(FLOW);
    expect(sharedCodeIn({ search: `?code=${encodeURIComponent(FLOW)}`, hash: "" })).toBe(FLOW);
    expect(sharedCodeIn({ search: "?embed=1", hash: "#top" })).toBeNull();
  });

  it("prefers the fragment when both are present", () => {
    expect(sharedCodeIn({ search: "?code=graph%20TD", hash: "#" + encodeShare(FLOW) })).toBe(
      FLOW,
    );
  });

  it("is taken out of the address once opened, the rest of it left alone", () => {
    expect(
      addressWithoutShare({ pathname: "/archyne/", search: "", hash: "#" + encodeShare(FLOW) }),
    ).toBe("/archyne/");
    expect(
      addressWithoutShare({
        pathname: "/",
        search: "?code=graph%20TD&lang=it",
        hash: "#notes",
      }),
    ).toBe("/?lang=it#notes");
  });
});

describe("where a shared diagram lands in the workspace", () => {
  const SAMPLE = "flowchart TD\n  sample --> diagram\n";
  const MINE = "flowchart LR\n  my --> work\n";

  beforeEach(() => localStorage.clear());

  function workspaceWith(...names: string[]): WorkspaceState {
    const docs = names.map((n) => blankDoc(n));
    return { docs, activeId: docs[docs.length - 1].id };
  }

  it("never on top of the user's work: that opens a new document beside it", () => {
    const state = workspaceWith("Untitled");
    const { state: next, id } = adoptSharedAtBoot(state, MINE, FLOW, SAMPLE);
    expect(next.docs).toHaveLength(2);
    expect(id).not.toBe(state.activeId);
    expect(next.activeId).toBe(id);
    expect(localStorage.getItem(`graph:doc:${id}`)).toBe(FLOW);
    // The user's own document was not written at all.
    expect(localStorage.getItem(`graph:doc:${state.activeId}`)).toBeNull();
  });

  it("in place of the sample a first visit starts with, so no empty tab is left behind", () => {
    const state = workspaceWith("Untitled");
    const { state: next, id } = adoptSharedAtBoot(state, SAMPLE, FLOW, SAMPLE);
    expect(next.docs).toHaveLength(1);
    expect(id).toBe(state.activeId);
    expect(next.docs[0].name).toBe("Shared diagram");
  });

  it("in place of an earlier link left untouched, but beside one that was edited", () => {
    const first = adoptSharedAtBoot(workspaceWith("Untitled"), MINE, FLOW, SAMPLE);
    const second = adoptSharedAtBoot(first.state, FLOW, SAMPLE + "%% two\n", SAMPLE);
    expect(second.state.docs).toHaveLength(first.state.docs.length);

    const edited = adoptSharedAtBoot(second.state, "edited since", FLOW, SAMPLE);
    expect(edited.state.docs).toHaveLength(second.state.docs.length + 1);
  });

  it("never in place of a document bound to a file, whatever it holds", () => {
    const doc = { ...blankDoc("plan.mmd"), path: "C:/work/plan.mmd" };
    expect(mayReplaceWithLink(doc, SAMPLE, SAMPLE)).toBe(false);
    markLinkDoc(doc.id, FLOW);
    expect(mayReplaceWithLink(doc, FLOW, SAMPLE)).toBe(false);
    expect(mayReplaceWithLink({ ...blankDoc("x"), savedCode: SAMPLE }, SAMPLE, SAMPLE)).toBe(
      false,
    );
  });

  it("is named after the diagram's title when it has one", () => {
    expect(linkDocName(`---\ntitle: "Checkout flow"\n---\nflowchart TD\n  a`, [])).toBe(
      "Checkout flow",
    );
    expect(
      linkDocName(`---\nconfig:\n  look: handDrawn\ntitle: Payments\n---\ngraph TD`, []),
    ).toBe("Payments");
    expect(linkDocName("graph TD", ["Shared diagram", "Shared diagram 2"])).toBe(
      "Shared diagram 3",
    );
  });
});
