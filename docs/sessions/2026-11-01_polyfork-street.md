# 会话：Polyfork 近景点缀 + 屋顶黑盖修复
- 日期：2026-11-01
- 项目：city-meridian

## 目标
试点接入 Polyfork 行道树与屋顶广告牌；修掉写字楼顶「黑色盖子」；保持相机禁仰视钳制。

## 黑盖原因与改法
- **原因**：高层办公顶层 `设备层` 与 `addRoof` 机房体块共用 `skinMat('crown')`，颜色 `0x23282d`、金属度 0.7，远看像整栋楼顶扣了一块黑盖。
- **改法**：`crown` 改为浅灰 `0xb0b8c0`、roughness 0.58、metalness 0.28；默认屋顶核心体块略缩小（0.32→0.24 平面、高度 3.2→2.6）。冷却塔/桅杆仍保留。未动广告牌试点逻辑。

## Polyfork 放置规则
- 资产：`public/polyfork/street-tree-0d33f3.glb`、`rooftop-billboard-48a23e.glb`（米制；树约 6 m 高，牌约 7.4×5.8×2.1 m）
- 行道树：仅 **星湾大道**，按路长约每 95 m 一档、左右交替，共少量实例，随机旋转/缩放；**不替换**原有参数化行道树
- 广告牌：仅 **星湾中心**、**天际中心** 屋顶（height≥100），`y = height + 0.2`，朝向跟建筑 `rot`，缩放 0.85
- 加载：`GLTFLoader`；几何标记 `polyforkShared` 以免 `clear` 误 dispose；accent 根标记 `polyforkAccent` 防重复

## 改动文件
- `src/polyfork.ts`（新）
- `src/view.ts`（crown、装饰接入、clear 跳过共享几何；相机钳制保留）
- `public/polyfork/*.glb`
- `README.md`（来源与 licensing）

## 验证
- `npm test` 9 passed；`tsc --noEmit` / `build` 通过（含 dist/polyfork）
- 冒烟：人口 10,982 / 告警 0；两 GLB HTTP 200 且页面已拉取；`maxPolarAngle = π/2-0.04` 与 `clampAboveGround` 仍在

## 自测
1. `npm run dev` → 星湾 →「街区镜头」
2. 星湾大道两侧应能看到少量写实树冠（与参数化树并存）
3. 星湾中心、天际中心楼顶有广告牌；其它楼顶为浅灰机房而非黑盖
4. 左键上拖到极限仍停在近水平，不能地下仰视

## 否决
- 不替换参数化楼体/路网/仿真；不整库镜像 Polyfork；不 commit；不升 three