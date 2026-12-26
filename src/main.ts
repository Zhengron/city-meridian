import { FrameLoop } from './frame-loop'
import { CBD_POSE, COAST_POSE, createCbd, type Pose } from './cbd'
import { CATALOG, clampSize, getItem, GROUPS, GROUP_LABEL, measure } from './catalog'
import { cloneCity, OCEAN, paintTerrain, SHORE, uid } from './city'
import { scalePolyline } from './geom'
import { createSeed } from './seed'
import { simulate } from './sim'
import type { City, Place, Poly, Pt, SimResult, Size } from './types'
import { buildingFloors } from './floors'
import { CityView, WEATHERS, type WeatherId } from './view'

const bootStarted=performance.now()
const QA_MODE = new URLSearchParams(location.search).has('qa')
const SAVE_KEY = 'city-meridian-v8-dense'
const FOCALS = [16, 24, 35, 50, 85, 135]
const LINK_LABEL: Record<string, string> = {
  commute: '通勤',
  shop: '购物',
  school: '就学',
  clinic: '就医',
  leisure: '游憩',
  ship: '出货',
  deliver: '配送',
  sea: '海运',
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const city = loadCity()
const cityReady=performance.now()
let sim: SimResult = simulate(city)
const simReady=performance.now()
const view = new CityView(canvas)
const rendererReady=performance.now()
let selected: string | null = null
let floorFocus: number | null = null
let catalogId = 'local'
const drafts = new Map<string, Size>(CATALOG.map((item) => [item.id, { ...item.anchor }]))
let mode: 'select' | 'place' | 'poly' | 'rect' | 'paint' = 'select'
let pressX = 0
let pressY = 0
let pressMoved = false
let poly: Pt[] = []
let rect: { x: number; z: number } | null = null
let painting = false
let libraryOn = false
let helpOn = false
let showGrid = false
let showLinks = false
let projection: 'persp' | 'ortho' = 'persp'
let pose: Pose = poseFor(city)
let focal = pose.focal
let speed = 1
let weather: WeatherId = 'sunny'
let dirty = false
const undo: City[] = []
const redo: City[] = []
let inspectorFor: string | null = null

const envEl = document.querySelector<HTMLElement>('#env')!
const orbitEl = document.querySelector<HTMLElement>('#orbit')!
const kpiEl = document.querySelector<HTMLElement>('#kpi')!
const dockEl = document.querySelector<HTMLElement>('#dock')!
const libEl = document.querySelector<HTMLElement>('#library')!
const helpEl = document.querySelector<HTMLElement>('#help')!
const focalEl = document.querySelector<HTMLElement>('#focal')!
const statusEl = document.querySelector<HTMLElement>('#status')!
const brandNote = document.querySelector<HTMLElement>('#brand-note')!
const inspectorEl = document.querySelector<HTMLElement>('#inspector')!
const nameEl = document.querySelector<HTMLInputElement>('#city-name')!
nameEl.value = city.name

nameEl.addEventListener('change', () => {
  pushUndo()
  city.name = nameEl.value.trim() || '未名滨海'
  nameEl.value = city.name
  dirty = true
  persistSoon()
})

function loadCity(): City {
  if (QA_MODE) return createCbd()
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return createCbd()
    const parsed = JSON.parse(raw) as City
    if (parsed.schema !== 1 || !parsed.terrain) return createCbd()
    return parsed
  } catch {
    return createCbd()
  }
}

function poseFor(next: City): Pose {
  if (next.name === '未名滨海') return COAST_POSE
  return CBD_POSE
}

let saveTimer = 0
function persistSoon(): void {
  if (QA_MODE) return
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(city))
    } catch {
      /* 工作区地形较大时，浏览器可能拒绝写入。导出 JSON 仍可用。 */
    }
  }, 400)
}

function pushUndo(): void {
  undo.push(cloneCity(city))
  if (undo.length > 20) undo.shift()
  redo.length = 0
}

function restore(next: City): void {
  city.name = next.name
  city.clockMin = next.clockMin
  city.terrain = next.terrain
  city.objects = next.objects
  city.roads = next.roads
  city.rivers = next.rivers
  city.zones = next.zones
  nameEl.value = city.name
  selected = null
  inspectorFor = null
  refresh()
}

function refresh(): void {
  sim = simulate(city)
  syncView()
  paintChrome()
  paintInspector()
  persistSoon()
}

function syncView(): void {
  const item = getItem(catalogId)
  view.sync(city, sim, {
    selected,
    floor: floorFocus,
    grid: showGrid,
    links: showLinks,
    draft: mode === 'poly' ? poly : null,
    draftWidth: drafts.get(catalogId)?.width ?? item.anchor.width,
    draftElevated: item.id === 'elevated' || item.id === 'sea-approach',
  })
}

