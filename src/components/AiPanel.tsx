import { useEffect, useMemo, useRef, useState } from "react";
import { useGraphStore } from "../store";
import { aiMode } from "../ai/provider";
import {
  browserEngineAvailable,
  hostSynced,
  LOCAL_CONNECTION_ID,
  remoteEngineAvailable,
  useAiEngine,
  type AiEngine,
} from "../ai/engine";
import { hostAi } from "../ai/hostBridge";
import { hasChanges, type DiagramChanges } from "../ai/changes";
import { suggestions } from "../ai/suggest";
import { AiRemoteSettings } from "./AiRemoteSettings";
import {
  isLocalUrl,
  presetOf,
  probeServer,
  SERVER_PRESETS,
  type Reachability,
  type ServerPreset,
  type ServerSettings,
} from "../ai/server";
import { remoteAdvice, serverAdvice } from "../ai/serverAdvice";
import type { AiModel } from "../ai/types";
import { useT } from "../i18n";

/**
 * The Generate panel, as the conversation two people would have about a
 * diagram: what you asked, what became of the drawing, and a composer
 * underneath to ask the next thing.
 *
 * What it deliberately does not do is show you the diagram. The diagram is
 * already on the canvas at full size, and an answer now applies itself there,
 * so a preview here would be a second, smaller copy of the thing being looked
 * at — and an "Insert" button would be a button for making your own request
 * take effect. Each exchange carries its own way back instead, which is the
 * part that actually needed a control.
 */
