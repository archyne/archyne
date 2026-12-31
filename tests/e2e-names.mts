/**
 * What a node goes by, in a browser. An entity's two names: the one its relationships go by and the
 * one it is shown under, each changed from its field in the side panel.
 *
 * The unit tests hold what is written for a name. This holds what they cannot
 * see: that the entity stays where it was put and stays picked under its new
 * name, that the keyboard goes on to the next field meanwhile, and that a click
 * elsewhere on the canvas is enough to say the name is finished.
 *
 * Run:  npx tsx tests/e2e-names.mts   (needs the app served — see env.mts)
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface State {
  code: string;
  nodes: Array<{ id: string; data: Record<string, unknown> }>;
  onNodesChange(changes: unknown[]): void;
}
type Win = { __graphTest: { store: { getState(): State } } };

const CODE = `erDiagram
    ENTITY1["A"] {
        string idA PK
        string price
    }
    ENTITY2["B"] {
        string idB PK
    }
    ENTITY1 ||--o{ ENTITY2 : ""

%% graph:positions {"ENTITY1":{"x":40,"y":60},"ENTITY2":{"x":420,"y":260}}
`;

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
page.setDefaultTimeout(15000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
const name = page.locator("#node-name");
const alias = page.locator("#inspector-label");

await page.goto(codeUrl(CODE));
await node("ENTITY1").click();
check("the name is the file's own", (await name.inputValue()) === "ENTITY1");
check("the alias is what is shown", (await alias.inputValue()) === "A");

const was = await node("ENTITY1").boundingBox();
await name.fill("ORDER");
await name.press("Tab");
await node("ORDER").waitFor();
check(
  "it is renamed all through the file",
  (await code()) === CODE.replaceAll("ENTITY1", "ORDER"),
  await code(),
);
check(
  "it is where it was",
  JSON.stringify(await node("ORDER").boundingBox()) === JSON.stringify(was),
  was,
);
check(
  "it is still picked",
  /\bselected\b/.test((await node("ORDER").getAttribute("class")) ?? ""),
);
check(
  "the keyboard is in the next field",
  await alias.evaluate((el) => el === document.activeElement),
);

await alias.fill("Orders");
check(
  "an alias changes only what is shown",
  (await code()).includes('ORDER["Orders"]'),
  await code(),
);
check("and is shown", (await node("ORDER").innerText()).includes("Orders"));

await name.fill("ENTITY2");
await name.press("Enter");
const wrong = page.locator(".name-wrong");
await wrong.waitFor();
const [field, words] = [(await name.boundingBox())!, (await wrong.boundingBox())!];
check(
  "a name that is taken is said to be, right under the field",
  words.y >= field.y + field.height && words.y < field.y + field.height + 16,
  { field, words },
);
check(
  "and can be put right at once",
  await name.evaluate((el) => el === document.activeElement),
);
await page.screenshot({ path: "e2e-out/entity-taken.png" });

await name.fill("Order line");
await node("ENTITY2").click();
await node("Order line").waitFor();
check(
  "a click elsewhere finishes it",
  (await code()).includes('"Order line" ||--o{ ENTITY2'),
  await code(),
);
check(
  "and what was clicked is picked",
  (await name.inputValue()) === "ENTITY2",
  await name.inputValue(),
);

await page.locator(".react-flow__edge").first().click({ force: true });
await page.getByLabel("Order line (Orders) side").waitFor();
check(
  "a relationship's sides go by both names",
  await page.getByLabel("ENTITY2 (B) side").isVisible(),
);
/* ---------- the other diagrams: the name another has, then one that is free ---------- */

const pick = (label: string) =>
  page.evaluate((label) => {
    const s = (window as unknown as Win).__graphTest.store.getState();
    const n = s.nodes.find((n) => [n.id, n.data.label, n.data.tid].includes(label));
    s.onNodesChange([{ type: "select", id: n!.id, selected: true }]);
  }, label);

for (const [kind, file, field] of [
  ["class", "classDiagram\n  A <|-- B\n", "Name"],
  ["sequence", "sequenceDiagram\n  A->>B: hi\n", "Name"],
  ["usecase", "usecase-beta\n  actor A, B\n  A --> U(Use)\n", "Name"],
  [
    "requirement",
    "requirementDiagram\n  element A {\n  }\n  element B {\n  }\n  A - traces -> B\n",
    "Name",
  ],
  ["pie", 'pie\n  "A" : 10\n  "B" : 20\n', "Slice"],
  ["sankey", "sankey-beta\n\nA,C,10\nB,C,5\n", "Name"],
  ["wardley", "wardley-beta\ncomponent A [0.7, 0.6]\ncomponent B [0.6, 0.4]\nA -> B\n", "Name"],
  ["git", 'gitGraph\n  commit id: "A"\n  commit id: "B"\n', "Id"],
  ["block", 'block-beta\n  A["x"] B["y"]\n  A --> B\n', "Id"],
  // Over the end of October, which used to stop the page where clocks go back.
  [
    "gantt",
    "gantt\n  dateFormat YYYY-MM-DD\n  x :A, 2026-01-01, 3d\n  y :B, after A, 330d\n",
    "ID",
  ],
] as const) {
  await page.goto("about:blank");
  await page.goto(codeUrl(file));
  await page.locator(".react-flow__node").first().waitFor();
  await pick("A");
  const input = page.locator(".inspector").getByLabel(field, { exact: true });
  const was = await code();
  await input.fill("B");
  await input.press("Enter");
  await wrong.waitFor();
  check(`${kind}: another's name is not given, and said`, (await code()) === was, await code());
  await input.fill("Zed");
  await input.press("Enter");
  await page.waitForFunction(
    (was) => (window as unknown as Win).__graphTest.store.getState().code !== was,
    was,
  );
  const now = await code();
  check(
    `${kind}: a free one is, in every place`,
    now.includes("Zed") && !/\bA\b/.test(now) && (await wrong.count()) === 0,
    now,
  );
}

check("nothing broke on the page", errors.length === 0, errors);

await browser.close();
process.exit(failed ? 1 : 0);
