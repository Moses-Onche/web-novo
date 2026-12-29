import { Engine } from "./vendor/nsdeploy/engine.js";
import { checkNetwork } from "./check-network.js";
import { readMockAnswer } from "./mock-answer.js";

const $ = (id) => document.getElementById(id);
const base = new URL(".", location.href).href.replace(/\/$/, "");
let engine;

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", isError);
}

function setBusy(busy) {
  $("run").disabled = busy;
  $("save-model").disabled = busy;
  $("clear-model").disabled = busy;
}

// Turns a runtime event into a line for the visitor, or null to leave it out.
function describe(event) {
  if (event.phase === "start") {
    if (event.kind === "agent") return `Agent ${event.agent} started`;
    if (event.kind === "model_call") return event.mock ? "Asked the mock model" : `Asked ${event.model} at ${event.routerHost}`;
    if (event.kind === "mcp_call" && event.method === "tools/call") return `Called the tool ${event.args.name}`;
  }
  if (event.phase === "end" && event.status === "error") return `Error in ${event.kind}: ${event.error}`;
  if (event.kind === "composition_limit") return `Stopped by a limit: ${event.reason}`;
  return null;
}

function addStep(event) {
  const text = describe(event);
  if (!text) return;
  const item = document.createElement("li");
  item.textContent = text;
  item.classList.toggle("error", event.status === "error");
  $("steps").append(item);
}

async function load(model = {}) {
  setBusy(true);
  setStatus("Loading the agent network…");
  $("agents").replaceChildren();
  try {
    const next = new Engine({ originUrl: base, ...model });
    // This demo has no third-party services, so refuse any request to contact one.
    next.onConsent = async () => "decline";
    next.onAnswerDelta = (text) => { if (!next.mockLLM) $("answer").textContent += text; };
    next.trace.addEventListener("event", ({ detail }) => addStep(detail));
    const { network, manifest } = await next.loadTop();
    checkNetwork(network.config, manifest.networks[0], network.findFrontMan());

    for (const agent of network.config.tools) {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = agent.name;
      item.append(name, ` ${agent.function.description}`);
      $("agents").append(item);
    }
    engine = next;
    $("model-note").textContent = next.mockLLM
      ? "Using a mock model that runs in this page. It repeats what the tool found and costs nothing."
      : `Using ${model.modelOverride} at ${new URL(model.routerOverride).host}.`;
    setStatus("Ready");
    setBusy(false);
  } catch (error) {
    engine = null;
    setStatus(`Could not load the network: ${error.message}`, true);
    $("save-model").disabled = false;
    $("clear-model").disabled = false;
  }
}

$("ask").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("question").value.trim();
  if (!question || !engine) return;
  setBusy(true);
  setStatus("Running…");
  $("steps").replaceChildren();
  $("answer").textContent = "";
  try {
    const { text } = await engine.runTurn(question);
    if (!text) throw new Error("The agents stopped without an answer.");
    $("answer").textContent = engine.mockLLM ? readMockAnswer(text) : text;
    setStatus("Done");
  } catch (error) {
    setStatus(`The run failed: ${error.message}`, true);
  } finally {
    setBusy(false);
  }
});

// The key stays in this page's memory. It is not stored, and a reload forgets it.
$("model-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await load({
    routerOverride: $("router").value.trim().replace(/\/$/, ""),
    modelOverride: $("model").value.trim(),
    byokKey: $("key").value.trim(),
  });
});

$("clear-model").addEventListener("click", async () => {
  $("model-form").reset();
  await load();
});

load();
