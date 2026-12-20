import { mkdirSync } from "node:fs";
import { _electron as electron } from "playwright";

const OUT = process.argv[2];
const FLOW = process.argv[3] ?? "authorization_code"; // or device_code
mkdirSync(`${OUT}/live`, { recursive: true });

const TENANT = "f1febfd8-b70f-42da-9f3d-f044e41f1d92";
const CLIENT = "7a492b68-23a2-4d51-b07b-5878fa42865a";

const app = await electron.launch({
  args: ["desktop/main.cjs", `--user-data-dir=${OUT}/entra-profile`],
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
if ((await page.locator(".ai-server[open]").count()) === 0)
  await page.locator(".ai-server summary").click();

const field = (label: string) =>
  page.locator(".ai-server-field", { hasText: label }).locator("input").first();
await page.getByRole("button", { name: "Add service" }).click();
await field("Name").fill(`Azure Entra (${FLOW})`);
await page.getByRole("combobox", { name: "Kind of service" }).selectOption("azure");
await field("Address").fill("https://azure-oai-7000.openai.azure.com/openai/v1");
await field("Address").press("Tab");
await page.getByRole("combobox", { name: "Authentication" }).selectOption("oauth");
await page.getByRole("combobox", { name: "How to sign in" }).selectOption(FLOW);
await field("Authorization server").fill(`https://login.microsoftonline.com/${TENANT}/v2.0`);
await field("Authorization server").press("Tab");
await field("Client ID").fill(CLIENT);
await field("Client ID").press("Tab");
await field("Scopes").fill("https://ai.azure.com/.default offline_access");
await field("Scopes").press("Tab");
await field("Deployment").fill("gpt-4.1-mini");
await field("Deployment").press("Tab");

await page.getByRole("button", { name: "Sign in", exact: true }).click();
console.log("waiting for the sign-in to finish in the browser…");
const code = page.locator(".ai-oauth-code");
if (FLOW === "device_code") {
  await code.waitFor({ timeout: 60_000 });
  console.log(
    `device code: ${await code.textContent()} — ${await page.locator(".ai-oauth-device").textContent()}`,
  );
}
await page.locator('[data-auth="busy"]').waitFor({ timeout: 30_000 });
await page.locator('[data-auth="busy"]').waitFor({ state: "detached", timeout: 600_000 });
const auth = page.locator("[data-auth]");
console.log(`sign-in: ${await auth.getAttribute("data-auth")} — ${await auth.textContent()}`);
await page.screenshot({ path: `${OUT}/live/entra-${FLOW}-signedin.png` });

await page.getByRole("button", { name: "Check connection" }).click();
await page.waitForSelector(".ai-server-status[data-state]", { timeout: 60_000 });
const status = page.locator(".ai-server-status[data-state]").first();
console.log(
  `check: ${await status.getAttribute("data-state")} — ${await status.textContent()}`,
);

await page
  .locator(".ai-composer textarea")
  .fill("aggiungi una coda Kafka tra Process request e Database");
await page.getByRole("button", { name: "Send", exact: true }).click();
await page.waitForSelector(".ai-assistant.done, .ai-assistant.error", { timeout: 180_000 });
const last = page.locator(".ai-assistant").last();
console.log(`turn: ${await last.getAttribute("class")}\n${await last.textContent()}`);
await page.screenshot({ path: `${OUT}/live/entra-${FLOW}-answer.png` });
await app.close();
