/**
 * The Obsidian plugin, in a real Obsidian:
 *
 *   - a `.mmd` file opens on the canvas, an edit there is saved into the
 *     file, and a change to the file reaches the canvas;
 *   - a ```mermaid block opens on the canvas beside its note (command, with
 *     the cursor in it), an edit there is written into the block and the
 *     prose round it is untouched, and typing in the note reaches the canvas;
 *   - reading view puts an "Edit on canvas" button on the block, which brings
 *     forward the view already open on it rather than a second one;
 *   - "Insert a Mermaid diagram" and "New Mermaid diagram";
 *   - the canvas follows Obsidian's light and dark themes.
 *
 * Local only: it needs Obsidian installed (OBSIDIAN_PATH, or the default
 * Windows install) and the plugin built (`npm run build` at the root, then
 * in extensions/obsidian). It runs Obsidian with a profile and vault of its
 * own in the temp folder, so the person's own vaults are never opened.
 *
 * Run:  npx tsx tests/e2e-obsidian.mts
 */
import { spawn } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type Frame, type Page } from "playwright";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const exe =
  process.env.OBSIDIAN_PATH ??
  join(process.env.LOCALAPPDATA ?? "", "Programs", "Obsidian", "Obsidian.exe");
const built = resolve("extensions", "obsidian", "out");
try {
  await stat(exe);
  await stat(join(built, "main.js"));
} catch {
  console.log(`Skipped: needs Obsidian at ${exe} and the plugin built in ${built}.`);
  process.exit(0);
}

const root = join(tmpdir(), "archyne-e2e-obsidian");
const vault = join(root, "vault");
const profile = join(root, "profile");
const pluginDir = join(vault, ".obsidian", "plugins", "archyne");
await rm(root, { recursive: true, force: true });
await mkdir(join(vault, ".obsidian", "plugins"), { recursive: true });
await mkdir(join(vault, "Notes"), { recursive: true });
await mkdir(profile, { recursive: true });
await cp(built, pluginDir, { recursive: true });
await writeFile(
  join(profile, "obsidian.json"),
  JSON.stringify({ vaults: { e2earchyne000001: { path: vault, ts: Date.now(), open: true } } }),
);
const DESIGN =
  "# Design\n\nProse before.\n\n```mermaid\nflowchart TD\n  A[Start] --> B[End]\n```\n\nProse after.\n";
await writeFile(join(vault, "Notes", "Design.md"), DESIGN);
await writeFile(join(vault, "Notes", "Flow.mmd"), "flowchart LR\n  X --> Y\n");

const PORT = 9341;
const obsidian = spawn(exe, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`], {
  stdio: "ignore",
});
const done = async (code: number) => {
  obsidian.kill();
  process.exit(code);
};

let page: Page | undefined;
for (let i = 0; i < 60 && !page; i++) {
  await new Promise((r) => setTimeout(r, 500));
  try {
    const browser = await chromium.connectOverCDP(`http://localhost:${PORT}`);
    page = browser
      .contexts()[0]
      ?.pages()
      .find((p) => p.url().startsWith("app://obsidian.md"));
  } catch {
    // Not listening yet.
  }
}
if (!page) {
  console.log("Obsidian did not come up.");
  await done(1);
  throw new Error("unreachable");
}
const obs = page;

/** Run `js` in Obsidian's window. A string, so tsx adds no helpers to it. */
const run = <T,>(js: string) =>
  obs.evaluate(`(async () => { const app = window.app; ${js} })()`) as Promise<T>;
const until = async (test: () => Promise<boolean>, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await test().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
};
const fileText = (path: string) => readFile(join(vault, path), "utf8");
/** The canvas frame in the view of this type, once its diagram has arrived. */
const canvasOf = async (type: string): Promise<Frame | null> => {
  let found: Frame | null = null;
  await until(async () => {
    const index = await run<number>(
      `const leaves = app.workspace.getLeavesOfType(${JSON.stringify(type)});
       const frames = Array.from(document.querySelectorAll("iframe.archyne-frame"));
       const mine = leaves.length ? leaves[leaves.length - 1].view.contentEl.querySelector("iframe") : null;
       return frames.indexOf(mine);`,
    );
    if (index < 0) return false;
    const frames = obs.frames().filter((f) => f.url() === "about:srcdoc");
    const f = frames[index];
    if (!f || (await f.locator(".react-flow__node").count()) === 0) return false;
    found = f;
    return true;
  }, 20000);
  return found;
};
/** The labels on the canvas, in order. Read from the page: a build has no test hooks. */
const labels = async (f: Frame) =>
  (await f.locator(".react-flow__node").allTextContents()).map((t) => t.trim()).join(",");