function paintChrome(): void {
  const hour = Math.floor(city.clockMin / 60) % 24
  const minute = Math.floor(city.clockMin % 60)
  const stamp = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  const sky = WEATHERS.find((item) => item.id === weather) ?? WEATHERS[0]
  envEl.className = 'panel'
  envEl.innerHTML = `<strong>${stamp}</strong><span>${sky.blurb} · ${speed === 0 ? '已暂停' : '推演中'}</span><div class="wx">${WEATHERS.map((item) => `<button type="button" data-wx="${item.id}" class="${item.id === weather ? 'on' : ''}">${item.label}</button>`).join('')}</div>`
  orbitEl.className = 'panel'
  orbitEl.innerHTML = `<span>环视</span><button type="button" data-orbit="left">左转</button><button type="button" data-orbit="right">右转</button><button type="button" data-orbit="up">抬头</button><button type="button" data-orbit="down">低头</button>`
  if (brandNote) brandNote.textContent = city.name === '星湾社区' ? '万人写字楼社区' : '滨海片区'
  const k = sim.kpis
  const cells = [
    ['人口', formatNum(k.population), false],
    ['岗位', pct(k.jobFill), k.jobFill < 0.85 && k.jobDemand > 0],
    ['产运', pct(k.shipFill), k.shipFill < 0.8 && k.output > 0],
    ['配送', pct(k.deliverFill), k.deliverFill < 0.8 && k.freightNeed > 0],
    ['告警', String(k.alerts), k.alerts > 0],
  ]
  kpiEl.innerHTML = cells
    .map(([label, value, warn]) => `<div class="panel kpi${warn ? ' warn' : ''}"><b>${value}</b><span>${label}</span></div>`)
    .join('')
  const group = (tools: [string, string, boolean][]) =>
    `<div class="dock-group">${tools
      .map(([id, label, on]) => `<button data-act="${id}" class="${on ? 'on' : ''}">${label}</button>`)
      .join('')}</div>`
  dockEl.className = 'panel'
  dockEl.innerHTML = [
    group([
      ['pause', speed === 0 ? '继续' : '暂停', speed === 0],
      ['s1', '1×', speed === 1],
      ['s8', '8×', speed === 8],
      ['s32', '32×', speed === 32],
    ]),
    group([
      ['help', '帮助', helpOn],
      ['build', '建造', libraryOn],
      ['frame', '街区镜头', false],
      ['cbd', '街区', city.name === '星湾社区'],
      ['seed', '港区', city.name === '未名滨海'],
    ]),
    group([
      ['links', '业务', showLinks],
      ['grid', '网格', showGrid],
      ['proj', projection === 'persp' ? '平面' : '透视', projection === 'ortho'],
      ['shot', '截图', false],
      ['export', '导出', false],
      ['import', '导入', false],
    ]),
  ].join('')
  focalEl.className = 'panel'
  focalEl.innerHTML = `<span>定焦</span>${FOCALS.map(
    (mm) => `<button data-mm="${mm}" class="${focal === mm && projection === 'persp' ? 'on' : ''}">${mm}</button>`,
  ).join('')}<em>mm</em>`
  statusEl.textContent = toolStatus()
  helpEl.hidden = !helpOn
  libEl.hidden = !libraryOn
  if (helpOn) paintHelp()
  if (libraryOn) paintLibrary()
}

function paintLibrary(): void {
  const current = getItem(catalogId)
  const size = drafts.get(catalogId) ?? current.anchor
  const groups = GROUPS.map((group) => {
    const cards = CATALOG.filter((item) => item.group === group)
      .map(
        (item) =>
          `<button class="card${item.id === catalogId ? ' on' : ''}" data-cat="${item.id}"><b>${item.name}</b><small>${item.summary}</small></button>`,
      )
      .join('')
    return `<h2>${GROUP_LABEL[group]}</h2>${cards}`
  }).join('')
  const chips = current.suggestions
    .map((s) => `<button class="chip" data-sug="${s.id}">${s.name}</button>`)
    .join('')
  libEl.className = 'panel'
  libEl.innerHTML = `<h2>建造</h2>
    <ol class="steps">
      <li>点选下面的元件。</li>
      <li>用小型到旗舰起算，或直接改长、宽、高。</li>
      <li>${placeHint(current)}</li>
    </ol>
    ${groups}
    <h2>当前元件 · ${current.name}</h2>
    <div class="seg">${chips}</div>
    ${sizeFields(current.id, size)}
    <p class="note">${current.limitNote} 建议值可以直接改，直到这个上限。</p>`
}

function placeHint(item: ReturnType<typeof getItem>): string {
  if (item.group === 'road' || item.id === 'river') return '在地面逐点单击，双击或按 Enter 结束这条线。'
  if (item.group === 'zone') return '在地面按下，拖到对角后松开。'
  if (item.id === 'land' || item.id === 'ocean' || item.id === 'shore') return '按住左键在地面涂抹。'
  return '在地面单击一次，建筑会落在光标处。楼要贴着支路、次干道、主干道、滨海路或桥梁，缝不超过 8 米。'
}

