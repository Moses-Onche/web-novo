// Checks the spec asks for (section 3.1) that nsDeploy's own validation leaves out.
// Run it after the network loads and before any model call.
export function checkNetwork(config, entry, chosenFrontAgent) {
  const names = (config.tools || []).map((agent) => agent.name);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  if (duplicate) throw new Error(`The network defines '${duplicate}' more than once.`);
  if (!names.includes(entry.front_man)) {
    throw new Error(`The manifest's front agent '${entry.front_man}' is not in the network.`);
  }
  // nsDeploy picks the first agent that has instructions and ignores the manifest's choice.
  if (chosenFrontAgent !== entry.front_man) {
    throw new Error(`The runtime would start '${chosenFrontAgent}', but the manifest names '${entry.front_man}'.`);
  }
}