/** Rename a node the way a person does: double-click, type, Enter. */
const rename = async (f: Frame, id: string, text: string) => {
  await f.locator(`.react-flow__node[data-id="${id}"]`).dblclick();
  await obs.keyboard.press("Control+a");
  await obs.keyboard.type(text);
  await obs.keyboard.press("Enter");
};

await until(() => run<boolean>("return !!app.workspace.layoutReady"), 20000);

{
  console.log("The plugin");
  await run(
    `await app.plugins.setEnable(true); await app.plugins.enablePluginAndSave("archyne");`,
  );
  check("enabled", await run<boolean>(`return !!app.plugins.plugins.archyne`));
  const installed = (await readdir(pluginDir)).sort().join(",");
  check(
    "installed as the three files the community list hands out",
    installed === "main.js,manifest.json,styles.css",
    installed,
  );
  // A fresh vault with plugins may ask, a moment later, whether to trust it:
  // answered yes, or it covers everything the test then clicks.
  const ask = obs.locator(".modal-container.mod-confirmation");
  if (await until(async () => (await ask.count()) > 0, 4000)) {
    console.log(
      "  (answered:",
      (await ask.innerText()).replace(/\s+/g, " ").slice(0, 120),
      ")",
    );
    // "Trust the authors and enable plugins": the button that is not Cancel.
    await ask.locator("button:not(.mod-cancel)").first().click();
  }
}

{
  console.log("A .mmd file");
  await run(`await app.workspace.openLinkText("Notes/Flow.mmd", "", true);`);
  const canvas = await canvasOf("archyne-file");
  check("opens on the canvas", !!canvas);
  check(
    "the editor main.js carries, unpacked beside it on first use",
    (await readFile(join(pluginDir, "app", ".archyne-pack"), "utf8").catch(() => "")).length ===
      16 && (await stat(join(pluginDir, "app", "index.html")).catch(() => null)) !== null,
  );
  check(
    "kept out of a vault's git history",
    (await readFile(join(pluginDir, "app", ".gitignore"), "utf8").catch(() => "")) === "*\n",
  );
  if (canvas) {
    const now = await labels(canvas);
    check("with its diagram", now === "X,Y", now);
    check(
      "the app's own Save and document tabs hidden",
      (await canvas.locator(".doc-tabs").count()) === 0 &&
        (await canvas.getByRole("button", { name: "Save .mmd" }).count()) === 0,
    );
    await rename(canvas, "X", "Start");
    check(
      "an edit on the canvas saved into the file",
      await until(async () => /X\["?Start"?\]/.test(await fileText("Notes/Flow.mmd")), 15000),
      await fileText("Notes/Flow.mmd"),
    );
    await run(
      `const f = app.vault.getAbstractFileByPath("Notes/Flow.mmd");
       await app.vault.modify(f, "flowchart LR\\n  X[Start] --> Y\\n  Y --> Z\\n");`,
    );
    check(
      "a change to the file reaches the canvas",
      await until(async () => (await canvas.locator(".react-flow__node").count()) === 3),
    );
  }
}

{
  console.log("A block in a note");
  await run(`await app.workspace.openLinkText("Notes/Design.md", "", true);`);
  await run(`app.workspace.activeEditor.editor.setCursor({ line: 5, ch: 2 });`);
  const ran = await run<boolean>(
    `return app.commands.executeCommandById("archyne:open-block");`,
  );
  check("the command, with the cursor in the block", ran !== false);
  const canvas = await canvasOf("archyne-fence");
  check("opens beside the note", !!canvas);
  check(
    "titled after the note",
    (await run<string>(
      `return app.workspace.getLeavesOfType("archyne-fence")[0].view.getDisplayText();`,
    )) === "Design — diagram 1",
  );
  check(
    "and the pane's header says so too",
    (await run<string>(
      `const view = app.workspace.getLeavesOfType("archyne-fence")[0].view;
       return view.containerEl.querySelector(".view-header-title")?.textContent ?? "";`,
    )) === "Design — diagram 1",
  );
  if (canvas) {
    await rename(canvas, "B", "Finish");
    const written = await until(async () =>
      /B\["?Finish"?\]/.test(
        await run<string>(
          `return app.workspace.activeEditor?.editor?.getValue() ?? app.vault.adapter.read("Notes/Design.md");`,
        ),
      ),
    );
    check("an edit on the canvas written into the block", written);
    const note = await run<string>(
      `const v = app.workspace.getLeavesOfType("markdown")[0].view; return v.editor.getValue();`,
    );
    check(
      "and the prose round it untouched",
      note.startsWith("# Design\n\nProse before.\n\n```mermaid\n") &&
        note.endsWith("```\n\nProse after.\n"),
      note,
    );
    await run(
      `const v = app.workspace.getLeavesOfType("markdown")[0].view;
       const text = v.editor.getValue();
       v.editor.setValue(text.replace("Start", "Begin"));`,
    );
    check(
      "typing in the note reaches the canvas",
      await until(async () => (await labels(canvas)).includes("Begin")),
    );
  }
}