function paintHelp(): void {
  helpEl.className = 'panel'
  helpEl.innerHTML = `<header class="help-head"><h2>帮助</h2><button id="help-close" type="button">收起</button></header>
    <p class="lede">打开即是星湾社区：约一万五千人的写字楼社区。塔楼、住区、商场、两所小学、医院、消防、冷链和中央公园都已排好，用来预览街墙和每一层。</p>
    <h2>看街区</h2>
    <ol class="steps">
      <li>预览时按住左键拖动即可环视，右键同样可以。中键平移，滚轮只移动机位。方向键，或顶栏「左转」「右转」「抬头」「低头」，也能转。</li>
      <li>焦距用下方定焦：16、24、35、50、85、135 mm。点一下就切到该焦段，不必慢慢滚动。</li>
      <li>「街区镜头」回到星湾大道南侧，24 mm 看向塔楼和中央公园。点 35 或 50 会立刻收到楼身，「平面」改成正射，再点任意定焦回到透视。</li>
      <li>右上角切换天气：晴、多云、阴、雨、雾、夜。打开时是晴天，天空是蓝的。</li>
    </ol>
    <h2>建造</h2>
    <ol class="steps">
      <li>点底栏「建造」，左侧列出道路、建筑和绿地。</li>
      <li>先选元件，再选小型、中型、大型或旗舰。数字可以改到现实上限。</li>
      <li>建筑：地面单击一次。道路和河流：逐点单击，双击或 Enter 结束。范围：拖拽对角。海洋、陆地、岸线：按住涂抹。</li>
      <li>单击已经放下的楼，右侧按层列出标高和用途。再点一层会切掉上面的楼板，「看本层」把机位收到这一层。</li>
    </ol>
    <h2>为什么是未开口</h2>
    <p>住宅、写字楼和厂房要贴着支路、次干道、主干道、滨海路或桥梁，建筑边缘离路缘不超过 8 米。快速路、高架和匝道不能直接开门。步行街只给商业、广场和公园开门。</p>
    <h2>快捷键</h2>
    <p>Esc 回到点选。Delete 删除。R 旋转建筑。方向键环视。Ctrl+Z 撤销，Ctrl+Y 重做。建造时左键用来落笔，环视改用右键或顶栏按钮。</p>
    <p class="muted">「街区」重新载入这份社区。「港区」是更大的未名滨海片区。</p>`
  helpEl.querySelector('#help-close')?.addEventListener('click', () => {
    helpOn = false
    paintChrome()
  })
}

function toolStatus(): string {
  if (!libraryOn) return '现在是预览。左键拖动环视，滚轮移动机位，定焦点一下切换焦段。要加建筑，先点「建造」。'
  const item = getItem(catalogId)
  if (mode === 'poly') return `正在画「${item.name}」。沿地面逐点单击，双击或 Enter 结束。`
  if (mode === 'rect') return `正在划「${item.name}」。按下拖到对角，松开完成。`
  if (mode === 'paint') return `正在涂「${item.name}」。按住左键涂抹。`
  if (mode === 'place') return `正在放「${item.name}」。在地面单击一次即可。Esc 回到点选。`
  return `先点一个元件。当前高亮是「${item.name}」：${placeHint(item)}`
}

function sizeFields(id: string, size: Size): string {
  const labels = labelsFor(id)
  return `<div class="row">
    ${labels.length ? field('length', labels.length, size.length) : ''}
    ${field('width', labels.width, size.width)}
    ${labels.height ? field('height', labels.height, size.height) : ''}
  </div>`
}

function field(key: string, label: string, value: number): string {
  return `<label class="field"><span>${label}</span><input data-size="${key}" type="number" step="1" value="${round(value)}" /></label>`
}

function labelsFor(id: string): { length: string; width: string; height: string } {
  const item = getItem(id)
  if (item.group === 'road') return { length: '中心线长度', width: '横断面宽度', height: item.max.height > 0 ? '桥面标高' : '' }
  if (item.id === 'river') return { length: '长度', width: '河宽', height: '水深' }
  if (item.group === 'terrain') return { length: '', width: '笔刷半径', height: '' }
  if (item.group === 'zone') return { length: '长度', width: '宽度', height: '' }
  if (item.group === 'park') return { length: '长度', width: '宽度', height: '乔木高度' }
  return { length: '长度', width: '进深', height: item.floorHeight > 0 ? '建筑高度' : '檐高' }
}

