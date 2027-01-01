/**
 * Regenerate the README's pictures, and the page's share card, from the real app.
 *
 * Hand-taken screenshots go stale the moment the toolbar moves, and nobody
 * notices until a reader points at a control that no longer exists. These are
 * scripted so refreshing them is one command, and so the theme, viewport and
 * diagram are pinned rather than being whatever was on screen that day.
 *
 * Run:  npm run build && npm start -- --port 4399 --no-open
 *       node scripts/screenshots.mjs            # all of them
 *       node scripts/screenshots.mjs editor     # those whose name has "editor" in it
 *
 * Look at what it writes before committing it: nothing here can tell a tidy
 * drawing from one with a line through a box.
 */
import { chromium } from "playwright";
import { copyFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.ARCHYNE_URL ?? "http://localhost:4399";
const CHANNEL = process.env.PLAYWRIGHT_CHANNEL ?? undefined;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "docs", "images");
mkdirSync(OUT, { recursive: true });

/** The whole window: wide enough for the three panels. */
const WINDOW = { width: 1440, height: 860 };
/** A canvas by itself, for the gallery. One size, so that the rows line up. */
const TILE = { width: 720, height: 460 };

const SHOP = `architecture-beta
  service users(internet)[Customers]
  service cdn(logos:cloudflare-icon)[CDN]
  group vpc(cloud)[Production VPC]
  service lb(logos:aws-elb)[Load balancer] in vpc
  service web(logos:react)[Storefront] in vpc
  service api(logos:nodejs-icon)[Orders API] in vpc
  service cache(logos:redis)[Cache] in vpc
  service queue(logos:aws-sqs)[Queue] in vpc
  service db(logos:postgresql)[Postgres] in vpc
  service worker(logos:python)[Workers] in vpc

  users:B --> T:cdn
  cdn:R --> L:lb
  lb:R --> L:api
  lb:T --> L:web
  web:R --> L:cache
  api:R --> L:db
  api:B --> T:queue
  queue:R --> L:worker
  worker:T --> B:db

%% graph:positions {"users":{"x":0,"y":60},"cdn":{"x":0,"y":235},"vpc":{"x":190,"y":0,"w":640,"h":560},"lb":{"x":50,"y":235},"web":{"x":270,"y":60},"api":{"x":270,"y":235},"cache":{"x":490,"y":60},"queue":{"x":270,"y":420},"worker":{"x":490,"y":420},"db":{"x":490,"y":235}}
`;

const REVIEW = `---
config:
  look: handDrawn
---
flowchart TD
  idea(["Idea"]) --> sketch["Sketch it"]
  sketch --> ask{"Clear?"}
  ask -->|"not yet"| talk["Talk it over"]
  talk --> sketch
  ask -->|"yes"| build[["Build it"]]
  build --> ship[("Ship it")]

  classDef warm fill:#fef3c7,stroke:#d97706,color:#78350f
  classDef cool fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  classDef done fill:#dcfce7,stroke:#16a34a,color:#14532d
  class idea,sketch,talk warm
  class ask,build cool
  class ship done

%% graph:positions {"idea":{"x":0,"y":0},"sketch":{"x":220,"y":0},"talk":{"x":440,"y":0},"ask":{"x":220,"y":130},"build":{"x":220,"y":300},"ship":{"x":440,"y":300}}
`;

const SIGN_IN = `sequenceDiagram
  actor U as User
  participant A as App
  participant S as Auth
  U->>A: Sign in
  A->>S: Check password
  Note over A,S: over TLS
  S-->>A: Access token
  A-->>U: Welcome back
`;

const ORDERS = `erDiagram
  CUSTOMER {
    string id PK
    string email UK
  }
  ORDER {
    string id PK
    string customer_id FK
    date placed_at
  }
  LINE_ITEM {
    string order_id FK
    string sku FK
    int quantity
  }
  PRODUCT {
    string sku PK
    string name
    decimal price
  }
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : contains
  PRODUCT ||--o{ LINE_ITEM : "sold as"

%% graph:positions {"CUSTOMER":{"x":0,"y":0},"ORDER":{"x":330,"y":0},"PRODUCT":{"x":0,"y":220},"LINE_ITEM":{"x":330,"y":220}}
`;

const LAUNCH = `mindmap
  root((Launch))
    Product
      Onboarding
      Pricing
    Marketing
      Website
      Demo video
    Support
      Docs
      Community
    Operations
      Monitoring
      Backups
`;

const ENERGY = `sankey-beta
Solar,Grid,40
Wind,Grid,55
Hydro,Grid,25
Gas,Grid,30
Grid,Homes,60
Grid,Industry,52
Grid,Transport,26
Grid,Losses,12
`;

