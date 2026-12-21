# 图标透明背景检查

在仓库根目录运行 `node scripts/check-symbol-transparency.cjs`。加 `--json` 可输出逐项清单。检查沿用项目的 Playwright Chromium、Windows 上可用的 Edge，或 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定的浏览器。检查过程在离线页面解码图像。

图语家自制图标放在 `public/symbols/tuyujia/`，入库的第三方图标放在 `public/symbols/imported/` 或已登记的来源目录。检查还读取 `src/api/boards.json` 和 `src/api/corePicSeePal.json` 的 `image`，涵盖本地资源和内嵌图片。ARASAAC、Cboard 和 Mulberry 的平铺上游资源也逐项检查。默认图卡使用本地或内嵌图片，以便离线核验。两张图板预览截图按精确路径登记保留底色。

## 制图与导入的三层防线

1. **优先纯矢量 SVG。** 画布保持透明，禁止添加全画布白底 `<rect>`。主体内部需要的白色可正常绘制。导出前关闭画板背景，并在深浅两种底色上确认外部透明。
2. **AI 位图按工具能力出图。** 支持原生透明时传 `background="transparent"`，导出带 Alpha 的图片。不支持原生透明时，提示词禁用“透明背景”，避免生成画进图片的假棋盘格。改用“纯白平底、闭合粗黑描边、无外阴影”，再运行下方导入命令。
3. **入库前运行预处理与门禁。** 在仓库根目录用装有 Pillow 的 Python 和已配置 Playwright 的 Node 运行下方命令。脚本读取单张 PNG、JPG／JPEG、WEBP、SVG 或输入目录的直接子文件。位图统一输出 RGBA PNG，清理和外边界连通的近白底，保留闭合描边内的白色。SVG 会移除可明确识别的底层全画布不透明纯白矩形。带复杂样式的背景需先在源文件里清除。

```powershell
python scripts/import-transparent-symbol.py ./incoming/card.jpg --output-dir ./prepared-symbols
python scripts/import-transparent-symbol.py ./incoming --output-dir ./prepared-symbols
node scripts/check-symbol-transparency.cjs --directory ./prepared-symbols
```

预处理脚本将候选文件落盘后调用同一透明门禁。四角须完全透明，可见范围内的白底矩形也会导致失败。验证通过后才写入输出目录，失败返回非零，同名输出会报错。将通过的文件放入相应图标目录，JPG 或 WEBP 转成 PNG 后同步更新看板和清单的引用路径，最后运行仓库全量门禁。

确需保留底色的图标，在 `scripts/symbol-transparency.json` 的 `exceptions` 下登记精确资源路径和理由，例如 `"/symbols/imported/printed-board.png": "保留原图白色印刷底板"`。无效或过期的特例会使检查失败。全量 Jest 和 Beta 发布门控均执行检查。

`scripts/symbol-background-edits.json` 记录此次背景衍生图与所用原图的摘要。既有盲测结果记录在原图证据中。

图卡编辑器上传图片时，在本机检查解码后像素。发现不透明四角或可见范围带近白矩形时显示提示，保存前仍可换图，也可选择将原图用作个人照片。动画 GIF 保留原动画并显示无法确认的提示。检查可发现常见白底，印在主体上的复杂背景仍需对照原图检查。
