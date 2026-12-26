# GitHub 二次检索与整合（2026-12-07）

| 项目 | 本轮核对 | 决策 |
| --- | --- | --- |
| [THREEx.ProceduralCity](https://github.com/jeromeetienne/threex.proceduralcity) | 阅读threex.proceduralcity.js及MIT-LICENSE.txt；源码包含窗格明暗随机化与上下顶点光照渐变 | 移植这两项算法到src/city-appearance.ts，适配BufferGeometry、固定种子与合批；不引入旧版Three.js |
| [City Tour](https://github.com/jstrait/city-tour) | 核对MIT及路网→地块→建筑→模型的架构；已有项目采用相近布局流程 | 本轮不再次移植生成器，避免破坏现有八街坊及交通逻辑 |
| [random-city](https://github.com/CatsJuice/random-city) | 核对React+Three.js城市与天气展示；本次所见仓库页面未显示可确认的开源许可 | 不复制源码或资产，不引入第二套React渲染架构 |
| [walkable-city](https://github.com/freak419/walkable-city) | 搜索结果提及实例化植被；仓库及原文件访问未成功，未完成许可/实现核验 | 不以搜索摘要作为代码引入依据 |

## 实际接入
- 4×4建筑图集：64个窗格有稳定的亮灭、亮度和暖冷色变化；白天与夜间共用网格位置。按建筑ID、楼层标高映射，楼层切换不会重新随机。
- 圆柱/盒体均按3.6m开间和4m模数映射UV，图集扩大不会把窗户缩成原来的四分之一，屋顶仍使用独立材质。
- 树冠和灌木烘焙顶部/底部顶点渐变，合批保留color属性；同一源几何用于不同材质时补白或剔除颜色，避免merge失败。
- 新增纹理显存和植被颜色属性；不增加模型面数或光源，不引入每帧纹理更新。发布包包含THIRD_PARTY_NOTICES.txt及完整MIT声明。

## 验收
38项回归、TypeScript及构建通过；新模块行/分支覆盖率100%。昼夜、50mm近景、选楼及四层剖切实景通过，无捕获error。1280×720夜景5秒采样33.6FPS/P95 40.8ms；总览322 calls/709782 triangles，未增加几何绘制预算。单次首帧3.951s；没有本轮同会话改动前A/B，不据此宣称性能提升。HTTP200/278ms及发布许可文件通过，58951临时服务已清理。当前无Git仓库，未提交。

---

# 同类项目参考（2026-12-01）

- City Tour：https://github.com/jstrait/city-tour 。先生成路网、临路地块与建筑；本项目借鉴流程，自行实现街坊内支路与临路建筑。
- Procedural Cities：https://github.com/lanmower/Procedural-Cities 。路网提取街坊并递归划分地块；本项目现有规则网格采用简化的矩形地块与冲突检查，不复制源码。
- 3d.city：https://github.com/lo-th/3d.city 。使用独立 Worker 运行仿真；作为后续交互响应优化方向，本次未引入。
- Metropolis：https://github.com/rebollo507/Metropolis 。使用截图及场景矩阵进行验收；本次未复制代码。

本轮增加八条内部支路和沿路建筑，降低总览雾效；原存档保留，默认场景使用 v7 新键。16项回归通过，无建筑重叠、告警0、岗位与产运满足率100%。实际帧率及新布局视觉仍需浏览器复测。