function paintInspector(): void {
  const found = selected ? locate(selected) : null
  const stamp = selected ?? ''
  if (stamp !== inspectorFor) {
    inspectorFor = stamp
    inspectorEl.className = 'panel'
    if (!found) {
      inspectorEl.innerHTML = `<h2>片区</h2><div class="empty" id="stats"></div>`
    } else {
      const item = getItem(found.catalogId)
      inspectorEl.innerHTML = `<h2>${GROUP_LABEL[item.group]}</h2>
        <label class="field"><span>名称</span><input id="rename" value="${escapeHtml(found.name)}" /></label>
        <div class="seg">${item.suggestions.map((s) => `<button class="chip" data-apply="${s.id}">${s.name}</button>`).join('')}</div>
        <div id="size-box">${sizeFields(found.catalogId, found.size)}</div>
        <p class="note">${item.limitNote}</p>
        <div id="stats"></div>
        <div class="row"><button id="rotate">旋转</button><button id="remove">删除</button></div>`
      inspectorEl.querySelector('#rename')?.addEventListener('change', (ev) => {
        const value = (ev.target as HTMLInputElement).value.trim()
        if (!value || !selected) return
        pushUndo()
        const entity = locate(selected)
        if (!entity) return
        if (entity.kind === 'object' || entity.kind === 'zone') entity.place.name = value
        else entity.poly.name = value
        dirty = true
        refresh()
      })
      inspectorEl.querySelector('#rotate')?.addEventListener('click', () => rotateSelected())
      inspectorEl.querySelector('#remove')?.addEventListener('click', () => deleteSelected())
      inspectorEl.querySelectorAll<HTMLButtonElement>('[data-apply]').forEach((btn) => {
        btn.addEventListener('click', () => applySuggestion(btn.dataset.apply!))
      })
    }
  }
  const stats = inspectorEl.querySelector<HTMLElement>('#stats')
  if (!stats) return
  if (!found) {
    stats.innerHTML = `<p>${city.name === '星湾社区' ? '星湾社区约一万五千人。点一栋楼，右侧按层列出标高和用途，再点层号剖切。' : '未名滨海是更大的港区。道路、河宽、建筑长宽高都先给建议值，可以改到现实上限。'}</p>
      <p class="ok">人口 ${formatNum(sim.kpis.population)} · 海运 ${formatNum(sim.kpis.sea)} 吨/日</p>
      <p>岗位 ${pct(sim.kpis.jobFill)} · 购物 ${pct(sim.kpis.shopFill)} · 学位 ${pct(sim.kpis.schoolFill)} · 游憩 ${pct(sim.kpis.leisureFill)}</p>`
    return
  }
  const report = sim.buildings[found.id]
  const zone = sim.zones[found.id]
  const built = measure(found.catalogId, found.size)
  const alerts = report?.alerts ?? []
  stats.innerHTML = `${report ? metricLines(found.catalogId, built, report.zoneName) : zone ? zoneLines(zone) : `<p class="muted">长度 ${formatNum(found.size.length)}</p>`}
    ${found.kind === 'object' ? floorLines(found.place) : ''}
    ${alerts.map((a) => `<p class="alert">${a}</p>`).join('')}
    ${report ? linkLines('下游', report.outbound) + linkLines('上游', report.inbound) : ''}`
}

function floorLines(place: Place): string {
  const item = getItem(place.catalogId)
  if (item.group === 'park' || item.group === 'zone' || item.group === 'road') return ''
  const slices = buildingFloors(place.catalogId, place.length, place.width, place.height, Math.round(place.length + place.height))
  if (slices.length <= 1 && item.floorHeight <= 0) return ''
  const buttons = slices
    .map((s) => `<button type="button" data-floor="${s.index}" class="${floorFocus === s.index ? 'on' : ''}">${s.index}</button>`)
    .join('')
  const current = slices.find((s) => s.index === floorFocus) ?? null
  const detail = current
    ? `<p class="floor-now">第 ${current.index} 层 · 标高 ${formatNum(current.y0)}–${formatNum(current.y0 + current.height)} m · ${current.use} · 约 ${formatNum(current.area)} ㎡${current.residents > 0.5 ? ` · ${formatNum(current.residents)} 人` : ''}${current.jobs > 0.5 ? ` · ${formatNum(current.jobs)} 岗位` : ''}${current.seats > 0.5 ? ` · ${formatNum(current.seats)} 学位` : ''}</p><button id="frame-floor" type="button">看本层</button>`
    : `<p class="muted">点层号剖到这一层，上面的楼板会拿掉。</p>`
  return `<h2>楼层</h2><div class="floors">${buttons}</div>${detail}`
}

function metricLines(id: string, built: ReturnType<typeof measure>, zoneName: string): string {
  const item = getItem(id)
  const bits = [`<p class="muted">${zoneName}</p>`]
  if (built.floors > 1 || item.floorHeight > 0) bits.push(`<p>${built.floors} 层</p>`)
  if (built.residents) bits.push(`<p>常住 ${formatNum(built.residents)} 人</p>`)
  if (built.jobs) bits.push(`<p>岗位 ${formatNum(built.jobs)}</p>`)
  if (built.retail) bits.push(`<p>日接待 ${formatNum(built.retail)}</p>`)
  if (built.seats) bits.push(`<p>学位 ${formatNum(built.seats)}</p>`)
  if (built.clinic) bits.push(`<p>日门诊 ${formatNum(built.clinic)}</p>`)
  if (built.leisure) bits.push(`<p>日游憩 ${formatNum(built.leisure)}</p>`)
  if (built.output) bits.push(`<p>日产能 ${formatNum(built.output)} 吨</p>`)
  if (built.throughput) bits.push(`<p>日吞吐 ${formatNum(built.throughput)} 吨</p>`)
  if (built.sea) bits.push(`<p>日海运 ${formatNum(built.sea)} 吨</p>`)
  if (built.freight) bits.push(`<p>日货运需求 ${formatNum(built.freight)} 吨</p>`)
  if (built.pcu) bits.push(`<p>通行能力 ${formatNum(built.pcu)} pcu/时</p>`)
  return bits.join('')
}

