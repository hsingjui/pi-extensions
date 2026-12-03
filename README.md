# pi-extensions

Pi Coding Agent 个人扩展仓库。

## 包含

| 包 | 说明 |
|---|---|
| `packages/cc-ui` | TUI 界面增强（含 12 个精选 themes：6 dark + 6 light） |
| `packages/cache-keepalive` | 空闲会话保持模型提示缓存 |
| `packages/handoff` | 任务交接扩展 |
| `packages/mystatusline` | 自定义状态栏 |
| `packages/notify` | 任务结束等待输入时的终端系统通知 |
| `packages/custom-response-ws` | OpenAI Responses WebSocket API 适配器 |
| `packages/oai-compact` | 压缩优化 |
| `packages/stream-retry` | Pi 对话流卡住时自动中止，未收到输出则重试一次 |
| `packages/tool-opt` | 工具优化（图片处理等） |

## 安装

整体安装：

```bash
pi install git:github.com/hsingjui/pi-extensions
```

用 `pi config` 交互式勾选要启用的扩展（连带 skills/themes）。

### 流式重试

启用扩展后，默认对经过 Pi `ModelRuntime.streamSimple` 的所有聊天模型生效，不限 provider 或协议。OpenAI Chat Completions、Responses（含 `custom-response-ws`）、Anthropic Messages、Gemini 等继续使用原来的适配器，扩展不改认证、传输或 `models.json`。不处理后台缓存保温、图像生成、分类或绕过该调用路径的请求，例如自定义 WebSocket 压缩。

也可以单独加载：

```bash
pi -e ./packages/stream-retry/extensions/pi-stream-retry.ts --model pivia/deepseek-flash
```

默认连续 85 秒没有正文、思考或工具调用事件时，向当前模型请求发出取消信号。还没收到任何此类输出时，仅在原请求结束后重试一次；已经收到输出时，保留内容并提示中止，不重放。HTTP 响应头不算模型输出，手动停止不会触发重试。自定义适配器须遵守 Pi 的流事件契约并响应取消信号，否则扩展不能保证按时结束请求。

要指定模型或调整等待时间，把下面的配置合并到 `~/.pi/agent/settings.json`（设置了 `PI_CODING_AGENT_DIR` 时用该目录的 `settings.json`）：

```json
{
  "streamRetry": {
    "models": ["pivia/deepseek-flash", "my-gateway/deepseek-flash"],
    "idleTimeoutSeconds": 75
  }
}
```

`models` 可省略（覆盖全部），配置后按路由后的 `provider/model` 精确匹配，`[]` 表示禁用。`idleTimeoutSeconds` 为正整数秒数，未设置或无效时使用 85 秒；未设置新键时仍读取旧的 `piviaStreamRetry.idleTimeoutSeconds`。修改后重新加载扩展或重启 Pi。使用 Pilo 的默认停滞保护时，建议保持 85 秒或更低；调高可能让 Pilo 先中止，缩短或跳过重试。

此扩展依赖 Pi 的内部运行时入口（Pi 1.7.0 仍使用该入口），并在会话结束或扩展重载时解除挂接。若升级后入口不可用，扩展会报告未启用，Pi 的原有请求仍可使用。

## 开发

```bash
pnpm install        # 安装子包依赖
pnpm check          # 全部子包类型检查
```

新增扩展：把目录放进 `packages/`，确保有 `extensions/<name>.ts` 入口，然后在根 `package.json` 的 `pi.extensions` 里加一行。

缓存保持配置写入 `~/.pi/agent/settings.json`：

```json
{
  "cacheWarming": "idle",
  "cacheKeepAlive": {
    "models": {
      "anthropic/claude-sonnet-4-5": 3600,
      "openai/gpt-4o": 300
    }
  }
}
```

`models` 的值为缓存秒数；未列出的模型不保持。删除 `models` 可对所有支持提示缓存的模型启用；`force` 默认开启，设置为 `false` 时沿用 Pi 的成本判断。

## 致谢与声明

本仓库各扩展参考了大量开源社区项目（如 Claude Code / CC 风格 statusline 等）的实现思路与代码，在此一并致谢。

本仓库**仅供个人自用**，不提供任何保证；若需分发或商用，请注意遵守所参考项目的开源许可证要求。
