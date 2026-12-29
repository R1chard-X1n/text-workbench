# Text Workbench · 文本工作台

**文本对比 & 批量清洗工作台** — a polished, 100% offline, zero-dependency web app for comparing, cleaning, and converting text.

**Live demo / 在线演示:** [https://r1chard-x1n.github.io/text-workbench/](https://r1chard-x1n.github.io/text-workbench/)

![Text Workbench demo](assets/demo.png)

## 中文

Text Workbench 是一个纯 HTML / CSS / JavaScript 的本地工作台，无需安装、无需联网、无第三方运行时依赖。打开 `index.html` 即可使用，也可直接部署到 GitHub Pages。

### 功能

1. **文本对比**
   - 并排 / 行内两种视图，行级与行内高亮新增、删除、修改
   - 忽略空白、忽略大小写、忽略行尾空格
   - 交换两侧、实时统计（新增 / 删除 / 修改 / 未变）
   - 内置示例，首次打开即可看到对比效果
2. **批量清洗**
   - 可组合、可开关、可排序的多步骤流水线，实时预览
   - 去重（保序）、删空行、修剪空白、排序、统一换行符
   - 正则查找替换、正则提取匹配行 / 捕获组
   - 添加前缀、后缀或行号；支持将结果写回输入
3. **格式互转**
   - JSON 美化 / 压缩 / 键名排序 / 校验（含错误位置）
   - CSV ↔ JSON ↔ Markdown 表格（正确处理引号、逗号与转义）
   - URL 编解码、UTF-8 安全的 Base64 编解码

### 体验

- 浅色 / 深色主题（跟随系统，并写入 localStorage）
- 中文 / English 界面切换（默认中文）
- 响应式布局，桌面与手机均可使用
- 拖放或选择本地 `.txt` `.md` `.json` `.csv` `.log` 文件
- 一键复制与下载结果

### 本地运行

无需构建步骤：

```bash
python3 -m http.server 8080
```

然后访问 `http://localhost:8080`。

运行单元测试（仅需 Node.js，无 npm 依赖）：

```bash
node --test tests/*.test.js
```

### 部署到 GitHub Pages

仓库根目录包含 `index.html` 与 `.nojekyll`。在 GitHub 仓库 Settings → Pages 中选择从默认分支根目录发布即可。

## English

Text Workbench is a pure HTML/CSS/JS studio that runs entirely in the browser. There is no build step and no CDN. Serve the repository root (or open it via GitHub Pages) and start working.

### Features

1. **Text Diff** — side-by-side and inline views, line-level and intra-line highlights, ignore whitespace / case / trailing spaces, swap panes, live stats, and a built-in sample.
2. **Batch Cleaning Pipeline** — composable steps with live preview and before/after counts: dedupe, remove empty lines, trim, sort, normalize line endings, regex replace/extract, prefix/suffix/line numbers. Enable, reorder, reset, or apply output back to input.
3. **Format Converter** — JSON pretty-print, minify, sort keys, and validation with error locations; CSV ↔ JSON ↔ Markdown tables; URL and UTF-8-safe Base64 codecs.

### UX

- Light and dark themes (system preference + persisted)
- Chinese / English UI (Chinese by default)
- Responsive layout
- Drag-and-drop or file picker import, copy, and download

### Develop

Core logic lives in ES modules under `src/` and is shared by the browser UI and Node tests:

| Module | Role |
| --- | --- |
| `src/diff.js` | Myers diff, intra-line highlights, stats |
| `src/pipeline.js` | Cleaning pipeline |
| `src/converters.js` | JSON / CSV / Markdown conversion |
| `src/encoding.js` | UTF-8 Base64 and URL helpers |

```bash
node --test tests/*.test.js
```

CI runs the same command on every push and pull request.

## License

[MIT](LICENSE)
