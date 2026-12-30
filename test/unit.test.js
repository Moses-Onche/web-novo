import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { checkNetwork } from "../site/check-network.js";
import { parseHocon } from "../site/vendor/nsdeploy/hocon.js";
import { AgentNetwork, validateNetwork } from "../site/vendor/nsdeploy/kernel.js";
import { createDemoServer } from "../server.js";

const site = new URL("../site/", import.meta.url);
const read = (path) => readFile(new URL(path, site), "utf8");
const agent = (name, tools = []) => ({ name, instructions: "Help", function: { description: name }, tools });

test("vendored nsDeploy files match their checksums", async () => {
  const lines = (await read("vendor/nsdeploy/SHA256SUMS")).trim().split("\n");
  assert.ok(lines.length > 20);
  for (const line of lines) {
    const [sum, name] = line.split(/\s+/);
    const actual = createHash("sha256").update(await readFile(new URL(`vendor/nsdeploy/${name}`, site))).digest("hex");
    assert.equal(actual, sum, name);
  }
});

test("the published network is valid and has two agents", async () => {
  const [entry] = JSON.parse(await read("agent-manifest.json")).networks;
  const network = new AgentNetwork(parseHocon(await read(entry.hocon)), entry.name);
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.config.tools.length, 2);
  checkNetwork(network.config, entry, network.findFrontMan());
});

test("malformed networks are rejected", () => {
  const entry = { front_man: "a" };
  assert.throws(() => checkNetwork({ tools: [agent("a"), agent("b"), agent("b")] }, entry, "a"), /more than once/);
  assert.throws(() => checkNetwork({ tools: [agent("b")] }, entry, "b"), /not in the network/);
  assert.throws(() => checkNetwork({ tools: [agent("b"), agent("a")] }, entry, "b"), /manifest names/);
  assert.match(validateNetwork(new AgentNetwork({ tools: [agent("a", ["gone"])] }, "n")).errors[0], /missing tool 'gone'/);
});

test("the server limits who can call the tool and what it serves", async (t) => {
  const server = createDemoServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, headers = {}) => fetch(`${base}/mcp`, { method: "POST", body, headers });
  const call = async (args) => {
    const response = await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_services", arguments: args } }));
    return (await response.json()).result;
  };

  assert.match((await call({ query: "Is the library open?" })).content[0].text, /Harbour Library/);
  assert.equal((await call({ query: "zoo" })).content[0].text, "No matching service found.");
  assert.equal((await call({ query: 5 })).isError, true);
  assert.equal((await call({ query: "ferry", extra: 1 })).isError, true);

  assert.equal((await post("{}", { Origin: "https://other.example" })).status, 403);
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 200);
  assert.equal((await post("x".repeat(70_000))).status, 413);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404);

  const manifest = await fetch(`${base}/agent-manifest.json`);
  assert.equal(manifest.headers.get("access-control-allow-origin"), "*");
  assert.equal(manifest.headers.get("cross-origin-resource-policy"), "cross-origin");
  const page = await fetch(base);
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'.*require-trusted-types-for 'script'/);
  assert.equal(page.headers.get("cross-origin-resource-policy"), "same-origin");
});
