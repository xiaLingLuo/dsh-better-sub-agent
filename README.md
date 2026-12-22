# better-subagent（更好的子代理）

[English](README_en.md) | 中文

### 为了简单的安装，只需要将以下提示词直接发给你大肥鱼即可：

`查看这个仓库 https://github.com/xiaLingLuo/dsh-better-sub-agent ，然后将这个插件安装到本机Deepseek Harness，这是一个 Goal ，持续工作，直到安装完成再通知我。并在通知中以通俗易懂的语言告知我插件的使用方法。`

一个 DeepSeek Harness 插件：把官方的 `subagent` 与 `subagent_fork` 工具替换为**按档位委派**的版本。
用户为四个具名档位各绑定一个具体模型，代理只选择档位，不接触 provider 与 model id。

- 作者：xiaLingLuo
- 许可证：MIT-NC-X-1.0
- 测试版本：`@deepseek-ai/dsh` 0.2.2-rc.5（打包的 Desktop 构建）。更高版本可能移动 `UPSTREAM.md` 中列出的接缝。
- 无需构建：Host 半侧是普通 ESM，Client 半侧是手写的 loader 模块

---

## 概述

官方委派工具接受可选的 `provider` 与 `model`，因此代理可以指名会话有权使用的任意路由。实际效果是把路由决策
交给了模型：模型并不知道各条路由的价格，"为了保险选最强的"也是常见的偏差。

本插件用四个声明式档位替代这一选择：用户在设置面板中为每个档位绑定一个模型，代理看到的只有档位名。

由此得到：

- 代理无法自我抬权，只能在用户定义过的档位中选择；
- 档位名自带明确的"成本 / 能力"约定，比在提示词里塞原始模型 id 更容易推理；
- 会话与日志中不再出现逐次委派的 provider / model 参数。

## 档位

| 档位 | 含义 | 典型任务 |
|---|---|---|
| `cheap` | 成本最低、能力最弱 | 格式化、简单改写、批量重命名、粗略摘要 |
| `flash` | 日常默认档 | 常规改动、单文件重构、检索与归纳 |
| `pro` | 更强也更贵 | 多文件改动、有明确验收标准的实现、需要更多上下文的调试 |
| `max` | 最强也最贵 | 高难度推理、架构级设计、需求模糊时的方案权衡、必须一次做对的场合 |

每个档位只保存一个 `provider/model` 组合，并可附带推理强度。档位可以留空，同一模型也可以绑定到多个档位。

## 依赖与前置条件

- DeepSeek Harness 0.2.2-rc.5 及以上，且挂载了 `spawn` 和 / 或 `fork` 子代理提供方。
- profile 允许安装第三方 bundle。

插件本身不访问任何外部服务、不发网络请求、不处理凭据。路由解析、凭据、baseURL 与重试策略均由 Harness 的
LLM 适配器负责。

## 安装

把包目录作为 bundle 安装并启用：

- **插件 → 添加插件**，选择该目录；或
- 通过 `plugin_manager` 工具的 `install_bundle`，传入绝对目录路径。

启用后需要**新开一个会话**。tier 工具是在 agent 创建时按作用域注册的，激活之前已创建的 agent 仍使用官方工具。

本地链接安装的包无法通过 Node 常规 ESM 解析拿到 Harness 自带的 `@deepseek-ai/*` 包，因此 `index.js` 会自行
定位安装目录：依次尝试 `DSH_INSTALL_DIR`、`process.resourcesPath`、可执行文件旁的 `resources` 目录，并从该锚点
加载 Harness 的 schemastery。相关接缝说明见 `UPSTREAM.md`。

### 修改代码后的生效方式

| 修改的文件 | 生效方式 |
|---|---|
| `index.js`（Host） | 在插件页切换该行，或重启应用 |
| `client.js`（Client） | 刷新页面 |
| 档位设置 | 立即生效，作用于下一条委派 |

## 配置

同一张设置卡片注册在三个位置：

1. **设置 → 更好的子代理**（独立设置页；英文界面为 Settings → Better subagent）
2. 插件页面的"内置插件配置"分组
3. 组合包行上的配置按钮

每行提供模型下拉（数据来自实时模型目录）与可选的推理强度输入（留空即为"默认"），并有保存与放弃修改。文案跟随
应用语言：客户端 locale 服务上注册了中文与英文字典，其他语言回退到英文。

四个绑定保存在 `better-subagent` 设置命名空间中，持久化到 profile 配置层。初始状态：四个档位均未设置。

## 使用

### `subagent`

| 参数 | 必填 | 说明 |
|---|---|---|
| `description` | 是 | 3–5 词的显示标签 |
| `prompt` | 是 | 给全新子代理的完整、自包含任务 |
| `tier` | 是 | `cheap`、`flash`、`pro` 或 `max` |
| `name` | 否 | 子代理名：小写字母、数字、连字符，最多 32 字符；`lead` 保留 |
| `cwd` | 否 | 子代理初始工作目录 |

