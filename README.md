# 城脉 · City Meridian

> 基于 TypeScript 与 Three.js 的**写实滨海片区 3D 参数化城市观察与交互沙盘**。

用道路、河流、公园、写字楼、厂房、物流园与港区泊位自由拼装滨海城市片区；业务链路（人口、岗位、产运、配送）随空间布局实时重算，并支持专业相机定焦切换、全天候天气光照与建筑逐层剖切观察。

---

## 实机截图

### 星湾社区（24mm 街区镜头 · 10,982 人口 · 实时渲染指标）
![城脉星湾社区](docs/showcase/starbay-street.png)

---

## 核心特性

- **双预设滨海场景**：
  - **星湾社区**：约 1.1 万人的滨海写字楼与生活片区，默认 24mm 街区镜头站在星湾大道仰望高层塔楼。
  - **未名滨海（港区）**：底栏一键切换港区物流与泊位场景。
- **参数化建造与现实尺度上限**：
  - 提供小型、中型、大型、旗舰四档预设，选中后可自由调节长、宽、高（建筑最高 `1000 m`，道路宽 `150 m`，高架桥面 `270 m`，河宽 `2000 m`）。
- **专业相机定焦与逐层剖切**：
  - 顶栏提供 **16 / 24 / 35 / 50 / 85 / 135 mm** 定焦镜头一键切换，支持环视与俯仰微调；
  - 点击任意建筑可按楼层列出标高与用途，并点击「看本层」进行逐层剖切观察。
- **多时段天气与光照系统**：支持 **晴 / 多云 / 阴 / 雨 / 雾 / 夜** 实时切换，配合 4×4 确定性程序化立面纹理图集与房间亮度变化。
- **场景导出 / 导入与截图**：内置布局 JSON 导出导入、平面网格模式及一键高清截图。

---

## 技术栈与项目结构

- **核心框架**：TypeScript + Vite + Three.js（程序化 `BufferGeometry` + 物理立面 UV）
- `src/`：城市参数化建模、道路/水系/建筑生成、相机定焦控制、天气光照与业务链路仿真
- `tests/`：核心几何、布局与仿真单元测试
- `public/`：静态资源与近景点缀模型

---

## 快速开始

```bash
git clone https://github.com/Zhengron/city-meridian.git
cd city-meridian
npm install
npm test
npm run dev
```

开发服务默认运行在端口 `5198`（打开浏览器访问 <http://localhost:5198>）。

---

## 第三方致谢与许可说明

- 程序化建筑立面亮度与顶点光效适配自 [THREEx.ProceduralCity](https://github.com/jeromeetienne/threex.proceduralcity)（MIT License），详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 星湾大道近景行道树与屋顶广告牌点缀兼容 [Polyfork](https://polyfork.dev/) 米制模型（`street-tree-0d33f3.glb`、`rooftop-billboard-48a23e.glb`）。遵循其[许可说明](https://polyfork.dev/licensing)（禁止公开仓库再分发原始素材文件），本仓库不包含这些 `.glb` 文件；缺失时参数化城市、路网与仿真功能正常运行，如需显示装饰点缀可自行从官网下载放入 `public/polyfork/`。
- 本项目源码采用 [MIT License](LICENSE) 开源。
