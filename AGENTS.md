# math-graph · 项目指南(面向 AI 会话)

## 这是什么

苏科版初中数学**知识图谱 + 动态演示**单文件应用。唯一交付物:

- **`app/index.html`** —— 约 350KB 单文件,31 个条目(30 教材章 + 八上月考精讲)/ 50 个可拖动演示,**完全离线**(原生 Canvas 场景引擎,不依赖 GeoGebra / 任何 CDN)。

## 生成链(唯一构建入口)

```
python3 app/build.py
```

读取 `app/chapters_base.json`(31 章元数据)+ `app/native.js`(引擎 + 10 个精调演示)+ `app/scenes.js`(40 个 JSON 场景)+ `app/scene.js`(校验器)+ `app/llm.js`(拍照生题模型池)+ `app/SCENE_SPEC.md`(场景规范,兼作大模型提示词),注入 `app/shell.html` 外壳,输出 `app/index.html`。构建时断言:31 章 / 50 演示 / 每章至少 1 个演示。

## 改动流程

| 想做什么 | 改哪里 |
|----------|--------|
| 加 / 改一个演示 | `app/scenes.js` 按 SCENE_SPEC 写 `'章-序': {...}` 场景(或 `app/native.js` 写精调版),再在 `chapters_base.json` 对应章登记演示元数据 |
| 加 / 改一章 | `app/chapters_base.json`(grade / vol / name / kbhtml / demos) |
| 改拍照生题 | `app/llm.js`(模型池)、`app/scene.js`(校验)、`app/SCENE_SPEC.md`(输出格式) |
| 改版式 / 面板 | `app/shell.html` |
| 重建交付物 | `python3 app/build.py` → 必须看到 "31 chapters, 50 demos" 才算成功 |

## 场景规范要点(详见 app/SCENE_SPEC.md)

- 演示 = 纯 JSON 场景(view / params / pts / draw / read),表达式跑在**白名单解释器**里,无 eval;模型输出的场景必须先过 `scene.js` 的 validateScene。
- 题设约束(中点、对称、垂足、交点)写成表达式,由推导保证,拖动时恒成立。
- 拍照生题流水线必须**人工确认**后才入库;API Key 只存浏览器 localStorage。
- 运行日志:默认落盘。`serve.py`(静态服务 + `POST /__log` 接收器)把 `shell.html` AppLog 的日志(请求端点/耗时/状态码/响应摘录/全局异常,Key 打码)自动追加写入 `logs/runtime.log`;App 端 fetch 失败(file:// 或服务器未开)静默跳过。`llm.js` 的 fetchJson/chat/discoverModels/testModel/generateScene 全链路埋点。诊断大模型连接问题先看 `logs/runtime.log`。开发/自托管一律用 `python3 serve.py [端口]`(等效并取代 http.server)。

## 仓库约定

- 推送一律 `origin`(https://github.com/SourceAstra/math-graph,main 分支)。
- 许可证 MIT(见 `LICENSE`)。
- `.gitignore` 排除试卷 PDF(`*.pdf`)、`.astramap/`、`/demo.html`、`*_v2.html`、`__pycache__/`——试卷 PDF 是第三方版权内容,**不得入库**。
- 旧版 GeoGebra 内嵌课件(examples/starter-pack)与"拍照→ggb"技能线(references/、SKILL.md、pack_ggb.py)已退役,不要在当前工作树里重建它们。