const PLAN = `gantt
  title Release plan
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  section Design
  Research        :done, a1, 2027-01-04, 5d
  Prototype       :done, a2, after a1, 6d
  User tests      :done, a3, 2027-01-11, 6d
  section Build
  Editor          :active, b1, after a2, 10d
  Exports         :crit, b2, after a2, 7d
  Docs            :b3, 2027-01-20, 8d
  section Launch
  Website         :c0, 2027-01-22, 6d
  Beta            :c1, after b1, 5d
  Release         :milestone, c2, after c1, 0d
`;

const HISTORY = `gitGraph
  commit id: "init"
  commit id: "canvas"
  branch feature
  commit id: "themes"
  commit id: "fonts"
  checkout main
  commit id: "fix"
  merge feature tag: "v2.6"
  branch hotfix
  commit id: "patch"
  checkout main
  merge hotfix tag: "v2.6.1"
`;

/** `tabs` are the documents open beside it; `pick` is the node selected. */
const editor = {
  file: "shop.mmd",
  code: SHOP,
  tabs: [
    ["sign-in.mmd", SIGN_IN],
    ["orders.mmd", ORDERS],
    ["release-plan.mmd", PLAN],
  ],
  pick: "api",
};

const SHOTS = [
  { name: "editor-light", theme: "light", ...editor },
  { name: "editor-dark", theme: "dark", ...editor },
  { name: "gallery-hand-drawn", theme: "light", code: REVIEW, tile: true },
  { name: "gallery-sequence", theme: "dark", code: SIGN_IN, tile: true },
  { name: "gallery-mindmap", theme: "light", code: LAUNCH, tile: true },
  { name: "gallery-sankey", theme: "dark", code: ENERGY, tile: true },
  { name: "gallery-er", theme: "light", code: ORDERS, tile: true },
  { name: "gallery-git", theme: "dark", code: HISTORY, tile: true },
];

/** What is stored before the app starts, so that it opens on this and nothing else. */
function storage({ theme, file = "diagram.mmd", code, tabs = [], tile }) {
  const docs = [[file, code], ...tabs];
  const entries = {
    "graph:locale": "en",
    "graph:theme": theme,
    "graph:workspace": JSON.stringify({
      v: 1,
      activeId: "doc0",
      docs: docs.map(([name, source], i) => ({
        id: `doc${i}`,
        name,
        updatedAt: 0,
        path: null,
        savedCode: source,
      })),
    }),
  };
  docs.forEach(([, source], i) => (entries[`graph:doc:doc${i}`] = source));
  if (tile) entries["graph:layout"] = JSON.stringify({ paletteHidden: true, sideHidden: true });
  return entries;
}

async function shoot(browser, shot) {
  const context = await browser.newContext({
    // A tile is cut out of a window with room round it for the toolbar and tabs.
    viewport: shot.tile ? { width: 1200, height: 760 } : WINDOW,
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    // For the stylesheet below, which the app's own policy would refuse.
    bypassCSP: true,
  });
  try {
    await context.addInitScript((entries) => {
      for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    }, storage(shot));
    const page = await context.newPage();
    await page.goto(BASE);
    await page.waitForSelector(".react-flow__node", { timeout: 30000 });

    if (shot.tile) {
      // The canvas at the tile's size, without the controls that sit on it.
      await page.addStyleTag({
        content: `
          .canvas-wrap { position: fixed !important; inset: 0 auto auto 0 !important; z-index: 9999;
            width: ${TILE.width}px !important; height: ${TILE.height}px !important; }
          .react-flow__panel, .react-flow__handle { visibility: hidden !important; }`,
      });
    }
    // Icons, fonts and the lazily loaded kinds' links come after the nodes.
    await page.waitForTimeout(2500);

    // Frame the whole diagram, or the shot is whatever happened to be in view.
    await page.locator(".react-flow__controls-fitview").dispatchEvent("click");
    await page.waitForTimeout(800);
    if (shot.pick) {
      await page.locator(`.react-flow__node[data-id="${shot.pick}"]`).click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
    }

    const path = join(OUT, `${shot.name}.png`);
    await page.screenshot({
      path,
      ...(shot.tile ? { clip: { x: 0, y: 0, ...TILE } } : {}),
    });
    console.log(`wrote ${path}`);
  } finally {
    await context.close();
  }
}

const only = process.argv[2] ?? "";
const wanted = SHOTS.filter((s) => s.name.includes(only));
const browser = await chromium.launch({ channel: CHANNEL, headless: true });
try {
  // A few at a time: each is a page of its own and mostly waits.
  const queue = [...wanted];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let shot = queue.shift(); shot; shot = queue.shift()) await shoot(browser, shot);
    }),
  );
} finally {
  await browser.close();
}
// What a link to the app shows when it is shared (`og:image` in index.html).
if (wanted.some((s) => s.name === "editor-light"))
  copyFileSync(join(OUT, "editor-light.png"), join(root, "public", "preview.png"));
console.log(`\n${wanted.length} pictures written to docs/images/`);
