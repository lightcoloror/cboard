# PicInterpreter 迁移需求清单

2026-12-28T09:45:14+08:00 · T3 Code / Codex GPT-6.3 Astra

本次核对 50 条开放事项。以下 29 条仍有缺口、需要验收或仅在旧技术栈适用。关闭旧票只结束旧仓跟踪。过时项保留原决策，后续按现行产品需要评估。

核对分支 `release/20261228-tyj-integrated`，Web `4d0ddf2aa42e14f4a8a266907d00b8831a5dbf3a`，API `ad63310b382e498475f423968ce455724bb88336`。依据为静态代码与用例定义。原链接保留完整讨论和验收要求。

## [#1 Product roadmap](https://github.com/picinterpreter/picinterpreter/issues/1)

**待补齐或验收**　新代码已有照护表达、试用及 AI 配额；原路线图还混有手机号注册、专有媒体存储、上游计费及部署验收。按现行路线图拆余项再归档。

核对位置包括 Web `src/components/Care/CareExpressionBoard.js`、API `api/controllers/careTrial.js`、API `api/helpers/communicationAiTokenQuota.js`。

## [#4 Auto-fill missing images after receiver speech recognition](https://github.com/picinterpreter/picinterpreter/issues/4)

**待补齐或验收**　未命中可自动查 ARASAAC、GlobalSymbols、OpenSymbols 候选，并有缺词队列；当前需要照护者核对后选用，旧版自动加入并重匹配的行为未等价保留。

核对位置包括 Web `src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js`、Web `src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js`、API `api/helpers/pictogramSearch.js`。

## [#6 Apply icon-first patient controls across the patient-facing UI](https://github.com/picinterpreter/picinterpreter/issues/6)

**待补齐或验收**　有图标控制、触控与视口测试；仍需按旧票逐路验全患者入口 44×44、三次点击上限和技术错误隔离。

核对位置包括 Web `src/components/Board/CommunicationSupport/PatientActionButton.component.js`、Web `src/components/Board/CommunicationSupport/PatientActionButton.css`、Web `tests/offline/communication-landscape-a11y.spec.js`。

## [#7 Provide a no-login demo version for GitHub visitors](https://github.com/picinterpreter/picinterpreter/issues/7)

**待补齐或验收**　已提供免登录 /demo、内存隔离及表达和接收用例。README.md 未见访客可点击的演示入口。补链接并检查真实种子图库、固定横幅、账号隐藏和无密钥回退。

核对位置包括 Web `src/demoMode.js`、Web `tests/offline/communication-support-demo.spec.js`。

## [#8 Use an agent to improve text-to-picture matching accuracy](https://github.com/picinterpreter/picinterpreter/issues/8)

**待补齐或验收**　本地分词匹配、否定语义、联网搜图和后端 AI 重分词均有实现。旧九层的顺序和自动重匹配仍有差异，需按现行交互重定验收。

核对位置包括 Web `src/common/communicationSupport/receiverPipeline.js`、Web `src/common/communicationSupport/communicationAi.js`、Web `src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js`、API `api/swagger/swagger.yaml`。

## [#9 Improve picture category management](https://github.com/picinterpreter/picinterpreter/issues/9)

**待补齐或验收**　自建板和移动、删除模型已存在，创建有接线。尚未核实移动与删除均在同一照护分类入口可用，以及入口位置与图标是否满足旧票。

核对位置包括 Web `src/common/communicationSupport/boardManagement.js`、Web `src/components/Board/CommunicationSupport/CommunicationSupportPanel.component.js`。

## [#12 Add thumbs-up / thumbs-down feedback on generated sentence candidates](https://github.com/picinterpreter/picinterpreter/issues/12)

**待补齐或验收**　有候选反馈切换、草稿和记录保存。未核实旧票要求的逐候选反馈随账号自动云同步。

核对位置包括 Web `src/common/communicationSupport/candidateFeedback.js`、Web `src/common/communicationSupport/repository.js`、Web `src/components/Board/CommunicationSupport/ExpressionLoopPanel.component.js`。

## [#14 Improve full-screen picture sequence layout for portrait and landscape orientation](https://github.com/picinterpreter/picinterpreter/issues/14)

**待补齐或验收**　现行全屏有拖动浏览和不同布局，但未核实竖屏单列、横屏单行均自动切换并完全符合原规格。

核对位置包括 Web `src/components/Board/CommunicationSupport/ReceiverDisplay.component.js`、Web `src/components/Board/CommunicationSupport/CommunicationSupportPanel.css`。

## [#15 Map negated and compound phrases to semantic pictogram equivalents](https://github.com/picinterpreter/picinterpreter/issues/15)

**待补齐或验收**　已有否定语义保护和对照语料。原票要求“不舒服”映射到“疼痛”、“不开心”对应负面情绪，另需可编辑版本表和前十项测试。先评审语义是否等价，避免把不适一律解释成疼痛。

