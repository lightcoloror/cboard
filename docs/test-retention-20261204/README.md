# 图语家 Web 回归验证记录

这份记录汇总已公开提交对应的历史验证，并提供可在隔离环境复跑的检查步骤。

## 版本与历史结果

| 场景 | 公开版本 | 历史验证 |
| --- | --- | --- |
| 现场前修复 | [5dda4d91](https://github.com/lightcoloror/cboard/commit/5dda4d91b78d2ce046408be5a2effe3d6e2f35eb) | 前置本地候选记录 8 个 Jest 套件、205 项通过，生产模式构建完成。发布提交提供后续复跑的源码基线 |
| 粤语安全显示 | [fb9af1a2](https://github.com/lightcoloror/cboard/commit/fb9af1a2769701de33261af1ecad58c2342d0bea) | 回归关注原句保留、图片顺序和接收端确认 |
| 用药图示语义 | [549463f9](https://github.com/lightcoloror/cboard/commit/549463f9ae38f941a3599da28dd13dc26eff8901) | 同一发布构建记录 52 条全屏与刷新历史验证、279 项自动测试通过 |
| 说话者复核 | [f0c210ef](https://github.com/lightcoloror/cboard/commit/f0c210efc6aa56bd8c9538799f690204b2f0ce28) | 回归关注先复核听写、再显示图示，确认后刷新回看 |
| 手机图板与图片选择 | [5d391766](https://github.com/lightcoloror/cboard/commit/5d391766147f1ab4855ee7ae720d613006c383d9) | 回归关注表达和接收端的图片选项、点选确认与历史回读 |

历史数据有其各自的测试版本和分母。复跑时记录实际提交、浏览器版本、通过及失败数。

## 本地复跑

1. 在隔离的源码副本选定上表的提交。按该版本的 `.nvmrc` 和 `yarn.lock` 配置环境。以用药图示提交为例，建立独立测试目录后执行：

   ```powershell
   yarn install --frozen-lockfile
   yarn test --watch=false --runInBand src/common/communicationSupport/receiverMeaning.test.js
   yarn build
   ```

2. 按改动选择同提交中存在的测试，例如 `expressionDraft.test.js`、`dialectNormalization.test.js`、`receiverChoice.test.js` 或 `repository.receiverLifecycle.test.js`。使用本地服务及新的浏览器测试配置，构造对应的合成场景。
3. 逐步检查看图选择、说话者复核、确认前后显示、刷新历史和离线重开。对疑问与肯定、重复和否定分别编写断言。检查失败时记录预期、实际、场景及正在测试的构建。
4. 公开仓库可复跑其中已提交的自动测试。历史浏览器验收的精确重放还依赖本地留档中的用例、脚本和必要输入。
