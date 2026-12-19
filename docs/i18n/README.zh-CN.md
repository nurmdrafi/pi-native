<a name="pi-native"></a>

# pi-native

<img src="../../docs/assets/pi-native-mark.svg" alt="pi-native 齿轮与 pi 标志" width="96">

[![stars](https://img.shields.io/github/stars/nurmdrafi/pi-native?label=stars&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/nurmdrafi/pi-native/ci.yml?label=CI&logo=githubactions&logoColor=2088FF&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/nurmdrafi/pi-native?logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/releases)
[![tests](https://img.shields.io/badge/tests-6822-2ea44f?logo=github&logoColor=ffffff&labelColor=181717&style=flat-square)](../../tests/)
[![last commit](https://img.shields.io/github/last-commit/nurmdrafi/pi-native?label=last%20commit&logo=github&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/commits)
[![license](https://img.shields.io/badge/license-MIT-3DA639?logo=opensourceinitiative&logoColor=3DA639&labelColor=24292f&style=flat-square)](../../LICENSE)
[![pi coding agent](https://img.shields.io/badge/pi-coding_agent-000000?logo=github&logoColor=ffffff&labelColor=24292f&style=flat-square)](https://github.com/earendil-works/pi/tree/main/packages/coding-agent)
[![node](https://img.shields.io/badge/node-%E2%A5%BC%2022.19%20%C2%B7%20.nvmrc%2024-5FA04E?logo=nodedotjs&logoColor=5FA04E&labelColor=24292f&style=flat-square)](#quick-start)
[![macOS](https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=ffffff&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![Linux](https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=FCC624&labelColor=24292f&style=flat-square)](../../rules/portability.md)
[![rust](https://img.shields.io/badge/rust-default-000000?logo=rust&logoColor=ffffff&labelColor=24292f&style=flat-square)](#quick-start)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/nurmdrafi/badge.svg)](https://hub.xerj.org/contributors/nurmdrafi)
[![Rex](https://img.shields.io/badge/Rex-optional-555?labelColor=24292f&style=flat-square)](../../docs/subagents.md)
[![contributors](https://img.shields.io/github/contributors/nurmdrafi/pi-native?style=flat-square)](https://github.com/nurmdrafi/pi-native/graphs/contributors)
[![skills](https://img.shields.io/badge/skills-manual-8CA1AF?logo=readthedocs&logoColor=8CA1AF&labelColor=24292f&style=flat-square)](../../docs/skills.md)
![Harness engineering: Codex](../../docs/assets/codex-harness-badge.svg)
[![issues](https://img.shields.io/github/issues/nurmdrafi/pi-native?label=issues&logo=github&logoColor=white&labelColor=24292f&style=flat-square)](https://github.com/nurmdrafi/pi-native/issues)
[![extensions](https://img.shields.io/badge/extensions-ts-555?labelColor=24292f&style=flat-square)](../../extensions/README.md)

[English](../../README.md#pi-native) · [বাংলা](README.bn.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Français](README.fr.md) · [Español](README.es.md)

CI 和发布徽章分别指向仓库默认分支和最新正式发布的版本。

**保留 Pi，减少发送给模型的构建和测试输出。** pi-native 基于官方 [Pi 编程代理](https://github.com/earendil-works/pi)，保留其会话、提供商和技能。Superbash 返回简短预览和退出状态；保存完整输出后，可通过引用恢复缺失行，无需重跑命令。

在[离线搜索测试](#first-task)中，Superbash 从 3,148 字节的结果返回约 800 字节，同时保留完整输出供恢复。

<a href="#quick-start"><picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/benchmark-intro-mobile.svg">
  <img src="../../docs/assets/benchmarks/benchmark-intro.svg" width="680" alt="试用 pi-native：全新设置和现有 Pi 安装。一次配对运行中，未缓存输入 token 少 30.5%，每次通过估算成本低 12.5%，观察中位时间为 12.72 s 对 13.14 s。">
</picture></a>

与 [Microsoft FreeHand](https://github.com/microsoft/FreeHand) 配对的 GPT-6-Luna Low 测试中，两者均通过 24/24。pi-native 使用的总输入和输出 token 更多，测试未证实速度优势。[查看图表和条件](#benchmarks)。

[快速开始](#quick-start) · [功能](#features) · [基准测试](#benchmarks) · [架构](#architecture) · [参考](#reference)

<a name="quick-start"></a>

## <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> 快速开始

<a name="fresh-checkout"></a>

### <img src="https://api.iconify.design/withicons-anime/rocket.svg" height="18" alt="" /> 全新检出

**如果 `~/.pi/agent` 不存在，从这里开始。** 在 macOS 或 Linux 上复制下方命令，获取固定版本的[公开 Superbash 预览](https://github.com/nurmdrafi/pi-native/commit/d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf)并检查先决条件。如果目录已存在，命令会停止。该预览早于持久目标功能；如需带标签的版本，请使用[其自身的 README](https://github.com/nurmdrafi/pi-native/releases/latest)。获取代码需要 Git 和 macOS 或 Linux 主机。构建需要 Node、Rust、C 构建工具和 Pi，详见下方检查。下文功能描述针对当前 README 所在的检出版本。固定预览可能缺少后续功能和测试，包括持久目标和搜索恢复测试。如果 Git 无法获取固定提交，请停止并检查其可用性，再选择其他修订版。不同修订版的功能可能不同。

```sh
destination="$HOME/.pi/agent"
test ! -e "$destination" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$destination" &&
  git -C "$destination" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$destination/scripts/setup.sh" --check
```

检查先决条件后构建预览。只有希望 setup 安装缺失的先决条件时才使用 `--install`；它可能要求 sudo。两种方式都会下载 npm 依赖，并可在检出目录中构建 `rg` 和 `fd`。即使普通 setup 也可能用包管理器安装缺失的 `gh` 或 `jq`。

```sh
cd "$HOME/.pi/agent"
sh scripts/setup.sh
# To provision missing prerequisites instead: sh scripts/setup.sh --install
```

设置成功后，检查安装：

```sh
export PATH="$HOME/.pi/agent/bin:$PATH"
pidoc
```

预期 `pidoc` 没有 **FAIL** 行。然后从项目目录运行 `pi`。需要登录时用 `/login`，用 `/model` 选择模型。要让新 shell 也能使用 `pidoc`，请将 PATH 导出加入 shell 启动文件。如果 setup 或 `pidoc` 报错，读取失败行并在继续前查阅[设置与开发指南](../../docs/development.md#requirements)。

<a name="existing-pi-installation"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 现有 Pi 安装

**不替换现有配置即可试用（本地 macOS 原型）。** 在包含原型且已构建的 pi-native 检出目录中，确保 Node 和 Pi SDK 依赖已可用：

```sh
sh scripts/try-pi-native.sh
```

通过表示临时配置加载了 Superbash，并在禁止联网的情况下验证了一轮脚本工具调用。原型不会复制凭据、编辑 Pi 配置、安装包或联系模型提供商。退出时会清理临时配置。固定公开预览不包含此功能，它也不是全新机器安装或发布版安装程序。

对于现有 pi-native 检出，先检查 `git status` 和修订版，再按常规 Git 流程更新。对于普通 Pi 安装，请保留私人备份，在独立检出中审查设置、指令、扩展和集合，再进行合并调整。Setup 在脚本所在检出目录构建。现有会话和认证仍保存在 Pi 本地存储中。参见[机器本地状态](../../docs/machine-local.md)。

要在不更改 Pi 目录的情况下检查同一公开预览，请选择未使用的路径并运行以下命令。它会检查先决条件，不会激活预览或将其合并到现有配置。

```sh
preview="$HOME/pi-native-preview"
test ! -e "$preview" && git clone --no-checkout https://github.com/nurmdrafi/pi-native.git "$preview" &&
  git -C "$preview" checkout --detach d1f6af4b091b685c3ee25c1f96978d2f36c1dcdf &&
  sh "$preview/scripts/setup.sh" --check
```

更改前，将预览的设置和扩展与自己的配置一起审查。本指南没有自动迁移命令。

审查上述安装影响后，运行 `sh "$preview/scripts/setup.sh"` 构建独立检出。即使没有 `--install`，setup 也可能使用系统包管理器。依赖和原生二进制构建完成后，在不使用现有 Pi 配置或登录的情况下检查启动：

```sh
mkdir -p "$preview/home" "$preview/project"
cd "$preview/project" &&
  printf '%s\n' '{"type":"get_state"}' | \
    HOME="$preview/home" PI_CODING_AGENT_DIR="$preview" PI_OFFLINE=1 \
    pi --agent-dir "$preview" --offline --no-session --mode rpc --no-approve
```

成功响应包含 `"command":"get_state"` 和 `"success":true`。空主目录出现无可用模型警告属正常。此离线检查使用已安装的 Pi 主机、现有本地依赖和 Superbash 二进制。四个原生二进制也使用复制的 Cargo 缓存从固定源码离线构建。直接调用新构建的 Superbash 返回预期文本和退出状态。这些检查未验证依赖的全新安装或经认证的首个任务。要在独立预览中使用提供商，请从项目启动 Pi 并选用预览目录：

```sh
preview="$HOME/pi-native-preview"
pi --agent-dir "$preview"
```

在该会话中使用 `/login` 和 `/model`。其认证和默认会话存储独立于现有 Pi 目录。Pi 仍可能发现用户级技能和受信任项目资源。此交互路径使用相同复用依赖离线打开，未配置模型。尚未通过提供商端到端验证。

`--check` 报告先决条件而不更改机器。`--install` 可安装缺失的系统先决条件、使用包管理器并请求 sudo。macOS 需要可用的命令行工具。Linux 需要 C 编译器、链接器和 make。需要 Node 22.19 或更新、npm、Rust 1.88 或更新、Git、curl 和可解析的 Pi 主机。Setup 构建 Superbash、pidx 和 Docheck 并链接主机 Pi 包。它使用支持 PCRE2 的适当 `rg` 和 `fd`，或安装检出目录内的副本。平台详情见[设置与开发](../../docs/development.md#requirements)。

用 `/login` 登录提供商，用 `/model` 选择已配置的模型。仓库设置选择 `zai/glm-5.3`，思考级别为中等。选择账户可用的提供商。凭据保存在 Pi 本地认证存储中。项目默认询问信任；信任前审查项目指令。Pi 支持用 `--approve` 和 `--no-approve` 控制单次启动。

例如，隔离预览的先决条件检查以下列输出结束。

```text
== optional: Rex is unavailable on this host (needed only for subagents)
== setup prerequisites ready
```

如有需要，在 `~/.zshenv` 或 `~/.bashrc` 中持久保存 PATH 导出。正常的 `pidoc` 不应报告 FAIL 行。诊断缺失命令前，检查 PCRE2、shell PATH 和可选 Rex 支持的警告。

<a name="first-task"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 第一个任务

**登录前检查 Superbash。** 在你构建的 pi-native 检出目录运行：

```sh
./bin/superbash --command 'printf "%s\n" pi-native-ready' --timeout 5
```

在 JSON 结果中寻找 `pi-native-ready` 并检查 `"exit_code":0`。这确认原生 shell 工具已运行。它不调用提供商，也不确认模型能使用工具。如果缺少二进制，请先完成该检出的构建。

**用 Pi 试用。** 在可信项目中，使用已知测试命令，启动所选配置的 `pi`，然后尝试此提示：

> 运行项目中最小的相关测试。报告命令和退出状态
> 若失败，报告首个失败文件和行号。不要编辑任何内容。

有用的回复应给出测试名称和退出状态。通过的测试没有失败文件可报告。如果没有相关测试，请让代理如实说明，不要编造结果。

如果命令输出超过预览容量，请通过已保存输出的引用恢复缺失行，无需重跑测试。

在包含该测试的检出中，[搜索恢复测试](../../benchmark/superbash-search-recovery.mjs) 无需模型即可检查此路径。固定预览不包含它。

```sh
node benchmark/superbash-search-recovery.mjs
```

此测试中，将搜索缩小到已知文件可用一次调用而非两次得到相同的单匹配答案。摘录报告返回字节数，而非提供商 token：

```json
{
  "focusedCase": {
    "broadThenPageBytes": 1398,
    "focusedBytes": 33,
    "broadThenPageCalls": 2,
    "focusedCalls": 1
  }
}
```

已知文件时，定向搜索有效。任务需要所有匹配时，分页读取保存的输出。测试检查完整恢复，并对不完整搜索保留非零退出状态。

<a name="features"></a>

## <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 功能

构建和测试可能产生数页输出，而有用的错误只有几行。例如，让 Pi 运行最接近改动的测试并报告首个失败。Superbash 只运行一次命令，返回有限结果，并可在本地保存完整输出供后续查看。这样证据仍可用，无需一次将整个日志发进对话。会话搜索、浏览器工具和 Rex 工作代理可按需加载。

<a name="available-tools"></a>

### <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> 可用工具

Superbash 是默认面向模型的工具。其他工具可在会话中启用。命令可能先在终端可用，之后其工具模式才进入模型上下文。

此检出在 `settings.json` 中选择 SSE 传输并禁用自动压缩。请针对提供商和长会话审查这些默认值。

[Shell 和权限](#shell-and-permissions) · [历史、目标与交接](#history-goals-and-handoff) · [浏览器和媒体](#browser-and-media) · [Rex 工作代理](#rex-workers) · [命令发现](#commands-and-session-ui) · [宠物](#desktop-pet-controls) · [仪表板](#dashboard-and-private-usage)

<a name="shell-and-permissions"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> Shell 和权限

Superbash 首次使用时启动 Rust 工作进程，并在其存活期间复用。工作进程并发读取 stdout 和 stderr。大结果可在本地保存并附简短预览。提交后若丢失回复，重试前需检查命令的影响。超时和取消针对 shell 进程组。见[执行指南](../../docs/native/superbash.md)。

用 `/extension on permission-gate` 启用[权限控制](../../extensions/README.md#configuring-rules)，再用 `/permissions` 检查规则。它检查 Pi 工具调用，并可在破坏性操作前请求确认。它不提供操作系统沙箱。

<a name="history-goals-and-handoff"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 历史、目标与交接

匹配的历史请求可为该轮启用 pidx。用 `/pidx on` 保持可用，`/pidx status` 检查模式，`/pidx off` 禁用自动查找。它查询本地会话日志，可将大段摘录保存到文件而非内联。数据范围和输出格式见 [pidx](../../docs/native/pidx.md)。

`/goal set <objective>` 在会话分支记录目标。`/goal` 打开交互菜单。状态显示进度、已记录用量和不完整的总计。继续执行可能增加提供商调用。用 `/goal pause` 暂停、`/goal resume` 恢复。`/goal clear` 从当前分支移除目标。中止和提供商错误可能暂停续行以供审查。

交互模式下，`/handoff <goal>` 使用所选模型起草上下文交接。打开新会话前请审查编辑。扩展可在配置的轮次上限每会话提供一次交接。草稿可包含项目上下文。见[扩展行为](../../extensions/README.md#persistent-goals)。

<a name="browser-and-media"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 浏览器和媒体

Chrome 请在 `chrome://inspect/#remote-debugging` 启用远程调试。正常打开 Chrome 并在提示时批准连接。然后使用 `/browser on` 和 `/browser pages`。选择标签页后确认授权，或用 `/browser grant <id>` 按 ID 选择。仅选择标签页不会授予访问权。`/browser pause` 停止新调用，`/browser off` 释放桥接但保持标签页打开。桥接可访问已授权标签页中的登录内容。见[浏览器操作指南](../../extensions/chrome-devtools-mcp/SETUP.md)。

对于已在回环地址运行的应用，`/browser verify http://localhost:3000` 使用项目安装的 Playwright 和支持 `routeWebSocket` 的 Chromium（1.48+）检查桌面和移动视图。`/browser evidence http://localhost:3000` 保存本地产物。

`/media on` 按需加载本地图像查看器；`/media off` 隐藏其模型工具。[媒体预览](../../docs/development.md#local-media-previews) 可独立合并现有图像，无需启动 Pi。

<a name="rex-workers"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> Rex 工作代理

在支持的主机单独安装 Rex 并查看 `rex new --help`。`/subagents <agent> <task>` 为会话启用派生。指定每个工作代理可修改的文件或目录。重叠范围排队，互不重叠的范围可并行。用 `/workers` 检查结果，最后一次跟进后用 `/subagents off` 隐藏工具。

角色预算可限制耗时、轮次和报告成本。随附的 reviewer 和许多其他角色声明 `budget: none`。派生前检查角色。未报告的用量无法实施成本上限。恢复的工作代理不保留原上限。总支出仍由父会话负责。恢复的运行和父级结束的子代理还有额外限制，见 [Rex 指南](../../extensions/subagents/README.md#budgets)。委派写入前查阅[编排规则](../../docs/subagent-orchestration.md)。

<a name="commands-and-session-ui"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 命令与会话界面

用 `/extension list` 发现可选扩展，用 `/extension on NAME` 为当前会话加载。命令可用不表示面向模型的工具已激活。

`/commands` 搜索已安装命令，并在输入框起草所选示例。提交前审查草稿。`/context` 列出已加载指令，`/recall` 选择已提交的项目经验，`/worktree list` 显示本地 Git 工作树。`/web` 准备搜索草稿。只读报告支持方向键、Page Up 和 Page Down、鼠标滚动、用 **C** 复制和 **Esc** 关闭。浏览器标签选择和捕获各有确认步骤。

<a name="desktop-pet-controls"></a>

### <img src="https://api.iconify.design/withicons-anime/sparkles.svg" height="18" alt="" /> 桌面宠物控制

`/pets` 打开伙伴选择器。`/pets NAME` 直接选择一个。用 `/pets show` 打开桌面伙伴。macOS 上可拖动而不夺取终端焦点。左键抚摸，右键喂食。也可用 `/pets pet` 和 `/pets feed`。用 `/pets overlay` 将其固定在 Rex 附近，`/pets detach` 解除固定，`/pets widget` 使用终端版本，`/pets off` 关闭。桌面模式需要 Swift 命令行工具。见[宠物指南](../../extensions/pet/README.md)。

<a name="dashboard-and-private-usage"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 仪表板与私有用量

用 `npm run dashboard:build` 构建一次仪表板，再运行 `npm run dashboard` 并打开 `http://127.0.0.1:8787`。它读取本地会话日志，对已完成会话使用 pidx。服务器绑定回环地址。视图涵盖会话、实时活动、工作代理和权限信息。用量与美元成本取决于提供商记录的数据。

报告可能含项目路径和会话详情。要更改端口、日志目录或成本提醒，见[环境设置](#configuration-and-refresh)。本地失败记录可运行 `/extension on tool-errors`。它在 `.cache/errors/` 记录类别和可选退出码，不记录原始工具或提供商载荷。仅记录启用后观察到的失败。要汇总截至当前的新会话，运行：

```sh
END="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
python3 scripts/pi-usage-audit/audit.py --end "$END" --fresh-only --summary-json
```

기간 선택과 비공개 출력 처리는 [사용량 감사 가이드](../../scripts/pi-usage-audit/README.md)를 참조하세요. 보고서와 함께 원시 대화록이나 자격 증명을 게시하지 마세요。

<a name="skills--subagents"></a>

### <img src="https://api.iconify.design/withicons-anime/users.svg" height="18" alt="" /> 技能与子代理

针对具体任务使用 `/skill:code-reviewer` 或 `/skill:systematic-debugging` 等技能。[技能索引](../../docs/skills.md) 列出用途。选择 [Rex 角色](../../docs/features.md#agent-roles)，如 `/subagents reviewer review the staged changes`，并指定文件范围。可用角色如下，各自可能需要工具或凭据。

- 审查与验证：`reviewer` 检查正确性，`architect-reviewer` 检查结构，`security-reviewer` 检查信任边界，`verifier` 检查验收标准，`ui-verifier` 检查 Chrome 中运行的界面。
- 实现：`worker` 处理一般修改，`frontend-engineer` 处理前端，`auth-worker` 处理认证，`map-engineer` 处理地图，`rust-engineer` 处理 Rust。
- 调查：`scout` 梳理代码，`build-diagnoser` 诊断构建失败，`researcher` 搜索网页，`sentry-triage` 调查 Sentry，`session-auditor` 分析会话历史。
- 规划与维护：`product-manager` 编写简报，`docs-optimizer` 审查指令和文档，`bench-runner` 运行评估，`pi-mechanic` 维护执行框架。

可复用提示如 `/standup`、`/optimize-docs` 和 `/update-changelog`，见[提示索引](../../docs/features.md#prompt-templates)。模板可启动模型轮次。

技能在明确调用时提供任务专用指令，无需每次会话加载其正文。用 `/skill:systematic-debugging` 调查失败，`/skill:archify` 生成图表，或 `/skill:documentation-writer` 编写开发文档。部分技能需要额外工具或凭据。完整列表和先决条件见[技能目录](../../docs/skills.md)。

提示模板会启动模型轮次。`/critical-thinking` 诊断问题，`/optimize-docs` 审查文档，`/standup` 总结合并记录，`/ticket` 起草产品工单，`/update-changelog` 更新变更日志。`/issue` 处理议题，`/issue-orchestrator` 协调议题和工作代理，`/harness-watch` 检查框架反馈。`/commit-and-push` 和 `/pr-merge-assist` 请求 Git 或 GitHub 操作。接受外部或 Git 操作前审查模板及其建议动作。

<a name="benchmarks"></a>

## <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 基准测试

资源图表使用脚本运行。下方配对编程测试衡量任务结果、时间和估算模型成本。

<a name="resource-use-across-13-published-harnesses"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 13 个已发布执行框架的资源使用

[KonghaYao 的资源测试](https://github.com/KonghaYao/harness-perf-benchmark#benchmark-results)使用本地脚本提供商和进程树采样。公开行包含多个批次和主机。下方快照于 2026 年 12 月 19 日获取，保留报告的内存单位并标识我们的独立证据。公开 Pi 行是原版 Pi。这些资源行均未在公开条件下与 pi-native 直接对测。项目的[实时图表](https://konghayao.github.io/harness-perf-benchmark/)使用不同的生成数据集，名单和数值可能与此 README 快照不同。

<details>
<summary>资源结果：版本、CU、CPU 和 RSS（CU 从低到高）</summary>

| 执行框架 | 版本 | CU | CPU 平均 / 峰值 | RSS 平均 / 峰值 (MiB) |
| --- | --- | ---: | ---: | ---: |
| [ccode](https://github.com/MoyaMryia/ccode) † | c8fb352 | 0.114 | 47.2% / 99.0% | 3.8 / 4.4 |
| [Pi](https://github.com/earendil-works/pi) | 0.85.1 | 1.271 | 65.5% / 128.8% | 186.2 / 234.4 |
| [Codex CLI](https://github.com/openai/codex) | 0.155.1 | 1.383 | 10.5% / 26.0% | 123.4 / 163.7 |
| [pi-native ‡](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md) | SDK replay | 2.032 | — / 169.0% | — / 224.8 |
| [peri](https://github.com/KonghaYao/peri) | 3.17.0 | 2.102 | 32.6% / 43.7% | 54.7 / 71.7 |
| [Grok Build](https://x.ai/build) † | 1.0.41 | 2.357 | 26.9% / 63.8% | 96.7 / 102.6 |
| [Claude Code](https://github.com/anthropics/claude-code) | 2.1.277 | 2.828 | 71.8% / 122.4% | 310.9 / 351.0 |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) | 0.1.5-rc.2 | 3.101 | 46.3% / 128.0% | 185.6 / 231.2 |
| [Cline](https://github.com/cline/cline) † | 3.0.62 | 3.397 | 23.3% / 138.4% | 443.5 / 706.1 |
| [Kimi Code](https://www.kimi.com/code) † | 2.0.0 | 4.364 | 63.5% / 176.8% | 491.9 / 603.6 |
| [Antigravity CLI](https://antigravity.google/) † | 1.2.7 | 4.593 | 173.4% / 213.0% | 208.6 / 225.1 |
| [OpenCode v2](https://github.com/anomalyco/opencode) † | 2.0.10 | 9.595 | 48.6% / 105.2% | 576.1 / 849.6 |
| [Hermes Agent](https://github.com/NousResearch/hermes-agent) † | 0.21.3 | 10.706 | 73.1% / 131.8% | 147.3 / 201.1 |
| [MiniMax Code](https://github.com/MiniMax-AI/minimax-code) | 0.4.12 | 31.995 | 98.1% / 177.8% | 617.6 / 892.0 |

</details>

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/resource-cohorts-mobile.svg">
  <img src="../../docs/assets/benchmarks/resource-cohorts.svg" width="900" alt="整体得分、CPU 峰值和 RSS 峰值均按升序排列。蓝绿色表示独立的 pi-native 本地重放。这些测量不是直接比较排名。">
</picture>

[打开窄屏图表](../../docs/assets/benchmarks/resource-cohorts-mobile.svg)

来源报告三次串行 100 轮脚本运行，每次响应约 4 KB。CPU 按核心计算，RSS 包含进程树。CU 是其测试版 CPU 与内存组合积分。† 标记独立批次或主机。ccode 的 CPU 峰值是采样伪影。[图表源码](https://github.com/KonghaYao/harness-perf-benchmark/blob/main/scripts/perf/gen-chart-data.ts#L379-L381)将 RSS 字节除以 1,048,576，因此图表对发布表中标为 MB 的值使用 MiB。‡ 各图按从低到高排序。蓝绿色表示独立本地运行，并非直接对测。

独立的 [pi-native SDK 重放](../../benchmark/runs/pi-native-resource-metrics-macos-2026-12-19.md)在三次 100 轮试验中通过 **300/300** 个脚本响应。中位数：**5.505 s** 墙钟时间、**169.0%** 采样 CPU 峰值（单核 = 100%）、**224.8 MiB** 峰值 RSS、**2.032 采样原始 CU**。本地原始 CU 将采样核心秒与以 GiB 秒计的 RSS 积分相加，未校准。主机、负载和采样方法与公开测试不同；这些是本地测量而非排行榜名次。

公开报告列出 OpenCode v1、[Qwen Code](https://github.com/QwenLM/qwen-code) 和 [GitHub Copilot CLI](https://github.com/github/copilot-cli) 为集成项，但表中没有其资源结果。此处没有 [nwyin/pi-freehand](https://github.com/nwyin/pi-freehand) 或 [Pi-Bolt](https://github.com/opensec-git/Pi-Bolt) 的配对结果。

其他编程代理方案见 [Aider](https://github.com/Aider-AI/aider) 和 [mini-swe-agent](https://github.com/SWE-agent/mini-swe-agent)。这些链接不意味着与 pi-native 有配对测试。

<a name="matched-coding-run-pi-native-freehand-and-codex-cli"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 配对编程测试：pi-native、FreeHand 和 Codex CLI

12 月 18 日配对编程测试使用 GPT-6-Luna 低投入，每个框架 24 次。所有独立检查均通过，未发现范围违规。pi-native 组使用较早配置，未记录确切提交。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/harness-benchmark-mobile.svg">
  <img src="../../docs/assets/benchmarks/harness-benchmark.svg" width="768" alt="配对测试中三个框架均通过 24/24。pi-native 比 Microsoft FreeHand 使用更少未缓存输入 token，估算每次通过成本更低，但总输入更多。中位时间未证实速度优势。">
</picture>

三者通过率相同。此样本中 pi-native 每次通过的估算成本最低，观察到的中位时间也最低。仅凭时间顺序不能证明可重复的速度优势。

pi-native 与 Microsoft FreeHand 的中位差为 0.418 s。任务组区间为 −1.258 至 +1.629 s。Codex 缓存写入未单独报告，因此估算使用上界。价格是 API 等效估算，并非实际账单。

**30.5%** 的减少仅指未缓存输入。与 Microsoft FreeHand 相比，pi-native 使用的**总输入多 6.8%**，**输出多 7.2%**。

试验详情和不确定性见[配对运行报告](../../benchmark/runs/freehand-vs-pi-compact-2026-12-18.md)，其他运行见[基准指南](../../docs/benchmarks.md)，较早比较见[证据归档](../../docs/historical-evidence.md)。

<a name="search-recovery-fixture"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 搜索恢复测试

两种路径找到相同匹配。已知目标文件时，定向搜索避免额外分页读取。图表显示返回字节，不是提供商 token，也不是与 RTK 的比较。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/benchmarks/search-recovery-mobile.svg">
  <img src="../../docs/assets/benchmarks/search-recovery.svg" width="680" alt="广泛搜索加分页两次调用返回 1,398 字节。定向搜索一次调用返回 33 字节，匹配相同。">
</picture>

<a name="what-the-measurements-support"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> 测量结果支持的结论

| Claim | Evidence |
| --- | --- |
| Same pass rate as Microsoft FreeHand | 24/24 in each arm of one matched run. |
| Lower estimated cost per pass and fewer uncached tokens | 12.5% and 30.5% lower, respectively; total input and output were higher. |
| Faster than Microsoft FreeHand | Not established; the timing interval includes zero. |
| Lower resource use than stock Pi or equivalence to RTK | Not established; no matched stock Pi or command-by-command RTK run is shown here. |

<a name="local-checks-and-published-resource-measurements"></a>

### <img src="https://api.iconify.design/withicons-anime/gauge.svg" height="18" alt="" /> 本地检查与已发布资源测量

[CLI 启动与资源图表](../../docs/benchmarks.md#offline-startup-and-scripted-tasks)

本地帮助探针每种条件测量 20 次，未打开会话或调用模型。独立脚本读、改、测试中 Pi 和 Claude Code 均通过 27/27。Pi 每进程约 439–443 ms，Claude 约 149–150 ms。传输和工具集不同。Claude 的进程中位数较低，Pi 在三项中返回的结果字节更少。[Oh My Pi](https://github.com/can1357/oh-my-pi) 在独立批次通过 15/15，不能据此判定与 Pi 的计时胜者。较早定向编辑恢复测试中，Pi 输出较少，而 Oh My Pi 解决了 Pi 在没有相邻锚点时拒绝的歧义编辑。版本和限制见[评分表](../../benchmark/competitor-scorecard.md)。

仅冷启动 `--help` 时，Oh My Pi 中位数为 13.5 ms，Codex CLI 16.8 ms，Pi 146.4 ms。这些探针未打开会话或加载 Pi 扩展，因此不能确定编程任务胜者。独立启动测量使用新编译缓存，Pi 内置工具为 195.1 ms，原生包装为 253.2 ms。这些历史包装不代表当前 Superbash 配置的测量。

用 `python3 scripts/render-harness-comparison.py` 重新生成基准图表。用 `python3 scripts/theme-doc-diagrams.py` 将相同主题应用到架构和归档图。

<a name="architecture"></a>

## <img src="https://api.iconify.design/withicons-anime/layers.svg" height="18" alt="" /> 架构

仓库配置移除 Pi 内置读取、写入、编辑和 Bash 工具。[Superbash 扩展](../../extensions/superbash/index.ts) 处理 Pi 工具接口并将执行委托给 [Rust 工作进程](../../rust-tools/superbash/)。可选工具可连接 Chrome 和 Rex 等独立进程。集成层见[扩展目录](../../extensions/README.md)，组件覆盖见[测试索引](../../tests/README.md)。

<picture>
  <source media="(max-width: 600px)" srcset="../../docs/assets/architecture/pi-native-mobile.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/assets/architecture/pi-native-dark.svg">
  <img src="../../docs/assets/architecture/pi-native-light.svg" width="700" alt="Pi 通过 Superbash 扩展和 Rust 工作进程向本地 shell 发送调用。结果返回预览和状态，保存时提供恢复文件。浏览器、pidx 和 Rex 工具按需加载。">
</picture>

- **Pi 保留的职责。** Pi 仍负责提供商选择、会话和项目上下文。Superbash 改变本地命令的执行方式和发送给模型的输出量，不替代 Pi 的模型循环。
- **输出被截断时。** Superbash 将命令退出状态与预览分开。若长构建隐藏失败行且结果含恢复路径，请搜索或分页读取保存的日志，无需重跑。预览不是完整日志。
- **按需加载。** 已安装扩展或可见斜杠命令不表示工具模式已进入模型上下文。用 `/extension list` 查看扩展并加载当前任务所需的扩展。可选工具不会使本地 shell 成为沙箱。

<a name="reference"></a>

## <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> 参考

<a name="reusable-scripts"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 可复用脚本

在检出中使用 `npm run workflow -- help`，或从其他仓库使用 `node "$HOME/.pi/agent/scripts/workflow.mjs" help`。交互式 `/workflow` 提供本地快捷方式。例如 `/workflow review summary` 给出工作树计数，`/workflow check whitespace` 检查跟踪的变更。有限补丁预览可能省略行，需要时审查完整范围的 Git diff。

```sh
node scripts/workflow.mjs catalog
npm run release:prep -- summary v1.83.0 HEAD
node scripts/session-cost.mjs --help
```

仓库应选择实际发布基线。发布准备在本地汇总历史。参数、输出限制和验证见[可复用脚本](../../docs/workflows.md)。

<a name="configuration-and-refresh"></a>

### <img src="https://api.iconify.design/withicons-anime/key.svg" height="18" alt="" /> 配置与刷新

Husky 的 merge 和 rewrite 钩子在需要时运行 `scripts/after-pull.sh` 刷新依赖和原生构建。即使 pull 已是最新，设置需修复时也可直接运行 `sh scripts/after-pull.sh`。Self-heal 可选，用 `/extension on self-heal` 加载，并在同步 shell 配置和原生链接前审查确认。

| 设置 | 作用 |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Pi 代理配置目录 |
| `SUPERBASH_BIN` | 为隔离运行替换 shell 二进制 |
| `PI_PIDX_BIN`, `PI_PIDX_MAX_INLINE` | 选择索引二进制或限制内联输出 |
| `PI_SUBAGENT_MAX_CONCURRENT` | 工作代理并发上限 |
| `PI_SUBAGENT_MAX_AUTO_RESUMES` | 限制临时工作代理恢复次数 |
| `HANDOFF_TURN_LIMIT` | 交接建议的轮次间隔 |
| `PI_MANAGED_INSTALL_ROOT` | 链接主机包时定位托管 Pi 版本 |
| `PI_DASH_PORT` | 仪表板回环端口 |
| `PI_DASH_SESSIONS_DIR` | 仪表板索引的会话目录 |
| `PI_DASH_SESSION_BUDGET` | 每会话美元警报阈值，零禁用警报 |

Pi 通过 `PI_SESSION_ID`、`PI_SESSION_FILE`、`PI_PROVIDER`、`PI_MODEL` 和 `PI_REASONING_LEVEL` 将会话身份与模型信息传给 shell 命令。[扩展指南](../../extensions/README.md)介绍其他设置和规则默认值。

<a name="how-you-can-help"></a>

### <img src="https://api.iconify.design/withicons-anime/handshake.svg" height="18" alt="" /> 如何参与

在你的平台运行离线检查，用 `pidoc` 输出报告设置失败，或提出带独立正确性检查的配对测试。欢迎修正文档和技能。见[贡献指南](../../CONTRIBUTING.md)、[行为准则](../../CODE_OF_CONDUCT.md)和[安全报告](../../SECURITY.md)。

<a name="docs"></a>

### <img src="https://api.iconify.design/withicons-anime/book-open.svg" height="18" alt="" /> 文档

- [原生工具](../../docs/native-tools.md)和 [Superbash 执行](../../docs/native/superbash.md)
- [技能](../../docs/skills.md)、[代理角色和提示](../../docs/features.md)
- [子代理编排](../../docs/subagent-orchestration.md)
- [设计规则](../../rules/design-rules.md)和[框架工程技能](../../skills/harness-engineer/SKILL.md)
- [开发](../../docs/development.md)、[扩展目录](../../extensions/README.md)和[变更日志](../../CHANGELOG.md)
- [基准方法与结果](../../docs/benchmarks.md)

<a name="verification"></a>

### <img src="https://api.iconify.design/withicons-anime/target.svg" height="18" alt="" /> 验证

安装检查见[快速开始](#quick-start)。无需推理重现 shell 输出检查见[第一个任务](#first-task)。[离线验证](../../benchmark/README.md)列出其余测试。

<a name="development"></a>

### <img src="https://api.iconify.design/withicons-anime/terminal.svg" height="18" alt="" /> 开发

```sh
npm run typecheck
npm run lint:agents
npm run doc:check
npm test
npm run dashboard:build
```

`npm run check` 一起运行这些检查。`npm run doc:check` 运行 Docheck、上下文预算检查和提示审计。Rust 改动用 `cargo test --manifest-path rust-tools/Cargo.toml --locked`。[开发指南](../../docs/development.md)涵盖工作区、Pi 升级预检和平台要求。见[贡献指南](../../CONTRIBUTING.md)和 [MIT 许可证](../../LICENSE)。

<a name="license"></a>

### <img src="https://api.iconify.design/withicons-anime/scale.svg" height="18" alt="" /> 许可证

[MIT](../../LICENSE) © nurmdrafi
