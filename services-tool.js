// The demo's one tool, served over MCP. The data is made up.

const SERVICES = [
  { name: "Harbour Library", keywords: ["library", "book", "books", "study"], hours: "Mon-Sat 09:00-18:00", address: "2 Quay Street" },
  { name: "Harbour Pharmacy", keywords: ["pharmacy", "medicine", "chemist"], hours: "Daily 08:00-20:00", address: "14 Mast Lane" },
  { name: "Ferry Ticket Office", keywords: ["ferry", "boat", "ticket", "tickets"], hours: "Daily 06:30-21:00", address: "Pier 1" },
];

export const TOOL = {
  name: "search_services",
  description: "Searches Harbour Town services and returns their opening hours and addresses.",
  inputSchema: {
    type: "object",
    properties: { query: { type: "string", description: "What to look for, such as 'pharmacy'" } },
    required: ["query"],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
};

export function searchServices(query) {
  const words = new Set(query.toLowerCase().match(/[a-z]+/g) || []);
  const found = SERVICES.filter((service) => service.keywords.some((keyword) => words.has(keyword)));
  if (!found.length) return "No matching service found.";
  return found.map((s) => `${s.name}: open ${s.hours}, at ${s.address}.`).join("\n");
}

// Answers one JSON-RPC message. Returns null for a notification, which gets no reply.
export function handleMcp(message) {
  if (message?.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return { jsonrpc: "2.0", id: message?.id ?? null, error: { code: -32600, message: "Invalid request" } };
  }
  if (message.id === undefined) return null;
  const reply = (result) => ({ jsonrpc: "2.0", id: message.id, result });
  const fail = (code, text) => ({ jsonrpc: "2.0", id: message.id, error: { code, message: text } });

  switch (message.method) {
    case "initialize":
      return reply({
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "harbour-services", version: "0.0.0" },
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: [TOOL] });
    case "tools/call": {
      if (message.params?.name !== TOOL.name) return fail(-32602, "Unknown tool");
      const args = message.params.arguments;
      const valid = args && Object.keys(args).length === 1 && typeof args.query === "string" && args.query.length <= 2000;
      if (!valid) {
        return reply({ isError: true, content: [{ type: "text", text: "Expected only 'query', a string of up to 2000 characters." }] });
      }
      return reply({ content: [{ type: "text", text: searchServices(args.query) }] });
    }
    default:
      return fail(-32601, "Method not found");
  }
}