function zoneLines(zone: SimResult['zones'][string]): string {
  return `<p>用地 ${formatNum(zone.area)} ㎡</p>
    <p>人口 ${formatNum(zone.residents)} · 岗位 ${formatNum(zone.jobs)}</p>
    <p>产能 ${formatNum(zone.output)} 吨 · 吞吐 ${formatNum(zone.throughput)} 吨</p>
    <p>${zone.expressMin == null ? '15 分钟到不了快速路或高架' : `${zone.expressMin.toFixed(1)} 分钟到快速路或高架`}</p>`
}

function linkLines(title: string, links: SimResult['links']): string {
  if (links.length === 0) return ''
  return `<h2>${title}</h2>${links
    .map((link) => {
      const otherId = title === '下游' ? link.to : link.from
      const other = locate(otherId)
      return `<p class="link">${LINK_LABEL[link.kind] ?? link.kind} · ${other?.name ?? '设施'} · ${formatNum(link.amount)}</p>`
    })
    .join('')}`
}

inspectorEl.addEventListener('click', (ev) => {
  const floorBtn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-floor]')
  if (floorBtn?.dataset.floor) {
    floorFocus = Number(floorBtn.dataset.floor)
    if (!view.updateSelection(city, selected, floorFocus)) syncView()
    paintInspector()
    return
  }
  if ((ev.target as HTMLElement).closest('#frame-floor')) frameFloor()
})

dockEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-act]')
  if (!btn) return
  const act = btn.dataset.act
  if (act === 'pause') speed = speed === 0 ? 1 : 0
  if (act === 's1') speed = 1
  if (act === 's8') speed = 8
  if (act === 's32') speed = 32
  if (act === 'frame') {
    pose = poseFor(city)
    applyPose()
  }
  if (act === 'help') {
    helpOn = !helpOn
    if (helpOn) libraryOn = false
  }
  if (act === 'proj') {
    projection = projection === 'persp' ? 'ortho' : 'persp'
    view.setProjection(projection)
  }
  if (act === 'grid') showGrid = !showGrid
  if (act === 'links') showLinks = !showLinks
  if (act === 'build') {
    libraryOn = !libraryOn
    if (libraryOn) {
      helpOn = false
      if (mode === 'select') choose(catalogId)
    }
  }
  if (act === 'shot') download(view.shot(), `${city.name}.png`)
  if (act === 'export') download(`data:application/json,${encodeURIComponent(JSON.stringify(city, null, 2))}`, `${city.name}.json`)
  if (act === 'import') pickJson()
  if (act === 'seed') loadScene(createSeed(), '用未名滨海港区覆盖当前地图？')
  if (act === 'cbd') loadScene(createCbd(), '用星湾社区街区覆盖当前地图？')
  paintChrome()
  // Only scene overlays need a rebuild; loading a scene already calls refresh.
  if (act === 'grid' || act === 'links' || act === 'build') syncView()
})

envEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-wx]')
  if (!btn?.dataset.wx) return
  weather = btn.dataset.wx as WeatherId
  view.setWeather(weather)
  paintChrome()
})

orbitEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-orbit]')
  const act = btn?.dataset.orbit
  if (act === 'left') view.orbit(0.18, 0)
  if (act === 'right') view.orbit(-0.18, 0)
  if (act === 'up') view.orbit(0, -0.08)
  if (act === 'down') view.orbit(0, 0.08)
})

focalEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-mm]')
  if (!btn?.dataset.mm) return
  focal = Number(btn.dataset.mm)
  pose = { ...pose, focal }
  view.setFocal(focal)
  projection = 'persp'
  paintChrome()
})

function loadScene(next: City, ask: string): void {
  if (dirty && !window.confirm(ask)) return
  pushUndo()
  pose = poseFor(next)
  restore(next)
  applyPose()
  dirty = false
}

function applyPose(): void {
  focal = pose.focal
  view.setFog(pose.fog[0], pose.fog[1])
  view.look(pose.eye, pose.at)
  view.setFocal(pose.focal)
  projection = 'persp'
}

libEl.addEventListener('click', (ev) => {
  const cat = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]')
  const sug = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-sug]')
  if (cat?.dataset.cat) choose(cat.dataset.cat)
  if (sug?.dataset.sug) {
    const item = getItem(catalogId)
    const found = item.suggestions.find((s) => s.id === sug.dataset.sug)
    if (found) drafts.set(catalogId, { length: found.length || item.anchor.length, width: found.width, height: found.height })
    paintLibrary()
  }
})

libEl.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement
  if (!input.dataset.size) return
  const size = drafts.get(catalogId) ?? { ...getItem(catalogId).anchor }
  const next = { ...size, [input.dataset.size]: Number(input.value) }
  drafts.set(catalogId, clampSize(catalogId, next))
  paintLibrary()
})

function choose(id: string): void {
  catalogId = id
  const item = getItem(id)
  if (item.group === 'road' || item.id === 'river') mode = 'poly'
  else if (item.group === 'zone') mode = 'rect'
  else if (item.id === 'land' || item.id === 'ocean' || item.id === 'shore') mode = 'paint'
  else mode = 'place'
  poly = []
  rect = null
  view.setOrbitDrag(false)
  paintLibrary()
}

