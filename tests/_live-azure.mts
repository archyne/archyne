import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { _electron as electron } from "playwright";

const OUT = process.argv[2];
mkdirSync(`${OUT}/live`, { recursive: true });

const keyOf = (name: string, rg: string) =>
  execFileSync(
    "az",
    [
      "cognitiveservices",
      "account",
      "keys",
      "list",
      "-n",
      name,
      "-g",
      rg,
      "--query",
      "key1",
      "-o",
      "tsv",
    ],
    { shell: true, encoding: "utf8" },
  ).trim();

const CASES = [
  {
    label: "oai 4.1-mini",
    res: ["azure-oai-7000", "llm-azure"],
    url: "https://azure-oai-7000.openai.azure.com/openai/v1",
    dep: "gpt-4.1-mini",
  },
  {
    label: "oai 5-mini",
    res: ["azure-oai-7000", "llm-azure"],
    url: "https://azure-oai-7000.openai.azure.com/openai/v1",
    dep: "gpt-5-mini",
  },
  {
    label: "aiservices cognitiveservices host",
    res: ["azure-ai-7000", "llm-azure"],
    url: "https://azure-ai-7000.cognitiveservices.azure.com/openai/v1",
    dep: "gpt-5.6-luna",
  },
  {
    label: "aiservices services.ai host",
    res: ["azure-ai-7000", "llm-azure"],
    url: "https://azure-ai-7000.services.ai.azure.com/openai/v1",
    dep: "gpt-5.6-luna",
  },
];

const app = await electron.launch({
  args: ["desktop/main.cjs", `--user-data-dir=${OUT}/live-profile`],
});
const page = await app.firstWindow();
await page.waitForSelector(".app", { timeout: 60_000 });
await page.setViewportSize({ width: 1500, height: 950 });
await page.getByRole("button", { name: "More" }).click();
await page
  .getByRole("group", { name: "More" })
  .getByRole("button", { name: "Generate" })
  .click();
await page.waitForSelector("#panel-generate");
await page.getByRole("combobox", { name: "Engine" }).selectOption("remote");

const field = (label: string) =>
  page.locator(".ai-server-field", { hasText: label }).locator("input").first();
const openSettings = async () => {
  if ((await page.locator(".ai-server[open]").count()) === 0)
    await page.locator(".ai-server summary").click();
};

let i = 0;
for (const c of CASES) {
  i++;
  await openSettings();
  await page.getByRole("button", { name: "Add service" }).click();
  await field("Name").fill(c.label);
  await page.getByRole("combobox", { name: "Kind of service" }).selectOption("azure");
  await field("Address").fill(c.url);
  await field("Address").press("Tab");
  await field("API key").fill(keyOf(c.res[0], c.res[1]));
  await field("API key").press("Enter");
  await page.locator('[data-saved="true"]').first().waitFor({ timeout: 15_000 });
  await field("Deployment").fill(c.dep);
  await field("Deployment").press("Tab");
  await page.getByRole("button", { name: "Check connection" }).click();
  await page.waitForSelector(".ai-server-status[data-state]", { timeout: 60_000 });
  const status = page.locator(".ai-server-status[data-state]").first();
  console.log(
    `[${c.label}] check: ${await status.getAttribute("data-state")} — ${await status.textContent()}`,
  );
  await page.screenshot({ path: `${OUT}/live/${i}-settings.png` });

  const before = await page.locator(".ai-assistant").count();
  const started = Date.now();
  await page
    .locator(".ai-composer textarea")
    .fill("aggiungi un database Postgres collegato a Process request");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForFunction(
    (n) => document.querySelectorAll(".ai-assistant.done, .ai-assistant.error").length > n,
    before,
    { timeout: 180_000 },
  );
  const last = page.locator(".ai-assistant").last();
  console.log(
    `[${c.label}] turn: ${await last.getAttribute("class")} in ${((Date.now() - started) / 1000).toFixed(1)}s\n${await last.textContent()}\n`,
  );
  await page.screenshot({ path: `${OUT}/live/${i}-answer.png` });
  await page
    .getByRole("button", { name: "New conversation" })
    .click()
    .catch(() => {});
}
await app.close();
