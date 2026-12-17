---
name: shipgate-frontend-kit
description: 前端参考库与动效选型路由入口。视频项目前端、官网/产品页、UI 交互与高级感页面开发，或需要 shadcn/ui、Magic UI、Motion、Lenis、anime.js、AntV Infographic 等组件/动效源码参考时使用；部署时 MIT 白名单源码托管在 ~/.config/shipgate/kits/frontend（未部署先跑 shipgate kits install frontend），素材与受限资源只走开发链接。
---

# shipgate-frontend-kit — 前端参考库与动效选型路由

视频项目（前端页面、官网、交互界面、动效选型）只是本 skill 的**路由定位**：参考库本身是 ShipGate 全局托管资产，不复制进视频项目仓库、不写死视频项目路径。

## 一、先确认本地参考库（按需读取，不整库加载）

- 查看状态：`shipgate kits status`（`--json` 可机读）；纯本地、不联网。
- 一键部署（可选部署，不进 `install --yes` 默认）：`shipgate kits install frontend`；或随安装一起：`shipgate install --with-frontend-kit`。
- 更新已托管源码：`shipgate kits update frontend`（脏目录拒绝覆盖）。
- 托管目录：`~/.config/shipgate/kits/frontend/`（可用 `kits.frontendDir` 配置覆盖）；入口索引：`~/.config/shipgate/kits/frontend/INDEX.md`。
- 只有 **MIT 白名单**仓库会在部署时被浅克隆：`shadcn-ui`、`magicui`、`motion`、`lenis`、`animejs`、`antv-infographic`、`inspira-ui`。其余（GSAP、Aceternity UI、three.js、Semi Design、灵感与素材站）只登记开发链接，**绝不克隆源码**。
- 克隆目录只是只读参考：不要执行其中的脚本/构建/`npm install`，也不要整仓读入上下文，先看 `INDEX.md` 再按需读具体子目录或文件。

## 二、三层选型矩阵（详表见 `references/selection-matrix.md`）

| 层 | 首选 | 备选 / 注意 |
|---|---|---|
| 组件底座（copy-paste） | `shadcn/ui`（MIT） | `Magic UI`（MIT，展示型动效组件）；Vue 项目用 `Inspira UI`（MIT）；`Aceternity UI` 仅链接（禁止模板转售） |
| 动效引擎 | `Motion`（MIT，React 首选） | `anime.js`（MIT，轻量万能）；`GSAP + ScrollTrigger` 仅链接（自定义免费许可，项目内 `npm i gsap`，不打包源码） |
| 丝滑滚动 | `Lenis`（MIT） | 与 GSAP ScrollTrigger 或 Motion 搭配 |
| 信息图 / 长图 | `AntV Infographic`（MIT） | 同时覆盖 AI 友好的信息图技能 |
| 3D（可选） | `three.js`（仅链接，项目内 npm 安装） | 仓库巨大，只留链接与用法 |
| 灵感 / 素材 | `references/material-links.md` 中的开发链接 | Codrops / CodePen / Awwwards / godly.website / LottieFiles / CSS-Inspiration 等只做链接，不复制内容 |

## 三、标准使用流程

1. 先做选型：按上表选 1 个组件底座 + 1 个动效引擎（克制原则：一组作品一个主风格）。
2. 读本地源码：看 `~/.config/shipgate/kits/frontend/INDEX.md`，进入对应库子目录按需读组件/文档（如 `shadcn-ui/apps/v4/registry`、`magicui/apps/www/registry`、`motion/packages/motion`）；未部署就先 `shipgate kits install frontend`。
3. 写页面动效前先读 `references/motion-recipes.md` 的“万能动效咒语”与“大厂味三条心法”。
4. 找灵感或受限资源时读 `references/material-links.md` 的开发链接，不要从链接站抓源码进 ShipGate 或业务仓库。
5. 组件集成遵循上游模式：`shadcn/ui` / `Magic UI` 按 copy-paste 复制到项目自己的组件目录；`Motion`/`Lenis`/`anime.js`/`AntV Infographic`/`Inspira UI` 在项目内按上游文档安装依赖；`GSAP`/`three.js` 同样在项目内 `npm i`，不要把源码打包进仓库。

## 四、协议红线（必须遵守）

- **GSAP**：自定义免费许可（非 OSI 开源）；商用可免费，但只通过项目依赖引入，不把源码打包进本仓库/开源仓库。
- **Aceternity UI**：无官方公开仓库；可借鉴自研，禁止作为模板整体转售/再分发，开源项目优先用 Magic UI 平替。
- **three.js**：MIT 但仓库巨大；项目内 npm 安装，参考库只留链接。
- **Semi Design**：自定义许可文件，集成前人工核对 LICENSE。
- **Codrops / CSS-Inspiration / CodePen / LottieFiles**：部分内容 CC BY-NC 或未标 SPDX；借鉴思路/按单条许可使用，引用前核对。

## 五、一键部署与自检

```bash
shipgate kits status                 # 查看已托管源码库与缺失项
shipgate kits install frontend       # 可选部署：MIT 白名单浅克隆 + INDEX.md（镜像 fallback）
shipgate kits update frontend        # 更新已托管源码库
shipgate install --with-frontend-kit # 随 harness 安装一并部署（可选开关，非默认）
```