canvas.addEventListener('contextmenu', (ev) => ev.preventDefault())
canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return
  pressX = ev.clientX
  pressY = ev.clientY
  pressMoved = false
  if (mode === 'select') return
  const point = view.ground(ev.clientX, ev.clientY)
  if (!point) return
  const at = snapPoint(point)
  if (mode === 'paint') {
    painting = true
    pushUndo()
    paintAt(at)
    return
  }
  if (mode === 'rect') rect = at
})
canvas.addEventListener('pointermove', (ev) => {
  if ((ev.buttons & 1) && Math.hypot(ev.clientX - pressX, ev.clientY - pressY) > 6) pressMoved = true
  const point = view.ground(ev.clientX, ev.clientY)
  if (!point) return
  if (painting && mode === 'paint') paintAt(snapPoint(point))
})
window.addEventListener('pointerup', (ev) => {
  if (mode === 'select' && ev.button === 0 && ev.target === canvas) {
    if (!pressMoved) {
      const hit = view.pick(ev.clientX, ev.clientY)
      selected = hit?.id ?? null
      floorFocus = hit?.floor ?? null
      inspectorFor = null
      paintInspector()
      if (!view.updateSelection(city, selected, floorFocus)) syncView()
    }
    return
  }
  if (painting) {
    painting = false
    dirty = true
    refresh()
    return
  }
  if (mode !== 'rect' || !rect || ev.button !== 0) return
  const point = view.ground(ev.clientX, ev.clientY)
  if (!point) return
  const end = snapPoint(point)
  const length = Math.max(getItem(catalogId).min.length, Math.abs(end.x - rect.x))
  const width = Math.max(getItem(catalogId).min.width, Math.abs(end.z - rect.z))
  if (length < 8 && width < 8) {
    rect = null
    return
  }
  pushUndo()
  const size = clampSize(catalogId, { length, width, height: 1 })
  city.zones.push({
    id: uid(catalogId),
    catalogId,
    name: getItem(catalogId).name,
    x: (rect.x + end.x) / 2,
    z: (rect.z + end.z) / 2,
    ...size,
    rot: 0,
  })
  rect = null
  dirty = true
  refresh()
})
canvas.addEventListener('click', (ev) => {
  const point = view.ground(ev.clientX, ev.clientY)
  if (!point || ev.detail > 1) return
  const at = snapPoint(point)
  if (mode === 'place') {
    pushUndo()
    const size = clampSize(catalogId, drafts.get(catalogId) ?? getItem(catalogId).anchor)
    const place: Place = {
      id: uid(catalogId),
      catalogId,
      name: getItem(catalogId).name,
      x: snap(at.x),
      z: snap(at.z),
      length: size.length,
      width: size.width,
      height: size.height,
      rot: 0,
    }
    city.objects.push(place)
    selected = place.id
    inspectorFor = null
    dirty = true
    refresh()
  } else if (mode === 'poly') {
    poly.push(at)
    syncView()
  }
})
canvas.addEventListener('dblclick', () => finishPoly())
window.addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement) return
  if (ev.key === 'Enter') finishPoly()
  if (ev.key === 'Escape') {
    mode = 'select'
    poly = []
    rect = null
    view.setOrbitDrag(true)
    syncView()
  }
  if (ev.key === 'ArrowLeft') {
    ev.preventDefault()
    view.orbit(0.12, 0)
  }
  if (ev.key === 'ArrowRight') {
    ev.preventDefault()
    view.orbit(-0.12, 0)
  }
  if (ev.key === 'ArrowUp') {
    ev.preventDefault()
    view.orbit(0, -0.06)
  }
  if (ev.key === 'ArrowDown') {
    ev.preventDefault()
    view.orbit(0, 0.06)
  }
  if (ev.key === 'Delete' || ev.key === 'Backspace') deleteSelected()
  if (ev.key === 'r' || ev.key === 'R') rotateSelected()
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    const prev = undo.pop()
    if (!prev) return
    redo.push(cloneCity(city))
    restore(prev)
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
    const next = redo.pop()
    if (!next) return
    undo.push(cloneCity(city))
    restore(next)
  }
})

inspectorEl.addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement
  if (!input.dataset.size || !selected) return
  const found = locate(selected)
  if (!found) return
  pushUndo()
  const next = clampSize(found.catalogId, { ...found.size, [input.dataset.size]: Number(input.value) })
  if (found.kind === 'object' || found.kind === 'zone') {
    found.place.length = next.length
    found.place.width = next.width
    found.place.height = next.height
  } else if (input.dataset.size === 'length') {
    scalePolyline(found.poly, next.length)
  } else if (input.dataset.size === 'width') found.poly.width = next.width
  else found.poly.height = next.height
  dirty = true
  inspectorFor = null
  refresh()
})