export function AiPanel() {
  const turns = useGraphStore((s) => s.aiTurns);
  const model = useGraphStore((s) => s.aiModel);
  const modelStatus = useGraphStore((s) => s.aiModelStatus);
  const setModel = useGraphStore((s) => s.setAiModel);
  const send = useGraphStore((s) => s.aiGenerate);
  const cancel = useGraphStore((s) => s.aiCancel);
  const undoTurn = useGraphStore((s) => s.aiUndoTurn);
  const clear = useGraphStore((s) => s.aiClear);
  const engine = useAiEngine((s) => s.engine);
  const setEngine = useAiEngine((s) => s.setEngine);
  const server = useAiEngine((s) => s.server);
  const remote = useAiEngine((s) => s.connections.find((c) => c.id === s.connectionId) ?? null);
  const [request, setRequest] = useState("");
  const t = useT();

  const mode = aiMode();
  const working = (turns[turns.length - 1]?.state ?? null) === "working";
  const onServer = engine === "server";
  const onRemote = engine === "remote";
  const onBrowser = engine === "browser";
  // Sending with no model chosen would only come back as an error, so the
  // composer waits for one instead.
  const ready = onServer ? server.model !== "" : onRemote ? !!remote?.model : true;
  const engines: AiEngine[] = [
    ...(browserEngineAvailable() ? (["browser"] as const) : []),
    "server",
    ...(remoteEngineAvailable() ? (["remote"] as const) : []),
  ];

  // The settings and the conversation take turns: open, the settings have the
  // whole panel (styles.css, .ai-chat:has(.ai-server[open])); this closes them.
  const settings = useRef<HTMLDivElement>(null);
  const backToConversation = () => {
    const details = settings.current?.querySelector<HTMLDetailsElement>(
      ":scope > details.ai-server",
    );
    if (!details) return;
    details.open = false;
    details.querySelector("summary")?.focus();
  };

  // What to ask, from the diagram on screen, while nothing has been asked.
  const kind = useGraphStore((s) => s.kind);
  const nodes = useGraphStore((s) => s.nodes);
  const suggested = useMemo(() => suggestions(kind, nodes), [kind, nodes]);
  const composer = useRef<HTMLTextAreaElement>(null);

  const run = () => {
    if (!request.trim() || !ready) return;
    // The document behind the request never changes hands here: the store
    // reads it at send time, so a follow-up edits the diagram on screen now.
    void send(request);
    setRequest("");
  };

  return (
    <div className="ai-panel ai-chat">
      <div className="ai-header">
        {engines.length > 1 && (
          <label className="ai-model">
            {t("ai.engine")}
            <select
              value={engine}
              aria-label={t("ai.engine")}
              disabled={working}
              onChange={(e) => setEngine(e.target.value as AiEngine)}
            >
              {engines.includes("browser") && (
                <option value="browser">{t("ai.engineBrowser")}</option>
              )}
              <option value="server">{t("ai.engineServer")}</option>
              {engines.includes("remote") && (
                <option value="remote">{t("ai.engineRemote")}</option>
              )}
            </select>
          </label>
        )}
        {onBrowser && (
          <label className="ai-model">
            {t("ai.model")}
            <select
              value={model}
              aria-label={t("ai.model")}
              disabled={working}
              onChange={(e) => setModel(e.target.value as AiModel)}
            >
              <option value="qwen2.5-coder-0.5b">{t("ai.modelSmall")}</option>
              <option value="qwen2.5-coder-1.5b">{t("ai.modelLarge")}</option>
            </select>
          </label>
        )}
        <button
          type="button"
          className="editor-action ai-new"
          title={t("ai.newHint")}
          disabled={working || turns.length === 0}
          onClick={clear}
        >
          {t("ai.new")}
        </button>
      </div>

      {(onServer || onRemote) && (
        <div className="ai-settings" ref={settings}>
          {onServer && <ServerSettingsBlock disabled={working} />}
          {onRemote && <AiRemoteSettings disabled={working} />}
          <button
            type="button"
            className="editor-action ai-settings-done"
            onClick={backToConversation}
          >
            {t("ai.settingsDone")}
          </button>
        </div>
      )}

      {onBrowser && mode === "local" && modelStatus.state !== "idle" && (
        <div
          className={`ai-model-status ai-model-status--${modelStatus.state}`}
          role="status"
          data-device={modelStatus.state === "ready" ? modelStatus.device : undefined}
        >
          {modelStatus.state === "downloading" && (
            <span>
              {t("ai.downloading", {
                percent: modelStatus.percent === null ? "…" : String(modelStatus.percent),
              })}
              {modelStatus.file ? ` — ${modelStatus.file}` : ""}
            </span>
          )}
          {modelStatus.state === "warming" && <span>{t("ai.warming")}</span>}
          {modelStatus.state === "ready" && <span>{t("ai.ready")}</span>}
          {modelStatus.state === "error" && (
            <span className="ai-model-error">
              {t("ai.localError", { error: modelStatus.error })}
            </span>
          )}
        </div>
      )}

      {/* A tabstop, because it scrolls: with the settings open it can be a few
          lines tall, and the keyboard must be able to read past the fold.
          A region, not a log: a log would read every streamed token aloud. */}
      <div className="ai-thread" tabIndex={0} role="region" aria-label={t("ai.thread")}>
        {turns.length === 0 && (
          <>
            <p className="ai-seed">{t("ai.seed")}</p>
            {/* A first request a click away, in the diagram's own words. */}
            <div className="ai-suggestions" role="group" aria-label={t("ai.suggestTitle")}>
              <p className="ai-suggestions-title">{t("ai.suggestTitle")}</p>
              {suggested.map((s) => {
                const text = t(s.key, s.params);
                return (
                  <button
                    key={text}
                    type="button"
                    className="ai-suggestion"
                    disabled={working || !ready}
                    onClick={() => {
                      setRequest(text);
                      composer.current?.focus();
                    }}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
          </>
        )}
        {turns.map((turn) => (
          <div className="ai-turn" key={turn.id}>
            <div className="ai-bubble ai-user">{turn.request}</div>
            <div className={`ai-bubble ai-assistant ${turn.state}`}>
              {turn.state === "working" && (
                <p className="ai-status" role="status">
                  <span className="ai-spinner" aria-hidden="true" />
                  {turn.attempts > 1 ? t("ai.retrying") : t("ai.generating")}
                </p>
              )}
              {turn.state === "error" && (
                <p className="ai-error">
                  {/* An error status is shown as the service gave it — its
                      own words say more than a generic line could. */}
                  {!turn.reason || turn.reason === "http"
                    ? t("ai.failed", { error: turn.error ?? "" })
                    : onRemote
                      ? remoteAdvice(t, turn.reason, remote?.baseUrl ?? "", {
                          problem: turn.error ?? undefined,
                        })
                      : serverAdvice(t, turn.reason, server.baseUrl)}
                </p>
              )}
              {turn.state === "done" && <ChangeSummary changes={turn.changes} />}
              {/* Only while this exchange is still the one that put the
                  current drawing there; once taken back, there is nothing
                  left for the button to undo. */}
              {turn.state === "done" && turn.codeBefore !== null && (
                <div className="ai-actions">
                  <button
                    type="button"
                    title={t("ai.undoTurnHint")}
                    onClick={() => undoTurn(turn.id)}
                  >
                    {t("ai.undoTurn")}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="ai-composer">
        <textarea
          ref={composer}
          className="ai-request"
          rows={2}
          value={request}
          placeholder={
            ready
              ? t("ai.placeholder")
              : onRemote
                ? t("ai.remoteNeedsModel")
                : t("ai.serverNeedsModel")
          }
          disabled={working || !ready}
          onChange={(e) => setRequest(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              run();
            }
          }}
        />
        {working ? (
          <button
            type="button"
            className="primary ai-send"
            title={t("ai.cancelHint")}
            onClick={cancel}
          >
            {t("ai.cancel")}
          </button>
        ) : (
          <button
            type="button"
            className="primary ai-send"
            title={t("ai.sendHint")}
            disabled={!request.trim() || !ready}
            onClick={run}
          >
            {t("ai.send")}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Where the local server is and which of its models to use, folded away once
 * a model is chosen: the setting is made once and then the conversation is
 * the point. The connection is checked as soon as the block opens and on
 * every preset, so the model list is never typed by hand and a refusal is
 * explained before a request is ever sent.
 */
/** How many changes an answer lists before it says "and N more". */
const SHOWN_CHANGES = 8;

/**
 * What an answer changed, said in the conversation: added, renamed and
 * removed nodes and connections, by their labels — a new one a click away on
 * the canvas. The canvas marks the same ones until the next thing done there.
 */
function ChangeSummary({ changes }: { changes: DiagramChanges | null | undefined }) {
  const t = useT();
  const show = useGraphStore((s) => s.aiShowChange);
  if (changes === undefined) {
    return (
      <p className="ai-applied" role="status">
        {t("ai.applied")}
      </p>
    );
  }
  if (changes === null || !hasChanges(changes)) {
    return (
      <p className="ai-applied" role="status">
        {changes === null ? t("ai.changesRedrawn") : t("ai.changesNone")}
      </p>
    );
  }
  const gone = new Set(changes.removedNodes.map((n) => n.id));
  type Item = {
    kind: "added" | "renamed" | "removed";
    text: string;
    target?: { node: string } | { source: string; target: string };
  };
  const link = (e: { from: string; to: string; label: string }) =>
    e.label ? `${e.from} → ${e.to} (${e.label})` : `${e.from} → ${e.to}`;
  const items: Item[] = [
    ...changes.addedNodes.map((n) => ({
      kind: "added" as const,
      text: n.label,
      target: { node: n.id },
    })),
    ...changes.addedEdges.map((e) => ({
      kind: "added" as const,
      text: link(e),
      target: { source: e.source, target: e.target },
    })),
    ...changes.renamedNodes.map((n) => ({
      kind: "renamed" as const,
      text: `${n.was} → ${n.label}`,
      target: { node: n.id },
    })),
    ...changes.removedNodes.map((n) => ({ kind: "removed" as const, text: n.label })),
    // A removed node takes its connections with it; saying each is noise.
    ...changes.removedEdges
      .filter((e) => !gone.has(e.source) && !gone.has(e.target))
      .map((e) => ({ kind: "removed" as const, text: link(e) })),
  ];
  const marks = { added: "+", renamed: "✎", removed: "−" };
  const words = {
    added: t("ai.changeAdded"),
    renamed: t("ai.changeRenamed"),
    removed: t("ai.changeRemoved"),
  };
  return (
    <div className="ai-changes" role="status">
      <p className="ai-changes-title">{t("ai.changesTitle")}</p>
      <ul>
        {items.slice(0, SHOWN_CHANGES).map((item, i) => (
          <li key={i} className={`ai-change ai-change--${item.kind}`}>
            <span className="ai-change-mark" aria-hidden="true">
              {marks[item.kind]}
            </span>
            <span className="visually-hidden">{words[item.kind]}: </span>
            {item.target ? (
              <button
                type="button"
                className="ai-change-link"
                title={t("ai.changeShow")}
                onClick={() => show(item.target!)}
              >
                {item.text}
              </button>
            ) : (
              <span className="ai-change-text">{item.text}</span>
            )}
          </li>
        ))}
      </ul>
      {items.length > SHOWN_CHANGES && (
        <p className="ai-changes-more">
          {t("ai.changesMore", { count: items.length - SHOWN_CHANGES })}
        </p>
      )}
    </div>
  );
}

/**
 * Check the local server — through the host when there is one, which has no
 * CORS to satisfy, and directly from the page otherwise. Only ever a loopback
 * address: the local engine must not become a way to reach anything else.
 */
async function probeLocal(server: ServerSettings): Promise<Reachability> {
  const ai = hostAi();
  if (!ai || !isLocalUrl(server.baseUrl)) return probeServer(server);
  await hostSynced();
  const result = await ai.probe(LOCAL_CONNECTION_ID);
  return result.state === "invalid" || result.state === "vault"
    ? { state: "not-local" }
    : result;
}

function ServerSettingsBlock({ disabled }: { disabled: boolean }) {
  const server = useAiEngine((s) => s.server);
  const setServer = useAiEngine((s) => s.setServer);
  const [address, setAddress] = useState(server.baseUrl);
  // Starts as "checking": the block checks the saved address as it opens.
  const [result, setResult] = useState<Reachability | "checking">("checking");
  const t = useT();

  // Only the last question asked is answered: a server that takes its time,
  // asked as the block opened, put its models under an address typed since.
  const asked = useRef(0);
  const ask = async (settings: ServerSettings) => {
    const turn = ++asked.current;
    const answer = await probeLocal(settings);
    if (turn === asked.current) setResult(answer);
  };

  const check = async (baseUrl: string) => {
    setResult("checking");
    await ask({ ...useAiEngine.getState().server, baseUrl });
  };

  useEffect(() => {
    void ask(useAiEngine.getState().server);
  }, []);

  const commitAddress = (baseUrl: string) => {
    const trimmed = baseUrl.trim();
    setAddress(trimmed);
    if (trimmed === server.baseUrl) return;
    setServer({ baseUrl: trimmed, model: "" });
    void check(trimmed);
  };

  const models = result !== "checking" && result.state === "ok" ? result.models : [];
  // A model chosen earlier stays selectable even if the server does not list
  // it right now (not loaded yet, server still starting).
  const options =
    server.model && !models.includes(server.model) ? [server.model, ...models] : models;
  // A model the server only relays to a cloud service is still offered —
  // choosing it is the person's call — but never without saying so, because
  // "the diagram stays on this computer" would then be untrue.
  const remote = result !== "checking" && result.state === "ok" ? result.remote : [];
  const isCloud = (id: string) => remote.includes(id) || /[-:]cloud$/i.test(id);

  return (
    <details className="ai-server" open={!server.model}>
      <summary>
        {t("ai.serverSummary", { model: server.model || t("ai.serverNoModel") })}
      </summary>
      <p className="ai-server-hint">{t("ai.serverHint")}</p>
      <div className="ai-server-presets">
        {(Object.keys(SERVER_PRESETS) as ServerPreset[]).map((key) => (
          <button
            key={key}
            type="button"
            className="editor-action"
            aria-pressed={presetOf(server.baseUrl) === key}
            disabled={disabled}
            onClick={() => commitAddress(SERVER_PRESETS[key].baseUrl)}
          >
            {SERVER_PRESETS[key].label}
          </button>
        ))}
      </div>
      <label className="ai-server-field">
        {t("ai.serverAddress")}
        <input
          type="url"
          value={address}
          spellCheck={false}
          disabled={disabled}
          onChange={(e) => setAddress(e.target.value)}
          onBlur={(e) => commitAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitAddress(e.currentTarget.value);
          }}
        />
      </label>
      <label className="ai-server-field">
        {t("ai.serverModel")}
        <select
          value={server.model}
          aria-label={t("ai.serverModel")}
          disabled={disabled || options.length === 0}
          onChange={(e) => setServer({ model: e.target.value })}
        >
          <option value="" disabled>
            {t("ai.serverPickModel")}
          </option>
          {options.map((id) => (
            <option key={id} value={id}>
              {isCloud(id) ? t("ai.serverCloudTag", { model: id }) : id}
            </option>
          ))}
        </select>
      </label>
      {server.model && isCloud(server.model) && (
        <p className="ai-server-status ai-server-cloud" role="note">
          {t("ai.serverCloudWarning")}
        </p>
      )}
      <div className="ai-server-check">
        <button
          type="button"
          className="editor-action"
          disabled={disabled || result === "checking"}
          onClick={() => void check(server.baseUrl)}
        >
          {result === "checking" ? t("ai.serverChecking") : t("ai.serverCheck")}
        </button>
        {result !== "checking" && (
          <p
            className={`ai-server-status ai-server-status--${result.state}`}
            role="status"
            data-state={result.state}
          >
            {result.state === "ok"
              ? result.models.length > 0
                ? t("ai.serverOk", { count: result.models.length })
                : t("ai.serverOkEmpty")
              : serverAdvice(
                  t,
                  result.state,
                  server.baseUrl,
                  result.state === "http" ? result.status : undefined,
                )}
          </p>
        )}
      </div>
    </details>
  );
}