核对位置包括 Web `src/common/communicationSupport/clauseIr.js`、Web `src/common/communicationSupport/clarificationFollowups.js`、Web `src/common/communicationSupport/fixtures/negationContrastRegression.json`。

## [#16 Add voice waveform visualisation during speech input](https://github.com/picinterpreter/picinterpreter/issues/16)

**待补齐或验收**　麦克风实时音量条使用采样并有不可用回退；旧票要求的连续波形及首字延迟对比未确认。

核对位置包括 Web `src/common/communicationSupport/browserAudioLevel.js`、Web `src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js`。

## [#18 Share generated sentence and picture sequence to external messaging apps](https://github.com/picinterpreter/picinterpreter/issues/18)

**待补齐或验收**　候选句文本与接收序列 PNG 分享、归属及回退链已有代码和浏览器用例；旧票明确要求 iOS Safari 和 Android Chrome 实机分享，待双端回执。

核对位置包括 Web `tests/offline/communication-support-share.spec.js`、Web `src/common/communicationSupport/browserCommunicationShare.js`、Web `src/components/Board/CommunicationSupport/ReceiverDisplay.component.js`。

## [#22 Allow caregivers to view, edit, and correct past conversation records](https://github.com/picinterpreter/picinterpreter/issues/22)

**待补齐或验收**　有历史管理、接收修正和反馈编辑；云候选请求明确不发送历史反馈，旧票要求的反馈影响后续线上候选未成立。

核对位置包括 Web `src/components/Board/CommunicationSupport/CommunicationManagementDialog.component.js`、Web `src/common/communicationSupport/historyManagement.js`、Web `src/common/communicationSupport/communicationAi.js`。

## [#26 Receiver flow should create an initial voice record and overwrite it after sequence correction](https://github.com/picinterpreter/picinterpreter/issues/26)

**待补齐或验收**　匹配后先存草稿，确认时才写入历史。原票要求语音转写结束立即出现历史记录。需决定可见时机，并验证单次语音修订后同条更新、手输兼容和有序图卡字段。

核对位置包括 Web `src/common/communicationSupport/repository.js`、Web `tests/offline/receiver-understanding-repair.spec.js`。

## [#27 Auth initialization should degrade to anonymous mode when DATABASE_URL is not configured](https://github.com/picinterpreter/picinterpreter/issues/27)

**待补齐或验收**　访客隔离、账号模式和接收同步已有实现。旧 Prisma 数据库配置已过时。仍需核对无后端时匿名启动、用户与工作区隔离、版本冲突和登录合并。

核对位置包括 Web `src/common/communicationSupport/scopedCommunicationStorage.js`、Web `src/common/communicationSupport/accountIdentity.js`、API `api/models/CommunicationReceiverRecord.js`。

## [#31 Include bidirectional conversation history and pictogram sequences in LLM context](https://github.com/picinterpreter/picinterpreter/issues/31)

**待补齐或验收**　本地构建双向有序回合；发给模型的历史与反馈被清空，旧票要求的结构化双向 LLM 上下文未实现。

核对位置包括 Web `src/common/communicationSupport/conversationSession.js`、Web `src/common/communicationSupport/communicationAi.js`、API `api/controllers/gpt.js`。

## [#32 Validate offline-first PWA behavior for core MVP flows](https://github.com/picinterpreter/picinterpreter/issues/32)

**待补齐或验收**　有离线回退实现、浏览器用例和发布门控；旧父票的真实设备断网刷新及重开验收仍需当前候选回执。

核对位置包括 Web `tests/offline/offline-readiness.spec.js`、Web `tests/offline/communication-support-offline.spec.js`、Web `docs/release-gate-checklist.zh-CN.md`。

## [#33 Add Playwright E2E coverage and a real-device MVP acceptance checklist](https://github.com/picinterpreter/picinterpreter/issues/33)

**待补齐或验收**　有自动测试与设备清单入口；按旧父票要求仍需审阅当前候选真机、旋转、手势及浏览器音频回执。

核对位置包括 Web `playwright.offline.config.ts`、Web `tests/offline/communication-landscape-a11y.spec.js`、Web `docs/release-gate-checklist.zh-CN.md`。

## [#35 Define IndexedDB migration strategy before adding receiver correction data](https://github.com/picinterpreter/picinterpreter/issues/35)

**旧栈过时**　旧 Dexie v4→v5 上线前置对应旧应用；新仓另有仓储迁移与隔离测试。旧用户数据跨应用迁移仍需单立项。

核对位置包括 Web `src/common/communicationSupport/repository.js`、Web `src/common/communicationSupport/repository.migration.test.js`、Web `src/common/communicationSupport/scopedCommunicationStorage.js`。

## [#36 Auto-play generated expression candidates after inactivity](https://github.com/picinterpreter/picinterpreter/issues/36)

**待补齐或验收**　有可配置自动播报、交互停止和关闭测试；现行默认关闭，原票要求默认 15 秒自动播报。

