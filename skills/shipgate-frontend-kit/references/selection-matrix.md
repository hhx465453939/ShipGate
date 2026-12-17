# 前端参考库选型矩阵

> 来源：前端动效与组件库选型评估报告（2026-12-17）。Star 数随上游变化，选型以协议、定位与集成方式为准。

## 一、组件层（copy-paste 模式，最快见效）

| 名称 | 仓库/官网 | 协议 | 定位与用法 |
|---|---|---|---|
| shadcn/ui | https://github.com/shadcn-ui/ui | MIT | 现代组件底座；源码直接复制进项目，React + Tailwind 事实标准；`npx shadcn@latest init` |
| Magic UI | https://github.com/magicuidesign/magicui | MIT | Landing Page 炫酷动效组件（文字逐字揭示、光束扫过、数字滚动、聚光灯卡片），shadcn 同款复制模式 |
| 21st.dev / magic-mcp | https://github.com/21st-dev/magic-mcp | ISC | 官方 MCP：让 Agent 在对话里检索并写入漂亮组件（可选集成路径） |
| Inspira UI | https://github.com/unovue/inspira-ui | MIT | Vue/Nuxt 生态的 Magic UI + Aceternity 合体平替 |
| Aceternity UI | https://ui.aceternity.com | 自定义（禁止模板转售） | 无官方公开 GitHub 仓库；3D 卡片、光束背景、星空 canvas；自用借鉴可，开源集成优先用 Magic UI 平替 |
| Semi Design | https://github.com/DouyinFE/semi-design | 自定义许可文件 | 字节系设计系统，中文文档友好，偏产品后台；集成前核对 LICENSE |

## 二、动效引擎层

| 名称 | 仓库/官网 | 协议 | 定位与用法 |
|---|---|---|---|
| Motion（原 Framer Motion） | https://github.com/motiondivision/motion | MIT | React 首选：弹簧物理、`whileInView` 滚动进场、布局动画、手势开箱即用 |
| GSAP + ScrollTrigger | https://github.com/greensock/GSAP | 自定义免费许可（非 OSI） | 时间线、滚动叙事、视差、字符分割；商用免费，项目内 `npm i gsap`，不打包源码 |
| anime.js | https://github.com/juliangarnier/anime | MIT | 轻量万能：CSS/SVG/DOM/对象通吃，v4 API 现代 |
| Lenis | https://github.com/darkroomengineering/lenis | MIT | 平滑惯性滚动，与 GSAP ScrollTrigger 黄金搭档 |
| Lottie-web | https://github.com/airbnb/lottie-web | MIT | AE 导出 JSON 动画上网页，素材来自 LottieFiles |
| three.js | https://github.com/mrdoob/three.js | MIT | WebGL 3D 事实标准；仓库巨大，只留链接 + 项目内 npm 安装 |

## 三、灵感与学习池（开发链接）

| 名称 | 链接 | 说明 |
|---|---|---|
| CSS-Inspiration | https://github.com/chokcoco/CSS-Inspiration | 中文纯 CSS 技巧大全；仓库未标 SPDX，引用前核对 |
| Codrops | https://tympanus.net/codrops/ | 前沿效果 demo + 教程（源码托 GitHub: https://github.com/codrops）；部分 CC BY-NC |
| CodePen | https://codepen.io | 单文件效果活字典，搜 gsap / scroll / text reveal |
| Awwwards | https://www.awwwards.com | 获奖网站日榜 |
| godly.website | https://godly.website | 精选高级感网站 |
| LottieFiles | https://lottiefiles.com | AE 动画 JSON 素材 |
| three.js Journey | https://threejs-journey.com | three.js 学习课程（付费） |

## 四、给 Agent 项目的集成路径

1. **MCP 路线**：装 `21st-dev/magic-mcp`（ISC），对话中检索/写入组件。
2. **Skill 路线**：本 skill 即路由入口：选型矩阵 + 动效咒语 + 本地 MIT 源码库 + 素材链接。
3. **模板路线**：`shadcn init` + Magic UI 组件预置进脚手架，新项目起步即有大厂底子。
4. **信息图能力**：`AntV Infographic`（MIT）与审美种子库配合长图/信息图产出。