### `subagent_fork`

参数相同。子代理继承本会话已完成的轮次，`prompt` 只需说明新增内容。

### 未设置的档位

调用未绑定模型的档位不会创建子代理，而是返回：

```
User did not set the model,you may should tell the user.
tier: "pro" is not configured.
```

模型被要求把该情况转告用户，而不是改用其他档位重试。

## 实现方式

1. **按 agent 接管。** 在 `agent/created` 时，插件把 `subagent` 与 `subagent_fork` 注册到该 agent
   的作用域。作用域工具会遮蔽同名的全局工具，无需修改任何 preset；官方委派提示段会自动静默，
   因为它只在自身工具定义是当前可见定义时才输出文本。
2. **系统提示引导。** 注入一段提示，说明四个档位，并要求按任务复杂度、影响面、出错代价与所需推理深度选择；
   同时警告两种偏差：为了"保险"默认 `max`，以及为了省钱默认 `cheap`。
3. **设置实时生效。** 委派时读取当前绑定，因此设置变更作用于下一条委派，包括正在运行的会话。
4. **不处理凭据。** 插件只把 `{ provider, model, reasoningEffort? }` 交给 subagent runtime，由常规 LLM 适配器
   解析路由。
5. **不暴露路由。** 插件不注册任何会返回 provider / model id 的工具。工具结果里只出现档位名或子代理名；
   官方的路由发现工具会按 agent 隐藏。

## 行为与限制

- 激活前创建的 agent 仍使用官方工具，需要新会话。
- 不支持逐次委派单独指定 `agent_preset`。
- 推理强度是带建议值的自由输入（`off`、`low`、`medium`、`high`、`max`）。若所选模型不支持该档位，会在路由
  预检阶段被拒绝并给出可读错误。
- 给 fork 子代理更换路由可能使提供方无法复用继承的会话前缀；官方工具对同类情况有相同说明。
- 任何工具输出都不会暴露 provider / model id：未设置提示只包含档位名，已启动的委派只返回子代理名，
  插件也不注册列表工具。官方的 `list_subagent_models` 会尽量按 agent 隐藏；若 agent 创建时该工具尚未注册，
  它可能保持可见并报告仅父路由的回退结果。
- 上游提供方错误会原样暴露。模型已下架、额度不足或请求被拒时，完成通知中会带有提供方的原始信息；在判断是否为
  插件缺陷之前，可在设置卡片中核对当前绑定。

## 兼容性与升级

DSH 升级可能移动本插件依赖的接缝：工具作用域、`agent/created`、`systemPrompt`、
`subagents.startActivation`、设置的 volatile 语义与客户端 slot。`UPSTREAM.md` 列出了每个接缝以及升级后
应执行的回归清单。

## 项目结构

| 路径 | 作用 |
|---|---|
| `index.js` | Host 半侧：配置 schema、提示段、按 agent 接管、委派执行 |
| `client.js` | Client 半侧：本地化设置卡片 |
| `cordis.patch.yml` | 组合包层：唯一的 Host 行 |
| `locale/en.json`、`locale/zh.json` | 各语言的插件标题、描述与详情链接 |
| `docs/DETAIL.md`、`docs/DETAIL.zh.md` | 各语言的插件详情页 |
| `tools/host-smoke.cjs` | Host 半侧的离线自检脚本 |
| `UPSTREAM.md` | 本插件依赖的 Harness 接缝与升级清单 |
| `LICENSE` | MIT-NC-X-1.0 |

## 开发自检

Host 半侧无需安装即可运行：

```sh
# <dsh node_modules> 为安装目录的 node_modules，例如打包版 Desktop 的
# <install>/resources/app.asar/dsh/node_modules
ELECTRON_RUN_AS_NODE=1 "<harness executable>" tools/host-smoke.cjs "<dsh node_modules>"
```

该脚本会用安装目录中的 schemastery 与工具注册表编译 `index.js`，以桩驱动 `agent/created`，并断言未设置提示、
activation 入参、fork provider 与工具注册数量。它不覆盖真实的作用域遮蔽、客户端卡片与真实模型调用。

## 验证范围

开发期间已在 DSH 0.2.2-rc.5 上验证：

- 按 agent 注册、未设置提示、activation 入参、fork provider 与工具注册数量（离线自检与真实会话）。
- 路由：每个已配置档位的一次委派都到达绑定的 provider 与 model，以子会话请求头为准。
- 设置值持久化到 profile 配置层，并能被 Host 读回。

未覆盖：所有 provider/model 组合的穷举矩阵，以及卡片在全部主题与窗口宽度下的视觉效果。

## 回滚

在**插件**页禁用或移除本 bundle 即可。插件除正常工具调用外不写入任何会话事件，因此官方的 `subagent` 与
`subagent_fork` 行为会立即恢复。档位值仍保留在 profile 配置中，重新启用插件即可继续使用。

## 许可证

MIT-NC-X-1.0，详见 [LICENSE](LICENSE)。

