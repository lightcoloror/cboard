# 图语家双向沟通 v2 本地 E2E

产品和验收规则见[图语家现行规则](<../docs/沟通规则/图语家现行规则.md>)。按任务核对 C01、E02、I01、V03、V04。历史决策见 [AAC 沟通设计原则](../docs/aac-communication-design-principles.zh-CN.md)。

从仓库根目录运行。默认读现有 `build/`，使用隔离浏览器和临时 `127.0.0.1` 端口。报告记录 `version.json` 的提交、仓库 HEAD、主脚本 SHA-256，运行结束后关闭浏览器和服务器，并重新绑定端口确认已释放。页面运行时屏蔽外部 HTTP 和 WebSocket，服务工作线程关闭以避免缓存版本干扰。

| 命令 | 范围 |
| --- | --- |
| `npm run test:e2e:core` | 轨 1。每条语料跑文字出图、点图成句和双向往返。 |
| `npm run test:e2e:full` | 轨 1 加导航、删除、紧急求助、欢迎卡与微信、全屏、API 故障、极端输入和连点。输出轨 2 盲测包，可按需调用外部裁判。 |

```powershell
$env:WORKSPACE_ROOT = "<workspace-root>"
python "$env:WORKSPACE_ROOT/scripts/run_with_watchdog.py" --hard-timeout 240 --idle-timeout 90 --heartbeat-sec 20 -- npm.cmd run test:e2e:full -- --build-dir ./build --output-dir ../tuyujia-e2e-output
```

可通过 `BUILD_PATH` 和 `E2E_OUTPUT_DIR` 设置默认路径。省略输出目录时在仓库旁创建独立目录，建议每次验证使用新的输出目录。可用 `E2E_BROWSER_CHANNEL=chrome` 或 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定浏览器。默认使用已安装的 Playwright Chromium，Windows 上缺少匹配包则用 Edge。默认并发 3，可用 `--workers 1` 串行排查。Stable 发布门控复用同一个构建运行 core，失败计入 NO-GO。遇到有记录的例外可明确传入 `--skip-e2e`，报告标为 SKIP。Beta 保留原门控。

## 语料

- `fixtures/seed-literature-cases.json` 的 30 条覆盖 8 类场景。**资料推导冷启动语料，非真实用户统计**。语料来自仓库现有沟通支持验收材料、内置 AAC 图板和日常沟通场景。
- `fixtures/real-user-top-cases.json` 留给经授权的聚合高频意图。按同一结构填写、使用独立 ID 和 `real_user_deidentified`。仅保留改写后的脱敏句与意图，移除姓名、账号、联系方式、病历标识、地址、精确时间和可重识别组合。无需修改运行器。分桶报表分别保留两种来源及分母。
- `tap_sequence_labels` 是要选中的词条。可用同索引位置的 `tap_board_paths` 固定文件夹路径，根图用空数组。省略时按浏览器盘点结果选最短路径。往返优先选相同标签和图片的真实词条，图片不同会留下实际路径，标签不可达会报错。
- 可用 content_keywords 指定图卡序列和合成句共有的实词，用 sentence_keywords 指定只在合成句中检查的词和句式。required_sentences 对首条合成句逐字校验，包含标点。
- 词项支持 `+` 指定多项必需、`|` 指定同槽同义词。省略的主语或宾语可用空字符串。否定、疑问、混合极性与禁止含义独立记录。混合句指定 `negative_target` 和 `positive_target`。自然句变体用于报告匹配，开放式同义表达以关键词检查及盲测复核。

## 断言和报告

- **文字出图**每例至少一张真实图卡，裂图 0，极性保留，无禁止含义，无 `pageerror`。点击生成到图片观测完成单例最多 5,000 ms。原词、无图行和图片标签单独留存。DOM 未暴露图卡 ID 时按构建图库按图片路径和中文标签唯一定位，无法唯一定位时 `tileId` 为 null。
- **点图成句**每个期望词条可达，输出栏与点击顺序相同，候选句非空且无英文、JSON。逐条检查极性、疑问、指定词项和禁止含义，首句还须还原指定整句。进文件夹和实际点击返回各计一跳，选词不计跳。每张图受该条语料的最大跳数约束。图板盘点单独记录嵌套图板直接返回根板的路径。
- **往返**同一轮先收集 A 的实际图序，再走图板复点，不用金标替换错配标签。要求所有图卡可复点，每条候选保留极性、必需词项和疑问意图，避开禁止含义。首选句还须还原指定整句。报告原句、实际图序、复述句、遗漏项及禁止含义；标签规则无法覆盖全部表述。
- **极端输入**生成操作应在 8 秒内重新可用，随后用普通句验证仍能出图。
- 输出 `e2e-report.json`、`e2e-summary.md`、失败截图及 `blind-eval-packet.json`。超长输入导致页面无法截图时，报告可附最后一次真实渲染帧并单独标明采集时间。极性、疑问、词项、导航分别记录命中数及分母，P95 取各模块有时长样本的最近秩。链路 B/C 的时长包含点图导航到候选呈现，A 的时长为生成渲染。退出码 0 表示全部通过，1 表示至少一项失败或执行异常。API `timeout` 用浏览器路由注入 timedout 网络错误。

## 语义盲测

`E2E_PROFILES_DIR` 指向图库档案目录。默认读本工作区的 round12 `profiles/catalog.json`。按图卡 ID 或资源路径匹配画面描述，未命中或存在歧义且没有资产层描述时标记 `profile_missing`。盲测包仅包含样本编号、图卡标签、真实画面描述或缺失标记、Prompt 和 JSON schema；原句及编号映射仅在本地详细报告中。

默认离线。明确授权发送该批合成图卡信息后，可在 `full` 模式设置 `E2E_JUDGE_URL`，以及可选的 `E2E_JUDGE_TOKEN`。该 HTTPS 接口接收 JSON，直接返回符合包内 schema 的 JSON 数组。只发送 `literature_seed` 的盲测样本，结果写 `blind-eval-results.json`。真实用户桶不会发给裁判服务。裁判结果用于语义分析，Stable 只执行确定性轨 1。

<!--
## 2026-12-19 17:42:32 | Codex
- Action: 更新规则入口
- Files: README.zh-CN.md
- Summary: 图语家第二版统一入口，旧口径仅供按需追溯。
-->

## 26 项本地防回归

`npm run test:communication:regression -- --build-dir <本地构建目录> --output-dir <独立报告目录>` 执行登记的 Jest 用例、首批浏览器行为用例和全量 E2E。已有报告可由 `--full-report <e2e-report.json>` 或 `--receiver-report <receiver-b1.json>` 引用，门控会核对两个浏览器报告与当前构建入口的 SHA-256。该入口删除传给子进程的外部裁判设置。

`communication-regression.json` 记录每项期待、实际执行、证据和后续缺口。H24 在同一编号下记录 a、b，H21/H23/H25 单列暂缓，仍执行相邻保全用例。加 `--self-test` 可独立验证漏号、失败、未执行和暂缓计数。