function finishPoly(): void {
  if (mode !== 'poly' || poly.length < 2) return
  pushUndo()
  const item = getItem(catalogId)
  const size = clampSize(catalogId, drafts.get(catalogId) ?? item.anchor)
  const line: Poly = {
    id: uid(catalogId),
    catalogId,
    name: item.name,
    width: size.width,
    height: size.height,
    points: poly.map((p) => ({ x: snap(p.x), z: snap(p.z) })),
  }
  if (catalogId === 'river') city.rivers.push(line)
  else city.roads.push(line)
  poly = []
  selected = line.id
  inspectorFor = null
  dirty = true
  refresh()
}

function paintAt(point: Pt): void {
  const radius = drafts.get(catalogId)?.width ?? 32
  const value = catalogId === 'ocean' ? OCEAN : catalogId === 'shore' ? SHORE : 0
  paintTerrain(city, point.x, point.z, radius, value)
  syncView()
}

function rotateSelected(): void {
  if (!selected) return
  const found = locate(selected)
  if (!found || (found.kind !== 'object' && found.kind !== 'zone')) return
  pushUndo()
  found.place.rot = (found.place.rot + 90) % 360
  dirty = true
  refresh()
}

function deleteSelected(): void {
  if (!selected) return
  pushUndo()
  city.objects = city.objects.filter((o) => o.id !== selected)
  city.roads = city.roads.filter((o) => o.id !== selected)
  city.rivers = city.rivers.filter((o) => o.id !== selected)
  city.zones = city.zones.filter((o) => o.id !== selected)
  selected = null
  floorFocus = null
  inspectorFor = null
  dirty = true
  refresh()
}

function frameFloor(): void {
  if (!selected || floorFocus == null) return
  const found = locate(selected)
  if (!found || found.kind !== 'object') return
  const item = getItem(found.catalogId)
  const fh = item.floorHeight > 0 ? item.floorHeight : Math.max(found.place.height, 3)
  const y = (floorFocus - 0.5) * fh
  const place = found.place
  focal = 35
  const eye: [number, number, number] = [place.x - place.length * 0.18, Math.max(1.6, y), place.z + place.width / 2 + 36]
  const at: [number, number, number] = [place.x, Math.max(1.4, y), place.z]
  pose = { ...pose, eye, at, focal }
  view.look(eye, at)
  view.setFocal(35)
  projection = 'persp'
  paintChrome()
}

function applySuggestion(id: string): void {
  if (!selected) return
  const found = locate(selected)
  if (!found) return
  const suggestion = getItem(found.catalogId).suggestions.find((s) => s.id === id)
  if (!suggestion) return
  pushUndo()
  const size = clampSize(found.catalogId, {
    length: suggestion.length || found.size.length,
    width: suggestion.width,
    height: suggestion.height,
  })
  if (found.kind === 'object' || found.kind === 'zone') Object.assign(found.place, size)
  else {
    found.poly.width = size.width
    found.poly.height = size.height
  }
  inspectorFor = null
  dirty = true
  refresh()
}

type Located =
  | { kind: 'object'; id: string; catalogId: string; name: string; size: Size; place: Place }
  | { kind: 'zone'; id: string; catalogId: string; name: string; size: Size; place: Place }
  | { kind: 'road'; id: string; catalogId: string; name: string; size: Size; poly: Poly }
  | { kind: 'river'; id: string; catalogId: string; name: string; size: Size; poly: Poly }

function locate(id: string): Located | null {
  const object = city.objects.find((o) => o.id === id)
  if (object) return { kind: 'object', id, catalogId: object.catalogId, name: object.name, size: object, place: object }
  const zone = city.zones.find((o) => o.id === id)
  if (zone) return { kind: 'zone', id, catalogId: zone.catalogId, name: zone.name, size: zone, place: zone }
  const road = city.roads.find((o) => o.id === id)
  if (road) return { kind: 'road', id, catalogId: road.catalogId, name: road.name, size: { length: polyLength(road), width: road.width, height: road.height }, poly: road }
  const river = city.rivers.find((o) => o.id === id)
  if (river) return { kind: 'river', id, catalogId: river.catalogId, name: river.name, size: { length: polyLength(river), width: river.width, height: river.height }, poly: river }
  return null
}

function polyLength(poly: Poly): number {
  let n = 0
  for (let i = 1; i < poly.points.length; i++) {
    n += Math.hypot(poly.points[i].x - poly.points[i - 1].x, poly.points[i].z - poly.points[i - 1].z)
  }
  return n
}

function snapPoint(p: Pt): Pt {
  return { x: snap(p.x), z: snap(p.z) }
}
function snap(n: number): number {
  return Math.round(n / 4) * 4
}
function round(n: number): number {
  return Math.round(n * 10) / 10
}
function formatNum(n: number): string {
  return Math.round(n).toLocaleString('zh-CN')
}
function pct(n: number): string {
  return `${Math.round(n * 100)}%`
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
}
function download(href: string, filename: string): void {
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  a.click()
}
function pickJson(): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'application/json'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    const parsed = JSON.parse(await file.text()) as City
    if (parsed.schema !== 1) return
    pushUndo()
    restore(parsed)
    dirty = true
  }
  input.click()
}

