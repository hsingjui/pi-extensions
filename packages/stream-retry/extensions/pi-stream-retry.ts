import { readFileSync } from "node:fs";
import path from "node:path";
import { type AssistantMessageEvent, lazyStream } from "@earendil-works/pi-ai";
import { type ExtensionAPI, getAgentDir, type ModelRuntime } from "@earendil-works/pi-coding-agent";

const DEFAULT_IDLE_TIMEOUT_SECONDS = 85;
const activeHooks = new WeakMap<ModelRuntime, { users: number; restore: () => void }>();

type RetrySettings = { idleTimeoutSeconds: number; models?: string[] };

function loadSettings(): RetrySettings {
	try {
		const settings = JSON.parse(readFileSync(path.join(getAgentDir(), "settings.json"), "utf8")) as {
			streamRetry?: { idleTimeoutSeconds?: unknown; models?: unknown };
			piviaStreamRetry?: { idleTimeoutSeconds?: unknown };
		} | null;
		const seconds = settings?.streamRetry?.idleTimeoutSeconds ?? settings?.piviaStreamRetry?.idleTimeoutSeconds;
		const models = settings?.streamRetry?.models;
		return {
			idleTimeoutSeconds: typeof seconds === "number" && Number.isInteger(seconds) && seconds >= 1 && seconds * 1000 <= 2_147_483_647
				? seconds
				: DEFAULT_IDLE_TIMEOUT_SECONDS,
			models: Array.isArray(models) && models.every((model) => typeof model === "string") ? models : undefined,
		};
	} catch {
		return { idleTimeoutSeconds: DEFAULT_IDLE_TIMEOUT_SECONDS };
	}
}

async function* retryIdleStream(
	openStream: (signal: AbortSignal) => AsyncIterable<AssistantMessageEvent>,
	idleTimeoutSeconds: number,
	requestSignal?: AbortSignal,
): AsyncGenerator<AssistantMessageEvent> {
	attempts: for (let attempt = 0; ; attempt++) {
		const idle = new AbortController();
		const signal = requestSignal ? AbortSignal.any([requestSignal, idle.signal]) : idle.signal;
		const timer = setTimeout(() => idle.abort(), idleTimeoutSeconds * 1000);
		let start: Extract<AssistantMessageEvent, { type: "start" }> | undefined;
		let hasOutput = false;

		try {
			for await (const event of openStream(signal)) {
				if (event.type === "done" || event.type === "error") {
					if (event.type === "error" && idle.signal.aborted && !requestSignal?.aborted) {
						if (!hasOutput && attempt === 0) continue attempts;
						const detail = hasOutput ? "已保留收到的内容，未重发请求。" : "已重试一次，仍无输出。";
						yield {
							type: "error",
							reason: "error",
							error: {
								...event.error,
								stopReason: "error",
								// Keep provider IDs and numbers out of Pi's transient-error matching.
								errorMessage: `模型流超过空闲等待上限。${detail}`,
							},
						};
					} else {
						if (event.type === "done" && !hasOutput && start) yield start;
						yield event;
					}
					return;
				}
				// Adapters may emit start before any output; don't publish it for a discarded attempt.
				if (event.type === "start") {
					start = event;
					continue;
				}
				if (signal.aborted) continue;
				timer.refresh();
				if (!hasOutput) {
					hasOutput = true;
					if (start) yield start;
				}
				yield event;
			}
			throw new Error("模型流未正常结束。");
		} finally {
			clearTimeout(timer);
		}
	}
}

function attachRetry(runtime: ModelRuntime, { idleTimeoutSeconds, models }: RetrySettings): () => void {
	let hook = activeHooks.get(runtime);
	if (!hook) {
		const original = runtime.streamSimple;
		const wrapped: ModelRuntime["streamSimple"] = (model, context, options) => {
			// shortcut: Pi's cache-warming replay has no request kind; use its option signature until Pi exposes one.
			const cacheWarming = options?.disableContinuation === true && options.maxTokens === 1 && options.maxRetries === 0;
			// Virtual requests re-enter streamSimple after routing to a physical model.
			if (cacheWarming || model.api === "pi-virtual" || (models && !models.includes(`${model.provider}/${model.id}`))) {
				return original.call(runtime, model, context, options);
			}
			return lazyStream(model, async () => retryIdleStream(
				(signal) => original.call(runtime, model, context, { ...options, signal }),
				idleTimeoutSeconds,
				options?.signal,
			));
		};
		runtime.streamSimple = wrapped;
		hook = {
			users: 0,
			restore: () => {
				if (runtime.streamSimple === wrapped) runtime.streamSimple = original;
			},
		};
		activeHooks.set(runtime, hook);
	}
	const active = hook;
	active.users++;
	return () => {
		if (--active.users === 0) {
			active.restore();
			activeHooks.delete(runtime);
		}
	};
}

export default function (pi: ExtensionAPI): void {
	const settings = loadSettings();
	let detach: (() => void) | undefined;
	pi.on("session_start", (_event, { modelRegistry }) => {
		if (detach || settings.models?.length === 0) return;
		// shortcut: Pi exposes no public stream middleware, switch to it when available.
		const runtime = Reflect.get(modelRegistry, "runtime") as ModelRuntime | undefined;
		if (typeof runtime?.streamSimple !== "function") {
			throw new Error("pi-stream-retry 无法接入当前 Pi 的模型运行时，空闲重试未启用。");
		}
		detach = attachRetry(runtime, settings);
	});
	pi.on("session_shutdown", () => {
		detach?.();
		detach = undefined;
	});
}
