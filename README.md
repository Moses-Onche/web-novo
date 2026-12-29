# web-novo

A demo page that loads a network of two AI agents and runs it in the visitor's browser. It follows
the project's draft worldwide agentic web specification, profile 0.3.

## Run it

You need Node.js 20 or later. There is nothing to install.

```bash
npm start
```

Open http://127.0.0.1:8080 and ask a question. Set `PORT` to use another port.

The page starts with a mock model that runs in the browser. It passes your question from agent to
agent and repeats what the tool found, so it proves the wiring, not the quality of real answers. To
use a real model, open **AI model settings** and enter your own provider and key. The key stays in the
page's memory and is sent only to that provider.

## How it works

1. The page reads `site/agent-manifest.json`, then the network in `site/harbour_guide.network.json`.
2. The `guide` agent passes the question to `services_expert`.
3. `services_expert` calls one tool, `search_services`, over MCP at `/mcp` on the same server.
4. The result goes back through both agents to the page, which also lists each step.

The agents run on files copied unmodified from [nsDeploy](site/vendor/nsdeploy/README.md), under the
Apache License 2.0. `server.js` serves the page and the tool. It never calls a model or sees a key.

## Test it

```bash
npm test
npm ci && npx playwright install chromium && npm run test:browser
```

## Limits

- Harbour Town and its services are made up as an example.
- Hosting needs a server for `/mcp`, so a file-only host is not enough.
- nsDeploy refuses a real model without a visitor's key. A default model paid for by the site, as
  section 4 of the specification describes, needs a change there or a server route.
- nsDeploy ignores the `tools` list that restricts an MCP server's tools. This server has only one.
- Loading a second site's agents is not part of this demo. The page declines every such request.