window.addEventListener('resize', () => view.resize())
const qa = QA_MODE ? document.createElement('output') : null
const bootOutput=QA_MODE ? document.createElement('output') : null
let qaFrames:number[]=[]
let qaStart=performance.now()
let firstDraw=true
let probe: {start:number; last:number; intervals:number[]; costs:number[]; empty:boolean; moving:boolean} | null=null
let probeResult:HTMLOutputElement | null=null
if(qa && bootOutput) {
  qa.style.cssText='position:fixed;right:18px;top:125px;z-index:100;background:#101922;color:white;padding:8px;font:11px monospace;pointer-events:none'
  bootOutput.style.cssText='position:fixed;left:18px;top:115px;z-index:100;background:#101922;color:white;padding:8px;max-width:600px;font:11px monospace;pointer-events:none'
  qa.textContent='QA warming up'
  const panel=document.createElement('div')
  panel.style.cssText='position:fixed;right:18px;top:160px;z-index:101;background:#101922;color:white;padding:8px;font:12px monospace'
  probeResult=document.createElement('output')
  probeResult.style.display='block'
  for(const [label,empty,moving] of [['测量真实帧率',false,false],['测量空载调度',true,false],['测量交互帧率',false,true]] as const) {
    const button=document.createElement('button');button.textContent=label
    button.onclick=()=>{probe={start:performance.now(),last:0,intervals:[],costs:[],empty,moving};view.controls.autoRotate=moving;probeResult!.textContent='采样5秒…';qaFrames=[];qaStart=performance.now()}
    panel.append(button)
  }
  panel.append(probeResult)
  document.body.append(qa,bootOutput,panel)
}
document.addEventListener('visibilitychange',()=>{qaFrames=[];qaStart=performance.now();last=performance.now();frames.stop();frames.start()})
let last = performance.now()
function loop(now: number): void {
  const elapsed = now - last
  if (qa && !document.hidden && !firstDraw && !probe) {
    qaFrames.push(elapsed)
    if (now - qaStart >= 5000) {
      const sorted = qaFrames.slice().sort((a, b) => a - b)
      const mean = qaFrames.reduce((a, b) => a + b, 0) / qaFrames.length
      qa.textContent = `QA ${innerWidth}×${innerHeight} | FPS ${(1000 / mean).toFixed(1)} | p95 ${sorted[Math.floor(sorted.length * .95)].toFixed(1)}ms | calls ${view.renderer.info.render.calls} | triangles ${view.renderer.info.render.triangles} | selection ${view.lastSelectionMs.toFixed(1)}ms`
      qaFrames = []
      qaStart = now
    }
  }
  const dt = Math.min(0.1, elapsed / 1000)
  last = now
  if (speed > 0) {
    city.clockMin += dt * speed
    const clock = envEl.querySelector('strong')
    const stamp = `${String(Math.floor(city.clockMin / 60) % 24).padStart(2, '0')}:${String(Math.floor(city.clockMin % 60)).padStart(2, '0')}`
    if (clock && clock.textContent !== stamp) clock.textContent = stamp
  }
  const frameStart=performance.now()
  if(!probe?.empty) view.tick(city)
  if(firstDraw) {
    if(bootOutput) {
      view.renderer.getContext().finish()
      const cost=performance.now()-frameStart
      bootOutput.textContent=`BOOT nav→module ${bootStarted.toFixed(0)}ms | city ${(cityReady-bootStarted).toFixed(0)}ms | sim ${(simReady-cityReady).toFixed(0)}ms | renderer ${(rendererReady-simReady).toFixed(0)}ms | scene ${JSON.stringify(Object.fromEntries(Object.entries(view.syncTimings).map(([k,v])=>[k,Math.round(v)])))} | first draw ${cost.toFixed(0)}ms | nav→first draw ${performance.now().toFixed(0)}ms`
    }
    firstDraw=false;qaFrames=[];qaStart=now
  }
  if(probe) {
    if(probe.last) {probe.intervals.push(now-probe.last);probe.costs.push(performance.now()-frameStart)}
    probe.last=now
    if(performance.now()-probe.start>=5000 && probe.intervals.length>=2) {
      const mean=probe.intervals.reduce((a,b)=>a+b,0)/probe.intervals.length
      const cost=probe.costs.reduce((a,b)=>a+b,0)/probe.costs.length
      const sorted=probe.intervals.slice().sort((a,b)=>a-b)
      probeResult!.textContent=`${probe.empty?'EMPTY':probe.moving?'MOVING':'RENDER'} ${probe.intervals.length} frames | FPS ${(1000/mean).toFixed(1)} | frame p95 ${sorted[Math.floor(sorted.length*.95)].toFixed(1)}ms | CPU submit ${cost.toFixed(1)}ms | hidden ${document.hidden} | focused ${document.hasFocus()}`
      view.controls.autoRotate=false
      probe=null;qaFrames=[];qaStart=now
    }
  }
}
applyPose()
syncView()
paintChrome()
paintInspector()
persistSoon()
const frames = new FrameLoop(loop, {
  now:()=>performance.now(), request:callback=>requestAnimationFrame(callback),
  cancel:id=>cancelAnimationFrame(id), timer:(callback,delay)=>window.setTimeout(callback,delay),
  clearTimer:id=>clearTimeout(id), hidden:()=>document.hidden,
})
frames.start()
