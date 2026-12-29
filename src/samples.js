/**
 * Built-in sample payloads so first-time visitors see meaningful results.
 */

export const SAMPLE_DIFF_LEFT = `Text Workbench
==============

A tiny offline studio for comparing, cleaning, and converting text.

Features
- Side-by-side diff
- Batch find and replace
- JSON pretty print
- CSV export

Notes
Keep drafts in local files.
Whitespace is preserved.
Version: 1.0
Author: studio
`;

export const SAMPLE_DIFF_RIGHT = `Text Workbench
==============

A tiny offline studio for comparing, cleaning, and converting text.

Features
- Side-by-side and inline diff
- Batch find & replace with regex
- JSON pretty-print and minify
- CSV ↔ JSON ↔ Markdown
- URL and Base64 helpers

Notes
Keep drafts in local files.
Whitespace  is  preserved.
Version: 1.1
Author: studio
License: MIT
`;

export const SAMPLE_CLEAN = `  banana
apple
banana

  cherry
apple
date

BANANA
  elderberry
`;

export const SAMPLE_JSON = `{
  "name": "Text Workbench",
  "offline": true,
  "workspaces": ["diff", "clean", "convert"],
  "meta": { "version": 1, "locale": "zh-CN" }
}
`;

export const SAMPLE_CSV = `name,role,city
"Chen, Wei",editor,Shanghai
Lin Hao,reviewer,"Hangzhou"
"A ""quoted"" note",author,Beijing
`;

export const SAMPLE_MARKDOWN = `| name | role | city |
| --- | --- | --- |
| Chen, Wei | editor | Shanghai |
| Lin Hao | reviewer | Hangzhou |
| A "quoted" note | author | Beijing |
`;

export const SAMPLE_URL = "https://example.com/search?q=文本对比 & 清洗&lang=zh-CN";

export const SAMPLE_BASE64 = "文本工作台 · Text Workbench · 100% offline";
