# 动效咒语与心法

## 一、万能动效咒语（提示词模板，直接复制给编码 agent）

```text
用 GSAP + ScrollTrigger（或 Motion for React）实现滚动驱动动效：
- 全站禁用 linear 缓动，统一 ease-out（cubic-bezier(0.16,1,0.3,1)）
- 标题进场：字符逐个 mask 揭示，stagger 50ms
- 卡片列表：进入视口后依次上浮 24px + 淡入，stagger 80ms
- 主视觉：轻微视差（背景 0.3 倍速）+ 环境光晕 + 细噪点纹理覆盖
- 微交互（hover/active）200-300ms，只动 transform 和 opacity（GPU 合成层）
- 克制原则：动效只服务 3 个关键节点，其余静态
- 参考质感：Linear / Stripe / Vercel 官网
```

## 二、动效黑话五参数（给需求/验收对齐用）

| 参数 | 含义 | 默认建议 |
|---|---|---|
| 触发 | 进入视口 / 滚动进度 / 悬停 / 点击 | 首屏关键节点用滚动进入视口 |
| 属性 | 动什么 | 只动 `transform` 与 `opacity` |
| 时长 | 一次动画多久 | 微交互 200–300ms；进场 400–800ms |
| 缓动 | 速度曲线 | 一律 ease-out / spring，绝不 linear |
| 错峰 | 多元素延迟 | 标题字 stagger 50ms；卡片 stagger 80ms |

## 三、大厂味三条心法

1. **缓动即气质**：一律 ease-out / spring，绝不 linear——大厂与小作坊的差距九成在此。
2. **只动 transform / opacity**：GPU 合成层，保 60fps。
3. **克制**：高级感 = 90% 静止 + 10% 精准动效；处处都动 = 廉价感。

## 四、落地检查

- 动效只服务 3 个关键节点；其余保持静态。
- 优先用 CSS/组件库自带动效能力；需要时间线时再上 Motion/GSAP。
- 真机/浏览器截图验收走 `shipgate-midscene`（视觉 E2E），不要只凭“编译通过”交差。
