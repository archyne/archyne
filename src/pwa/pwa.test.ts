import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ON_FIRST_USE, PRECACHE_BUDGET, precacheList } from "./precache";
import { shouldRegister } from "./register";

const MB = 1024 * 1024;
/** Vitest runs from the repository root; jsdom gives `import.meta.url` an http scheme. */
const PUBLIC_DIR = join(process.cwd(), "public");

describe("what the service worker fetches at install", () => {
  const build = [
    { fileName: "index.html", size: 7_000 },
    { fileName: "sw.js", size: 3_000 },
    { fileName: "embed-demo.html", size: 4_000 },
    { fileName: "assets/index-B07NN6f3.js", size: 1.3 * MB },
    { fileName: "assets/index-gGStePZK.css", size: 80_000 },
    { fileName: "assets/flowDiagram-ABC.js", size: 60_000 },
    { fileName: "assets/elk.bundled-flWXnRuJ.js", size: 1.4 * MB },
    { fileName: "assets/index-B07NN6f3.js.map", size: 4 * MB },
    { fileName: "assets/logos-BuoFFHPF.js", size: 8.4 * MB },
    { fileName: "assets/devicon-DMrfJM_o.js", size: 5.4 * MB },
    { fileName: "assets/simple-icons-BmY7XRpe.js", size: 4.5 * MB },
    { fileName: "assets/tabler-CbIx-xsm.js", size: 2.1 * MB },
    { fileName: "assets/carbon-Bh15Fr-v.js", size: 1.1 * MB },
    { fileName: "assets/icons-azure.generated-C3ubhhBK.js", size: 1.6 * MB },
    { fileName: "assets/transformers.web-DOjSeQbb.js", size: 0.6 * MB },
    { fileName: "assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm", size: 25.6 * MB },
  ];

  it("takes the page, the app, its styles, Mermaid's renderers and ELK", () => {
    const list = precacheList(build);
    expect(list[0]).toBe("./");
    expect(list).toEqual(
      expect.arrayContaining([
        "manifest.webmanifest",
        "logo.svg",
        "assets/index-B07NN6f3.js",
        "assets/index-gGStePZK.css",
        "assets/flowDiagram-ABC.js",
        "assets/elk.bundled-flWXnRuJ.js",
      ]),
    );
  });

  it("leaves the icon packs and the local model's runtime for first use", () => {
    const list = precacheList(build);
    for (const heavy of build.filter(
      (f) => f.size >= 1 * MB && !/index-|elk/.test(f.fileName),
    )) {
      expect(list).not.toContain(heavy.fileName);
    }
  });

  it("never lists itself, source maps, or another page as the app", () => {
    const list = precacheList(build);
    expect(list).not.toContain("sw.js");
    expect(list).not.toContain("index.html");
    expect(list).not.toContain("embed-demo.html");
    expect(list.some((f) => f.endsWith(".map"))).toBe(false);
  });

  it("takes the embeddable viewer page too, so an embed opens offline", () => {
    expect(precacheList(build)).not.toContain("view.html");
    expect(precacheList([...build, { fileName: "view.html", size: 2_000 }])).toContain(
      "view.html",
    );
  });

  it("matches the heavy files by name, whatever their hash", () => {
    for (const name of [
      "assets/logos-XXXX.js",
      "assets/icons-azure.generated-YYYY.js",
      "assets/ort-wasm-simd-threaded.jsep-ZZ.wasm",
      "assets/transformers.web-1234.js",
    ]) {
      expect(ON_FIRST_USE.test(name)).toBe(true);
    }
    for (const name of [
      "assets/index-AAA.js",
      "assets/sortable-BBB.js",
      "assets/xychart-CCC.js",
    ]) {
      expect(ON_FIRST_USE.test(name)).toBe(false);
    }
  });

  it("fails the build, naming the culprits, when a change drags in something large", () => {
    const bloated = [
      ...build,
      { fileName: "assets/huge-dependency-Q.js", size: PRECACHE_BUDGET },
    ];
    expect(() => precacheList(bloated)).toThrow(/huge-dependency-Q\.js/);
  });
});

describe("where the service worker runs", () => {
  const base = {
    prod: true,
    supported: true,
    embedded: false,
    protocol: "https:",
    hostname: "archyne.github.io",
    optedIn: false,
  };

  it("on the public demo and on a self-hosted https copy", () => {
    expect(shouldRegister(base)).toBe(true);
    expect(shouldRegister({ ...base, hostname: "diagrams.example.com" })).toBe(true);
  });

  it("not in development, not embedded, not without support, not over plain http", () => {
    expect(shouldRegister({ ...base, prod: false })).toBe(false);
    expect(shouldRegister({ ...base, embedded: true })).toBe(false);
    expect(shouldRegister({ ...base, supported: false })).toBe(false);
    expect(shouldRegister({ ...base, protocol: "http:", hostname: "intranet.example" })).toBe(
      false,
    );
    expect(shouldRegister({ ...base, protocol: "file:", hostname: "" })).toBe(false);
  });

  it("on localhost (npx archyne) only when asked", () => {
    const local = { ...base, protocol: "http:", hostname: "localhost" };
    expect(shouldRegister(local)).toBe(false);
    expect(shouldRegister({ ...local, optedIn: true })).toBe(true);
    expect(shouldRegister({ ...local, hostname: "127.0.0.1", optedIn: true })).toBe(true);
  });
});

describe("the web app manifest", () => {
  const manifest = JSON.parse(
    readFileSync(join(PUBLIC_DIR, "manifest.webmanifest"), "utf8"),
  ) as {
    start_url: string;
    scope: string;
    display: string;
    icons: Array<{ src: string; sizes: string; purpose: string }>;
    file_handlers: Array<{ accept: Record<string, string[]> }>;
  };

  it("is relative, so a copy served under any path installs as itself", () => {
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
  });

  it("has the icons an install needs: 192 and 512, and a maskable one", () => {
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
  });

  it("opens .mmd files from the operating system", () => {
    const extensions = manifest.file_handlers.flatMap((h) => Object.values(h.accept).flat());
    expect(extensions).toContain(".mmd");
  });

  it("names only files that exist in public/", () => {
    for (const icon of manifest.icons) {
      expect(() => readFileSync(join(PUBLIC_DIR, icon.src))).not.toThrow();
    }
  });
});
