import { readFileSync } from "node:fs";
import path from "node:path";
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerBashDefaultTimeout } from "./bash-timeout.js";

function shouldOverrideRead(): boolean {
	try {
		const settings = JSON.parse(readFileSync(path.join(getAgentDir(), "settings.json"), "utf8")) as {
			toolOpt?: { overrideRead?: unknown };
		} | null;
		return settings?.toolOpt?.overrideRead !== false;
	} catch {
		return true;
	}
}

export default async function (pi: ExtensionAPI) {
	registerBashDefaultTimeout(pi);
	// Pilo SSH owns read so file access stays on the remote host.
	if (process.env.PILO_SSH_WORKSPACE_CONFIG || !shouldOverrideRead()) return;

	const { createReadToolDefinition } = await import("./read-tool.js");
	pi.registerTool(createReadToolDefinition(process.cwd()));
}
