# 会话：相机禁止地下仰视
- 日期：2026-11-01
- 项目：city-meridian

## 目标
测试反馈：可从底部 / 地下仰视透视。应只有俯视与环视，没有仰视。收紧轨道极角与高度钳制。

## 结论
根因是 `OrbitControls.maxPolarAngle = Math.PI * 0.62`（约 112°），超过水平 `π/2`，相机会落到目标点以下形成仰视。已改为近水平上限，并每帧钳制目标高度与相机高度；中键平移改为世界水平面（`screenSpacePanning = false`）。定焦、剖切「看本层」、星湾/港区 `look` 后同样走钳制。

## 改动
- `src/view.ts`
  - `minPolarAngle = 0.08`（近正俯视）
  - `maxPolarAngle = Math.PI / 2 - 0.04`（约 87.7°，近水平环视，不穿到目标以下）
  - `screenSpacePanning = false`
  - 新增 `clampAboveGround()`：`target.y ≥ 1.2`，`camera.y ≥ 1.5`，phi 夹在 min/max；在构造、`look`、`orbit`、`tick` 调用

## 验证
- `npm test`：9 passed
- `npx tsc --noEmit`：通过
- `npm run build`：通过
- 无头短冒烟：星湾打开后连点「抬头」并上拖画布，页面仍为人口 10,982 / 告警 0；Vite 与 Chrome 已停

## 自测
1. `npm run dev`，打开星湾。
2. 预览模式按住左键向上拖到极限：画面应停在近水平环视，看不到建筑底面 / 地面「天花板」。
3. 连点顶栏「抬头」同效应；「低头」可回到俯视。
4. 点「看本层」、切换定焦、点「港区」再拖相机，仍不能穿到地下仰视。

## 未竟 / 下一刀
- 帮助文案仍写「抬头」，语义是抬向水平，不是穿地仰视；若易误解可再改文案（非必须）。

## 否决
- 不改仿真、不升 three、不加新依赖