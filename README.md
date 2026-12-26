# 城脉 City Meridian

写实滨海片区。用道路、河流、公园、写字楼、厂房、物流园和泊位拼一张自己的地图，业务链路随布局重算。

尺寸先给小型、中型、大型、旗舰四档建议。选中之后可以改长度、宽度和高度，上限取现实中的最大值：建筑高 1000 m，道路宽 150 m，高架桥面 270 m，河宽 2000 m。

```bash
npm install
npm test
npm run dev
```

开发服务默认端口 5198。打开就是星湾社区：约一万一千人的写字楼社区，左侧是帮助，顶栏定焦 16、24、35、50、85、135 mm，点一下切到该焦段。街区镜头用 24 mm 站在星湾大道看塔楼。点一栋楼可以按层剖切，再点「看本层」。底栏「港区」载入未名滨海。需求说明在 `D:\grok\notes\discussions\2026-10-31_city-meridian-prd.md`。

## 近景点缀（Polyfork）

星湾大道旁少量行道树、星湾中心与天际中心屋顶广告牌使用 [Polyfork](https://polyfork.dev/) 的米制 GLB，文件在 `public/polyfork/`：

- `street-tree-0d33f3.glb`
- `rooftop-billboard-48a23e.glb`

许可：可商用、免署名；**禁止再分发素材文件本身**。详见 https://polyfork.dev/licensing 。调研手册：`D:\grok\research\tokufxug-polyfork-3d-assets-handbook-2026-11-01.md`。点缀不替换参数化楼体、路网与仿真。