核对位置包括 Web `src/common/communicationSupport/communicationPreferences.js`、Web `src/common/communicationSupport/candidateAutoplay.js`、Web `tests/offline/communication-support-autoplay.spec.js`。

## [#46 Anonymous device data merge to authenticated account](https://github.com/picinterpreter/picinterpreter/issues/46)

**待补齐或验收**　有合并状态、旧身份退役及迁移预览相关模块；未核实旧票列的所有访客数据表、冲突策略和私图显式授权的完整迁移链。

核对位置包括 Web `src/common/communicationSupport/accountIdentity.js`、Web `src/common/communicationSupport/scopedCommunicationStorage.js`、API `api/helpers/careMigrationPreview.js`。

## [#47 Receiver correction data privacy sync roadmap](https://github.com/picinterpreter/picinterpreter/issues/47)

**待补齐或验收**　有本地修正和加密设备归档底座；旧票按工作区逐对象 opt-in 同步、更进一步的匿名学习阶段，未核实等价实现。

核对位置包括 Web `src/common/communicationSupport/repository.js`、Web `src/components/Settings/Export/PrivateArchiveEncryption.browser.js`、API `api/models/CommunicationPrivateDeviceData.js`。

## [#57 \[impl\] Dexie v5 receiver persistence schema](https://github.com/picinterpreter/picinterpreter/issues/57)

**旧栈过时**　旧票明确只改 Dexie v5 schema。现行客户端仓储和接收草稿用另一存储契约。

核对位置包括 Web `src/common/communicationSupport/repository.js`、Web `src/common/communicationSupport/receiverDraftPersistence.js`。

## [#58 \[test\] Dexie v4 to v5 migration safety tests](https://github.com/picinterpreter/picinterpreter/issues/58)

**旧栈过时**　测试对象是旧 Dexie v4→v5；新仓测试针对自身迁移，不可作为旧库升级回执。

核对位置包括 Web `src/common/communicationSupport/repository.migration.test.js`、Web `src/common/communicationSupport/communicationBoardMigration.test.js`。

## [#59 \[impl\] Prisma ExpressionRecord receiver fields](https://github.com/picinterpreter/picinterpreter/issues/59)

**旧栈过时**　旧 Prisma ExpressionRecord 补列任务被 Mongo 接收模型替代；新模型具有序列、患者和状态字段，确认记录可走同步。

核对位置包括 API `api/models/CommunicationReceiverRecord.js`、API `api/controllers/communicationRecords.js`、API `api/swagger/swagger.yaml`。

## [#63 \[impl\] Include receive turns in conversation context](https://github.com/picinterpreter/picinterpreter/issues/63)

**待补齐或验收**　确认接收回合纳入本地历史和本地会话构建；实际 LLM 请求不带接收回合。

核对位置包括 Web `src/common/communicationSupport/conversationSession.js`、Web `src/common/communicationSupport/communicationAi.js`。

## [#64 \[impl\] ReceiverCorrection event logging](https://github.com/picinterpreter/picinterpreter/issues/64)

**待补齐或验收**　有独立更换、插入、删除、重排、重分词修正日志。旧票的合并词和改写原文专属事件及字段等价性未证实。

核对位置包括 Web `src/common/communicationSupport/receiverLifecycle.js`、Web `src/components/Board/CommunicationSupport/ReceiverLoopPanel.component.js`、Web `src/common/communicationSupport/repository.js`。

## [#67 \[docs\] Real-device MVP acceptance checklist](https://github.com/picinterpreter/picinterpreter/issues/67)

**待补齐或验收**　手工门控有手机、浏览器、音频、旋转、断网和回执字段；未核实旧票逐项合并的平板触控、拖拽重排和双侧错误显示手检。

核对位置包括 Web `docs/release-gate-checklist.zh-CN.md`、Web `tests/offline/communication-landscape-a11y.spec.js`。

## [#74 Evaluate AI image generation pathways for AAC-appropriate pictograms (representational transparency)](https://github.com/picinterpreter/picinterpreter/issues/74)

**待补齐或验收**　已有图符生成服务和图义检查。初筛提到的六词探索报告不在合流版本中。待按原票选取 10 个名词和 10 个动词或形容词，比较生成路径、图义清晰度、成本和许可。

核对位置包括 API `api/helpers/communicationPictogramGenerationProvider.js`、API `api/helpers/pictogramIconicityGate.js`。

## [#82 Support one-click background removal for user-uploaded custom pictograms](https://github.com/picinterpreter/picinterpreter/issues/82)

**待补齐或验收**　编辑器已接入一键去背景和结果选用。仍需用获授权样本检验人物和家用品的辨识度、主体边缘是否误切、失败后原图能否继续使用。

核对位置包括 Web `src/components/Board/TileEditor/TileEditor.component.js`、Web `tests/offline/tile-background-removal.spec.js`、API `api/controllers/gpt.js`、API `api/swagger/swagger.yaml`。