{
  console.log("Reading view");
  await run(
    `const leaf = app.workspace.getLeavesOfType("markdown")[0];
     await leaf.setViewState({ type: "markdown", state: { ...leaf.view.getState(), mode: "preview" } });`,
  );
  check(
    "an Edit on canvas button on the block",
    await until(
      async () => (await obs.locator(".markdown-reading-view .archyne-edit").count()) === 1,
    ),
  );
  await obs.locator(".markdown-reading-view .archyne-block").hover();
  await obs.locator(".markdown-reading-view .archyne-edit").click();
  await new Promise((r) => setTimeout(r, 800));
  check(
    "which brings forward the view already on it",
    (await run<number>(`return app.workspace.getLeavesOfType("archyne-fence").length;`)) === 1,
  );
}

{
  console.log("Commands");
  await run(
    `const f = await app.vault.create("Notes/Empty.md", "Some text\\n");
     await app.workspace.getLeaf("tab").openFile(f);
     app.workspace.activeEditor.editor.setCursor({ line: 0, ch: 9 });`,
  );
  await run(`app.commands.executeCommandById("archyne:insert-block");`);
  check(
    "Insert a Mermaid diagram: a block after the line, open on the canvas",
    (await until(async () =>
      /^Some text\n```mermaid\nflowchart TD\n[\s\S]*```\n/.test(
        await run<string>(
          `return app.workspace.getLeavesOfType("markdown").map((l) => l.view.editor.getValue()).find((t) => t.startsWith("Some text")) ?? "";`,
        ),
      ),
    )) && (await canvasOf("archyne-fence")) !== null,
    await run<string>(`return app.workspace.activeEditor?.editor?.getValue() ?? "";`),
  );
  await run(`app.commands.executeCommandById("archyne:new-file");`);
  check(
    "New Mermaid diagram: a .mmd beside the note, open on the canvas",
    await until(async () =>
      run<boolean>(
        `const f = app.vault.getAbstractFileByPath("Notes/Diagram.mmd");
         return !!f && app.workspace.getLeavesOfType("archyne-file").some((l) => l.view.file?.path === "Notes/Diagram.mmd");`,
      ),
    ),
  );
}

{
  console.log("An update");
  // What a new version finds: another pack's marker, and a file of its own.
  await writeFile(join(pluginDir, "app", ".archyne-pack"), "0000000000000000");
  await writeFile(join(pluginDir, "app", "stale.js"), "// from an older version");
  await run(
    `await app.plugins.disablePlugin("archyne"); await app.plugins.enablePlugin("archyne");`,
  );
  await run(`await app.workspace.openLinkText("Notes/Flow.mmd", "", true);`);
  check("opens on the canvas", !!(await canvasOf("archyne-file")));
  check(
    "having unpacked its own editor over the old one",
    (await readFile(join(pluginDir, "app", ".archyne-pack"), "utf8")) !== "0000000000000000" &&
      (await stat(join(pluginDir, "app", "stale.js")).catch(() => null)) === null,
  );
}

{
  console.log("Themes");
  const canvas = await canvasOf("archyne-file");
  const theme = () => canvas!.evaluate(`document.documentElement.dataset.theme`);
  await run(`app.changeTheme("obsidian");`);
  check("dark with Obsidian dark", await until(async () => (await theme()) === "dark"));
  await run(`app.changeTheme("moonstone");`);
  check("light with Obsidian light", await until(async () => (await theme()) === "light"));
}

await obs.screenshot({ path: "e2e-out/obsidian-e2e.png" });
console.log(failed ? "\nSOME CASES FAIL" : "\nthe Obsidian plugin behaves as described");
await done(failed ? 1 : 0);
