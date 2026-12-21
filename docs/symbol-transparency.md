# 图标透明背景检查

在仓库根目录运行 `node scripts/check-symbol-transparency.cjs`。加 `--json` 可输出逐项清单。检查沿用项目的 Playwright Chromium、Windows 上可用的 Edge，或 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定的浏览器。检查过程在离线页面解码图像。

图语家自制图标放在 `public/symbols/tuyujia/`，入库的第三方图标放在 `public/symbols/imported/` 或已登记的来源目录。检查还读取 `src/api/boards.json` 和 `src/api/corePicSeePal.json` 的 `image`，涵盖本地资源和内嵌图片。ARASAAC、Cboard 和 Mulberry 的上游原始单层资源保留在原库目录，新增到其中的同级资源需在 `scripts/symbol-transparency.json` 的 `prefixes` 中登记。线上链接由本地检查范围外的来源提供。

图标请使用透明 SVG 或有实际透明像素的 PNG／WEBP。四角应完全透明，透明边框内也不得保留覆盖可见范围的白底矩形。SVG 可移除铺满画布的背景元素。栅格图可从外缘清理与边缘连通的白底，保留封闭线条内的白色。将 JPG 或 WEBP 修成 PNG 时，改完后同步更新看板和清单的路径。

确需保留底色的图标，在 `scripts/symbol-transparency.json` 的 `exceptions` 下登记精确资源路径和理由，例如 `"/symbols/imported/printed-board.png": "保留原图白色印刷底板"`。无效或过期的特例会使检查失败。全量 Jest 和 Beta 发布门控均执行检查。

`scripts/symbol-background-edits.json` 记录此次背景衍生图与所用原图的摘要。既有盲测结果记录在原图证据中。
