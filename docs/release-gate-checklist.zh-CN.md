# 图语家 Beta 与 Stable 部署前测试门控

Beta 是体验／尝鲜通道，Stable 是稳定通道。每个候选包都记录 `version.json`、主脚本哈希和发布归档 SHA-256。上线验证使用新浏览器会话和保留上版缓存的会话。

| 必测维度 | Beta 体验／尝鲜 | Stable 稳定 |
| --- | --- | --- |
| 1. 构建与静态门控 | 跑 API、语音、微信、动效、紧急求助和版本页的定向单测，全图库完整性、发布包单测与生产静态扫描。核对包通道与构建身份。 | 跑全量应用单测，同样检查全图库、发布包、构建身份及生产静态扫描。 |
| 2. 核心主链路 E2E | 按真实交互刷新并恢复选中 Tab，普通接收手输原话生成图卡，打开紧急求助并从左上角返回，五个动图资源返回 HTTP 200。 | 每个视口跑同一条主链路。人工补验从点图到有声播报、从文字出图到全屏展示、紧急短句可读可播。 |
| 3. 多端视觉与触控 | 自动跑 360×640 和 1280×800，检查横向溢出、英文黑条、红色 TTS 警报、弹窗不透明和返回按钮触控尺寸。 | 自动跑 360×640、390×844、768×1024、1024×768、1280×800。人工检查横竖屏切换、手机安全区和关键按钮是否可点。 |
| 4. 极端环境与容错 | 模拟微信 UA，验证引导可关闭且刷新记住。移除 `speechSynthesis`，验证主动播报仅出现安静提示且无 `pageerror`。独立模拟 2G 连接标志、省流量、减动效，验证静态图标保留。监测禁止域名的请求尝试。旧 SW 缓存自动跑刷新及离线回退用例。 | 同样跑自动检查。用上版和候选包做实际浏览器升级，保留旧 SW 与缓存，验证普通打开、显式刷新、断网回退及重新联网。 |
| 5. 真机实测 | Beta 上线后用一台手机微信完成下方两分钟清单，记录机型、系统、微信版本、构建身份和结果。 | 核对 Beta 真机回执，再用 iOS 微信／Safari 和 Android 微信／系统浏览器覆盖主要场景。验证语音权限、音频输出、软键盘及旋转。 |
| 6. 线上冒烟与 10 秒回滚基线 | 核对 Beta DNS、TLS、版本身份、入口、同源 API 和五个动图。保留上版或已验证的恢复目标，演练切换与复核。 | 先备份当前 Stable 版本并验证可读取。发布后从站外复核构建身份和主链路。从触发回滚到 HTTPS 入口重新返回预期旧版本，目标 ≤10 秒，记录实测耗时。 |

## 正式内测前上游供应商硬封顶人工确认清单

由发布负责人在供应商账单控制台逐项确认，记录日期、账号或项目标识及脱敏凭据。任何一项未核实，或供应商无法提供硬封顶，先停用对应付费能力，正式内测前再复核。

| 上游 | 预付小额 ¥50–¥100 | 关闭自动续费及信用透支 | 月度 Hard Cap 和 50% / 80% 余额告警 |
| --- | --- | --- | --- |
| LLM（OpenAI 兼容接口，含实际配置的付费生图服务） | ☐ | ☐ | ☐ |
| 火山引擎（TTS / ASR） | ☐ | ☐ | ☐ |
| 腾讯云（ASR / SMS 短信） | ☐ | ☐ | ☐ |
| 去背景服务 | ☐ | ☐ | ☐ |

## 发布节奏

1. 本地门控通过后冻结候选归档，记录 SHA-256、构建提交及版本清单。检查 Beta 域名和 HTTPS 可用、同源 API 路由、旧版快照与回滚目标。
2. 将候选包发到 Beta，线上核对 `/version.json` 是 JSON 且版本与归档一致，检查首页、主脚本、SW、五个动图和同源 API。入口、版本清单和 SW 应可及时重验证。已带内容哈希的静态资源可长缓存。
3. 手机微信两分钟核验。打开页面，检查微信引导，关闭后刷新确认关闭状态保留。切换 Tab、普通接收手输原话生成图卡、打开并返回紧急求助。主动播报并记下听到的声音或安静提示。点右上角菜单用系统浏览器打开，确认入口可用。
4. 依[图语家现行规则](<沟通规则/图语家现行规则.md>) V04 核对目标包、门控和真机回执。长期同包晋级，通道编入包的过渡期双包独立验收。保留旧版快照、线上冒烟和计时回滚回执。

当前 `build-release.cjs` 会将通道编入应用和 `version.json`。直接复制 Beta 包到 Stable 会继续显示 Beta，重建 Stable 又会改变包的字节。采用同包晋级前须解决通道身份冲突。过渡期按包核对提交、通道、归档哈希、验收与回滚证据，不得跨包沿用。

## 本地一键门控

在仓库根目录运行。可重建 `build/`，或用 `--skip-build` 检查已有生产包。浏览器优先使用已安装的 Playwright Chromium。Windows 缺少对应版本时使用本机 Edge。可设置 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定可执行文件。

```powershell
npm run verify:predeploy
npm run verify:release-gate:beta
npm run verify:release-gate:stable
node scripts/release-gate.cjs --channel beta --skip-build --output-dir ./release-gate-output
```

`verify:predeploy` 检查现有 `build/`，需要 Playwright 浏览器和 PATH 中的 Gitleaks。Beta 与 Stable 的「生产静态扫描」都会执行这八项检查。常用句覆盖率始终用仓内固定语料重跑，找到 Wave 18 文件时同时重跑 362 句。空槽率按含至少一个缺图槽的句子占比计算，故意保留的纯文字词不计入图槽。

`--channel` 默认 `beta`，`--output-dir` 默认当前目录的 `release-gate-output/`。Windows 在本工作区执行完整门控时用工作区 watchdog 包裹，构建或全量测试按实际耗时设置上限。

```powershell
$env:WORKSPACE_ROOT = "<workspace-root>"
python "$env:WORKSPACE_ROOT/scripts/run_with_watchdog.py" --hard-timeout 180 --idle-timeout 90 --heartbeat-sec 20 -- node scripts/release-gate.cjs --channel beta --skip-build --output-dir ./release-gate-output
```

- **GO（退出码 0）**表示本地自动检查全部通过。按上表另核真机、线上冒烟与回滚记录。
- **NO-GO（退出码 1）**表示有自动检查失败，含产物通道不符、禁用域名请求、启动或端口释放失败。报告列出失败项，修复后对指定候选包重跑。
- 查看 `release-gate-report.json` 和 `release-gate-summary.md`。本地预览只绑定临时环回端口。浏览器场景隔离外部 HTTP 请求，旧 SW 刷新自动用例使用夹具，完整升级按表实测。

<!--
## 2026-12-19 17:42:32 | Codex
- Action: 更新规则入口
- Files: release-gate-checklist.zh-CN.md
- Summary: 图语家第二版统一入口，旧口径仅供按需追溯。
-->
