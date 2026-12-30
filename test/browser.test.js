import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { createDemoServer } from "../server.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const KEY = "test-key-not-real";
const listen = (server) => new Promise((resolve) => {
  server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`));
});

let browser;
let demo;
let base;

before(async () => {
  demo = createDemoServer();
  base = await listen(demo);
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  demo?.close();
});

async function openDemo(t) {
  const page = await browser.newPage();
  t.after(() => page.close());
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  return { page, problems };
}

const status = (page, text) => page.locator("#status", { hasText: text }).waitFor({ timeout: 10_000 });

const ready = (page) => page.locator('#run[aria-disabled="false"]').waitFor({ timeout: 10_000 });

test("two agents and the tool answer a question with the mock model", async (t) => {
  const { page, problems } = await openDemo(t);
  const outside = [];
  page.on("request", (request) => { if (/^http/.test(request.url()) && !request.url().startsWith(base)) outside.push(request.url()); });
  await page.goto(base);
  await ready(page);
  assert.equal(await page.locator("#agents li").count(), 2);

  await page.click("#run");
  await status(page, "The answer is ready.");
  assert.equal(await page.textContent("#answer"), "Harbour Pharmacy: open Daily 08:00-20:00, at 14 Mast Lane.");
  assert.deepEqual(await page.locator("#steps li").allTextContents(), [
    "Agent guide started", "Asked the mock model",
    "Agent services_expert started", "Asked the mock model",
    "Called the tool search_services", "Asked the mock model", "Asked the mock model",
  ]);
  assert.equal(await page.evaluate(() => document.activeElement.id), "run");
  assert.equal(await page.isHidden("#working"), true);
  assert.deepEqual(outside, []);
  assert.deepEqual(problems, []);
});

test("a network with a missing agent stops before any model call", async (t) => {
  const { page } = await openDemo(t);
  await page.route("**/harbour_guide.network.json", (route) => route.fulfill({
    json: { tools: [{ name: "guide", instructions: "Help", function: { description: "x" }, tools: ["gone"] }] },
  }));
  await page.goto(base);
  await status(page, "references missing tool 'gone'");
  assert.equal(await page.isDisabled("#run"), true);
});

test("text and controls have enough contrast in light and dark", async (t) => {
  const { page } = await openDemo(t);
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.goto(base);
    await ready(page);
    const ratios = await page.evaluate(() => {
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      const luminance = (color) => {
        const [r, g, b] = color.match(/[\d.]+/g).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a, b) => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (high + 0.05) / (low + 0.05);
      };
      const page = style("body").backgroundColor;
      document.querySelector("#steps").className = "error";
      return {
        text: contrast(style("body").color, page),
        status: contrast(style("#status").color, page),
        error: contrast(style("#steps").color, page),
        button: contrast(style("#run").color, style("#run").backgroundColor),
        inputBorder: contrast(style("#question").borderTopColor, page),
      };
    });
    for (const [name, ratio] of Object.entries(ratios)) assert.ok(ratio >= (name === "inputBorder" ? 3 : 4.5), `${colorScheme} ${name}: ${ratio}`);
  }
});

// A stand-in for a visitor's own provider. It streams OpenAI-style replies, with split tool arguments.
function createProvider(requests) {
  return createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type" };
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (req.url !== "/v1/chat/completions") return res.writeHead(404, cors).end();
    const sent = JSON.parse(body);
    requests.push({ key: req.headers.authorization, body });
    res.writeHead(200, { ...cors, "Content-Type": "text/event-stream" });
    const write = (delta) => res.write(`data: ${JSON.stringify({ model: "stand-in", choices: [{ delta }] })}\n\n`);
    const result = sent.messages.findLast((message) => message.role === "tool");
    if (result) {
      write({ content: "Found: " });
      write({ content: result.content });
    } else {
      const { name, parameters } = sent.tools[0].function;
      const args = JSON.stringify({ [parameters.required[0]]: "ferry" });
      write({ tool_calls: [{ index: 0, id: "c1", function: { name, arguments: args.slice(0, 5) } }] });
      write({ tool_calls: [{ index: 0, function: { arguments: args.slice(5) } }] });
    }
    res.end("data: [DONE]\n\n");
  });
}

test("a visitor's key goes only to the provider they chose and is not kept", async (t) => {
  const requests = [];
  const provider = createProvider(requests);
  const providerBase = await listen(provider);
  t.after(() => provider.close());
  const { page } = await openDemo(t);
  const elsewhere = [];
  page.on("request", (request) => {
    if (request.url().startsWith(providerBase)) return;
    elsewhere.push(request.url() + JSON.stringify(request.headers()) + (request.postData() || ""));
  });
  await page.goto(base);
  await ready(page);
  await page.click("summary");
  await page.fill("#router", `${providerBase}/v1`);
  await page.fill("#model", "stand-in");
  await page.fill("#key", KEY);
  await page.click("#save-model");
  await page.locator("#model-note", { hasText: "Using stand-in" }).waitFor();
  await page.click("#run");
  await status(page, "The answer is ready.");

  assert.match(await page.textContent("#answer"), /Ferry Ticket Office/);
  assert.equal(requests.length, 4);
  for (const { key, body } of requests) {
    assert.equal(key, `Bearer ${KEY}`);
    assert.ok(!body.includes(KEY));
  }
  assert.ok(elsewhere.length > 0);
  assert.ok(elsewhere.every((request) => !request.includes(KEY)));
  assert.ok(!(await page.textContent("main")).includes(KEY));
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length), 0);
});

test("a provider failure is shown as a failure", async (t) => {
  const { page } = await openDemo(t);
  await page.goto(base);
  await ready(page);
  await page.click("summary");
  await page.fill("#router", `${base}/v1`);
  await page.fill("#model", "stand-in");
  await page.fill("#key", KEY);
  await page.click("#save-model");
  await page.locator("#model-note", { hasText: "Using stand-in" }).waitFor();
  await page.click("#run");
  await status(page, "The run failed");
  assert.equal(await page.textContent("#answer"), "");
});
