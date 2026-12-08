# pi-tool-opt

Pi 工具优化扩展。

## 功能

- **read 工具增强**：图片方向/缩放等处理
- **bash 默认超时**：模型未传 `timeout` 时，默认 30 秒；显式传入时以模型为准

## 与其他 `read` 扩展共用

`pi-tool-opt` 默认接管内置 `read`。在 Pilo SSH 工作区中会自动让出 `read`，保留远端读取和 `bash` 默认超时。

如果还有其他扩展也接管 `read`，可以把下面的配置合并到 `~/.pi/agent/settings.json`（设置了 `PI_CODING_AGENT_DIR` 时使用该目录下的 `settings.json`），然后执行 `/reload` 或重启 Pi：

```json
{
  "toolOpt": {
    "overrideRead": false
  }
}
```

关闭后，`pi-tool-opt` 不再注册 `read`，由另一个扩展或 Pi 内置工具提供；`bash` 默认超时仍然生效。

## 目录

- `src/`：扩展源码
- `extensions/`：包入口
- `.pi/extensions/`：项目内自动发现入口
- `.pi/settings.json`：项目级 pi 配置

## 开始

```bash
pnpm install
pnpm check
```
