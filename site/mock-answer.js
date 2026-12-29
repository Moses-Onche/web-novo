const PREFIX = "(mock summary) Based on the tools I consulted: ";

// nsDeploy's mock model repeats each agent's reply with its JSON wrapper. This unwraps the text
// inside, and returns anything it does not recognise unchanged.
export function readMockAnswer(text) {
  if (!text.startsWith(PREFIX)) return text;
  const inner = text.slice(PREFIX.length);
  try {
    const reply = JSON.parse(inner);
    if (typeof reply.text === "string") return readMockAnswer(reply.text);
  } catch {
    // Not a wrapped agent reply, so it is the tool's own text.
  }
  return inner;
}
