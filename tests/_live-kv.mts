import { mkdirSync, readFileSync } from "node:fs";
import { _electron as electron } from "playwright";

const OUT = "e2e-out/live";
mkdirSync(OUT, { recursive: true });
const VAULT = `https://${readFileSync("e2e-out/kv-name.txt", "utf8").trim()}.vault.azure.net`;

const app = await electron.launch({
  args: ["desktop/main.cjs", "--user-data-dir=e2e-out/live-kv-profile"],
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

const services = page.locator(".ai-server");
const vaults = page.locator(".ai-vaults");
const field = (scope: typeof services, label: string) =>
  scope.locator(".ai-server-field", { hasText: label }).locator("input").first();

if ((await page.locator(".ai-server[open]").count()) === 0)
  await services.locator("summary").click();
await page.getByRole("button", { name: "Add service" }).click();
await field(services, "Name").fill("Azure via Key Vault");
await page.getByRole("combobox", { name: "Kind of service" }).selectOption("azure");
await field(services, "Address").fill("https://azure-oai-7000.openai.azure.com/openai/v1");

await vaults.locator("summary").click();
await page.getByRole("button", { name: "Add vault" }).click();
await field(vaults, "Name").fill("Archyne test KV");
await field(vaults, "Address").fill(VAULT);

await page
  .getByRole("combobox", { name: "API key · Source" })
  .selectOption({ label: "From the vault Archyne test KV" });
await field(services, "Secret name").fill("openai-key");
await field(services, "Deployment").fill("gpt-4.1-mini");
await field(services, "Deployment").press("Tab");

console.log("check: click Allow in the dialog…");
const t0 = Date.now();
await page.getByRole("button", { name: "Check connection" }).click();
await page.waitForSelector(".ai-server-status[data-state]", { timeout: 300_000 });
const status = services.locator(".ai-server-status[data-state]").first();
console.log(
  `check: ${await status.getAttribute("data-state")} — ${await status.textContent()} (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
);
await page.screenshot({ path: `${OUT}/kv-settings.png` });

for (const request of [
  "aggiungi una cache Redis davanti al Database",
  "collega Show error a un servizio di logging",
]) {
  const before = await page.locator(".ai-assistant.done, .ai-assistant.error").count();
  const started = Date.now();
  if ((await page.locator(".ai-server[open]").count()) > 0) {
    await page.getByRole("button", { name: "Back to the conversation" }).click();
  }
  await page.locator(".ai-composer textarea").fill(request);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForFunction(
    (n) => document.querySelectorAll(".ai-assistant.done, .ai-assistant.error").length > n,
    before,
    { timeout: 300_000 },
  );
  const last = page.locator(".ai-assistant").last();
  console.log(
    `turn: ${await last.getAttribute("class")} in ${((Date.now() - started) / 1000).toFixed(1)}s — ${await last.textContent()}`,
  );
}
await page.screenshot({ path: `${OUT}/kv-answer.png` });
const view = await page.evaluate(() => JSON.stringify({ ...localStorage }));
console.log(`page storage mentions the secret name: ${view.includes("openai-key")}`);
await app.close();
