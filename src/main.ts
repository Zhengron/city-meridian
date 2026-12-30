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
const LINK_HEX: Record<string, string> = {
  commute: '#d6b25e',
  shop: '#d7e07a',
  school: '#8fd0c6',
  clinic: '#e07a5f',
  leisure: '#7dcea0',
  ship: '#c48b6a',
  deliver: '#e6c7a1',
  sea: '#7eb6d6',
}

const ICONS: Record<string, string> = {
  sunny: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/>',
  cloudy: '<path d="M12 2v2m-6.36 1.64l1.41 1.41M20 12h2M6 15a4 4 0 0 1 3.8-3.99A5 5 0 0 1 19 13a3 3 0 0 1 0 6H7a3 3 0 0 1-1-5.83"/>',
  overcast: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  rain: '<path d="M16 13v8m-4-6v6m-4-8v8M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"/>',
  fog: '<path d="M4 14h16M4 18h12M6 10h14M8 6h8"/>',
  night: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.2 9a2.8 2.8 0 0 1 5.4 1c0 1.9-2.6 2.3-2.6 4"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/>',
  build: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5"/><path d="m3 17.5 9 4.5 9-4.5"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3.2"/>',
  links: '<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7 16.5C11 14 13 10 17 7.5"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  proj: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/>',
  shot: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/>',
  export: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  import: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  left: '<path d="m14 17-5-5 5-5"/>',
  right: '<path d="m10 7 5 5-5 5"/>',
  up: '<path d="m7 14 5-5 5 5"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  focus: '<circle cx="12" cy="12" r="3"/><path d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/>',
}

function icon(name: string): string {
  const body = ICONS[name]
  return body
    ? `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
    : ''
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
let libraryGroup: (typeof GROUPS)[number] = getItem(catalogId).group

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
  envEl.innerHTML = `<div class="env-top"><strong>${stamp}</strong><em class="sim-badge${speed === 0 ? ' paused' : ''}"><i></i>${speed === 0 ? '已暂停' : '推演中'}</em></div><span class="env-sub">${sky.blurb}</span><div class="wx">${WEATHERS.map((item) => `<button type="button" data-wx="${item.id}" class="${item.id === weather ? 'on' : ''}">${icon(item.id)}${item.label}</button>`).join('')}</div>`
  orbitEl.className = 'panel'
  orbitEl.innerHTML = `<span>环视</span><button type="button" data-orbit="left">${icon('left')}左转</button><button type="button" data-orbit="right">右转${icon('right')}</button><button type="button" data-orbit="up">${icon('up')}抬头</button><button type="button" data-orbit="down">${icon('down')}低头</button>`
  if (brandNote) brandNote.textContent = city.name === '星湾社区' ? '万人写字楼社区' : '滨海港区'
  const k = sim.kpis
  const cells: [string, string, boolean, boolean][] = [
    ['人口', formatNum(k.population), false, true],
    ['岗位', pct(k.jobFill), k.jobFill < 0.85 && k.jobDemand > 0, false],
    ['产运', pct(k.shipFill), k.shipFill < 0.8 && k.output > 0, false],
    ['配送', pct(k.deliverFill), k.deliverFill < 0.8 && k.freightNeed > 0, false],
    ['告警', String(k.alerts), k.alerts > 0, false],
  ]
  kpiEl.innerHTML = cells
    .map(([label, value, warn, pop]) => `<div class="panel kpi${warn ? ' warn' : ''}${pop ? ' kpi-pop' : ''}"><b>${value}</b><span>${label}</span></div>`)
    .join('')
  const btn = (id: string, label: string, on: boolean, ico = '') =>
    `<button type="button" data-act="${id}" class="${on ? 'on' : ''}">${ico ? icon(ico) : ''}${label}</button>`
  dockEl.className = 'panel'
  dockEl.innerHTML = [
    `<div class="dock-group">${btn('pause', speed === 0 ? '继续' : '暂停', speed === 0, speed === 0 ? 'play' : 'pause')}<div class="dock-well">${btn('s1', '1×', speed === 1)}${btn('s8', '8×', speed === 8)}${btn('s32', '32×', speed === 32)}</div></div>`,
    `<div class="dock-group">${btn('help', '帮助', helpOn, 'help')}${btn('build', '建造', libraryOn, 'build')}${btn('frame', '街区镜头', false, 'camera')}<div class="dock-well">${btn('cbd', '街区', city.name === '星湾社区')}${btn('seed', '港区', city.name === '未名滨海')}</div></div>`,
    `<div class="dock-group">${btn('links', '业务', showLinks, 'links')}${btn('grid', '网格', showGrid, 'grid')}${btn('proj', projection === 'persp' ? '平面' : '透视', projection === 'ortho', 'proj')}${btn('shot', '截图', false, 'shot')}${btn('export', '导出', false, 'export')}${btn('import', '导入', false, 'import')}</div>`,
  ].join('')
  focalEl.className = 'panel'
  focalEl.innerHTML = `<span>定焦</span>${FOCALS.map(
    (mm) => `<button type="button" data-mm="${mm}" class="${focal === mm && projection === 'persp' ? 'on' : ''}">${mm}</button>`,
  ).join('')}<em>mm</em>`
  statusEl.textContent = toolStatus()
  statusEl.className = libraryOn && mode !== 'select' ? 'active-mode' : ''
  helpEl.hidden = !helpOn
  libEl.hidden = !libraryOn
  if (helpOn) paintHelp()
  if (libraryOn) paintLibrary()
}

function itemDimBadge(item: ReturnType<typeof getItem>): string {
  if (item.group === 'terrain') return `R${item.anchor.width}m`
  if (item.group === 'road' || item.id === 'river') return `宽 ${item.anchor.width}m`
  if (item.group === 'zone') return `${item.anchor.length}×${item.anchor.width}m`
  return `${item.anchor.length}×${item.anchor.width}×${item.anchor.height}m`
}

function paintLibrary(): void {
  const current = getItem(catalogId)
  const size = drafts.get(catalogId) ?? current.anchor
  const tabs = GROUPS.map(
    (group) =>
      `<button type="button" class="cat-tab${group === libraryGroup ? ' on' : ''}" data-lib-group="${group}">${GROUP_LABEL[group]}</button>`,
  ).join('')
  const cards = CATALOG.filter((item) => item.group === libraryGroup)
    .map(
      (item) =>
        `<button type="button" class="card${item.id === catalogId ? ' on' : ''}" data-cat="${item.id}"><div class="card-head"><b>${item.name}</b><span class="card-dim">${itemDimBadge(item)}</span></div><small>${item.summary}</small></button>`,
    )
    .join('')
  const chips = current.suggestions
    .map((s) => {
      const match =
        Math.abs(size.width - s.width) < 0.5 &&
        Math.abs(size.height - s.height) < 0.5 &&
        (!s.length || Math.abs(size.length - s.length) < 0.5)
      return `<button type="button" class="chip${match ? ' on' : ''}" data-sug="${s.id}">${s.name}</button>`
    })
    .join('')
  libEl.className = 'panel'
  libEl.innerHTML = `<header class="drawer-head"><div class="drawer-title"><h2>建造元件库</h2><span class="badge-tag">${GROUP_LABEL[current.group]}</span></div><button type="button" class="icon-close" data-lib-close>收起</button></header>
    <div class="blueprint-box">
      <div class="blueprint-top"><b>${current.name}</b><span>当前配置</span></div>
      ${chips ? `<div class="seg">${chips}</div>` : ''}
      ${sizeFields(current.id, size)}
      <p class="blueprint-hint">${placeHint(current)}</p>
      <p class="note">${current.limitNote}</p>
    </div>
    <div class="cat-tabs">${tabs}</div>
    <div class="catalog-grid">${cards}</div>`
}

function placeHint(item: ReturnType<typeof getItem>): string {
  if (item.group === 'road' || item.id === 'river') return '在地面逐点单击，双击或按 Enter 结束这条线。'
  if (item.group === 'zone') return '在地面按下，拖到对角后松开。'
  if (item.id === 'land' || item.id === 'ocean' || item.id === 'shore') return '按住左键在地面涂抹。'
  return '在地面单击一次落位；建筑距支路/干道/滨海路/桥梁边缘不超过 8 米即可开口。'
}

function paintHelp(): void {
  helpEl.className = 'panel'
  helpEl.innerHTML = `<header class="drawer-head"><div class="drawer-title"><h2>操作指南</h2><span class="badge-tag">城脉</span></div><button id="help-close" type="button">收起</button></header>
    <p class="lede">默认载入「星湾社区」：约 1.5 万人的立体写字楼社区。塔楼、住区、商场、小学、医院、消防、冷链和中央公园均已配齐，可直接环视或按层剖切。</p>
    <h2>浏览与镜头</h2>
    <ol class="steps">
      <li>预览时按住左键或右键拖动环视，中键平移，滚轮推进机位；方向键或顶栏「环视」也可微调视角。</li>
      <li>顶栏定焦提供 16 / 24 / 35 / 50 / 85 / 135 mm 六档焦段，单击即可切换。</li>
      <li>「街区镜头」一键回到星湾大道标准视角；「平面」切换正交俯视，再点任意焦段回到透视。</li>
      <li>右上角实时切换晴、多云、阴、雨、雾、夜六种大气与光照环境。</li>
    </ol>
    <h2>建造与剖切</h2>
    <ol class="steps">
      <li>点底栏「建造」，顶部直接调整预设规格与长宽高，下方按分类切换道路、建筑、绿地与分区。</li>
      <li>建筑单击落位；道路与河流逐点单击、双击或 Enter 完成；分区按下拖拽对角；地形按住涂抹。</li>
      <li>单击任意建筑，右侧展示核心指标与楼层矩阵；点层号即可剖去上方楼板，「聚焦本层」推进到该层高度。</li>
    </ol>
    <h2>开口规则与快捷键</h2>
    <p>住宅、写字楼和厂房需贴近支路、次干道、主干道、滨海路或桥梁（间距 ≤ 8 米）；快速路、高架与匝道不直接开口。</p>
    <p>快捷键：Esc 点选 · Delete 删除 · R 旋转 · 方向键环视 · Ctrl+Z 撤销 · Ctrl+Y 重做。</p>`
  helpEl.querySelector('#help-close')?.addEventListener('click', () => {
    helpOn = false
    paintChrome()
  })
}

function toolStatus(): string {
  if (!libraryOn) return '预览模式 · 左键拖动环视，滚轮推进，点击楼宇按层剖切，点「建造」添加设施'
  const item = getItem(catalogId)
  if (mode === 'poly') return `正在绘制「${item.name}」· 沿地面逐点单击，双击或按 Enter 结束，Esc 取消`
  if (mode === 'rect') return `正在划定「${item.name}」· 按下拖到对角松开完成，Esc 取消`
  if (mode === 'paint') return `正在涂抹「${item.name}」· 按住左键在地面涂抹，Esc 结束`
  if (mode === 'place') return `正在放置「${item.name}」· 在地面单击一次落位，Esc 回到点选`
  return `已选「${item.name}」· ${placeHint(item)}`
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
  return `<label class="field"><span>${label} (m)</span><input data-size="${key}" type="number" step="1" value="${round(value)}" /></label>`
}

function labelsFor(id: string): { length: string; width: string; height: string } {
  const item = getItem(id)
  if (item.group === 'road') return { length: '中心线长', width: '路幅宽', height: item.max.height > 0 ? '桥面高' : '' }
  if (item.id === 'river') return { length: '长度', width: '河宽', height: '水深' }
  if (item.group === 'terrain') return { length: '', width: '笔刷半径', height: '' }
  if (item.group === 'zone') return { length: '长度', width: '宽度', height: '' }
  if (item.group === 'park') return { length: '长度', width: '宽度', height: '乔木高' }
  return { length: '面宽', width: '进深', height: item.floorHeight > 0 ? '总高' : '檐高' }
}

function meterBar(label: string, ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio))
  const low = clamped < 0.8
  return `<div class="meter-item"><div class="meter-top"><span>${label}</span><b>${pct(ratio)}</b></div><div class="meter-bar${low ? ' low' : ''}"><i style="width:${Math.round(clamped * 100)}%"></i></div></div>`
}

function clearSelection(): void {
  selected = null
  floorFocus = null
  inspectorFor = null
  paintInspector()
  if (!view.updateSelection(city, null, null)) syncView()
}

function paintInspector(): void {
  const found = selected ? locate(selected) : null
  const stamp = selected ? `${selected}:${found?.name ?? ''}` : ''
  if (stamp !== inspectorFor) {
    inspectorFor = stamp
    inspectorEl.className = 'panel'
    if (!found) {
      inspectorEl.innerHTML = `<header class="drawer-head"><div class="drawer-title"><h2>片区总览</h2><span class="badge-tag">${city.name === '星湾社区' ? 'CBD 街区' : '滨海港区'}</span></div></header><div class="empty" id="stats"></div>`
    } else {
      const item = getItem(found.catalogId)
      inspectorEl.innerHTML = `<header class="drawer-head"><div class="drawer-title"><h2>${escapeHtml(found.name)}</h2><span class="badge-tag">${GROUP_LABEL[item.group]}</span></div><button type="button" class="icon-close" id="inspector-close">取消选中</button></header>
        <label class="field"><span>设施名称</span><input id="rename" value="${escapeHtml(found.name)}" /></label>
        ${item.suggestions.length ? `<div class="seg">${item.suggestions.map((s) => `<button type="button" class="chip" data-apply="${s.id}">${s.name}</button>`).join('')}</div>` : ''}
        <div id="size-box">${sizeFields(found.catalogId, found.size)}</div>
        <p class="note">${item.limitNote}</p>
        <div id="stats"></div>
        <div class="row inspector-actions"><button type="button" id="rotate">${icon('rotate')}旋转 90°</button><button type="button" id="remove">${icon('trash')}删除</button></div>`
      inspectorEl.querySelector('#inspector-close')?.addEventListener('click', () => clearSelection())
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
    stats.innerHTML = `<p class="empty-lead">${city.name === '星湾社区' ? '点击任意楼宇可查看分层标高与业态，再点层号即可实时剖切楼板。' : '未名滨海包含河口桥梁、港区泊位与产运网络，点击设施可调整尺寸至现实上限。'}</p>
      <div class="district-summary">
        <div class="stat-tile"><span>常住人口</span><b>${formatNum(sim.kpis.population)} 人</b></div>
        <div class="stat-tile"><span>海运吞吐</span><b>${formatNum(sim.kpis.sea)} 吨/日</b></div>
      </div>
      <div class="meter-list">
        ${meterBar('岗位匹配', sim.kpis.jobFill)}
        ${meterBar('商业购物', sim.kpis.shopFill)}
        ${meterBar('教育学位', sim.kpis.schoolFill)}
        ${meterBar('绿地游憩', sim.kpis.leisureFill)}
      </div>`
    return
  }
  const report = sim.buildings[found.id]
  const zone = sim.zones[found.id]
  const built = measure(found.catalogId, found.size)
  const alerts = report?.alerts ?? []
  stats.innerHTML = `${report ? metricLines(found.catalogId, built, report.zoneName) : zone ? zoneLines(zone) : `<div class="spec-grid"><div class="stat-tile wide"><span>路线长度</span><b>${formatNum(found.size.length)} m</b></div></div>`}
    ${found.kind === 'object' ? floorLines(found.place) : ''}
    ${alerts.map((a) => `<p class="alert">${a}</p>`).join('')}
    ${report ? linkLines('下游流向', report.outbound) + linkLines('上游来源', report.inbound) : ''}`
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
    ? `<div class="floor-card">
        <div class="floor-card-head"><b>第 ${current.index} 层 · ${current.use}</b><span class="badge-tag">${formatNum(current.y0)}–${formatNum(current.y0 + current.height)} m</span></div>
        <p class="floor-now">建筑面积约 ${formatNum(current.area)} ㎡${current.residents > 0.5 ? ` · 常住 ${formatNum(current.residents)} 人` : ''}${current.jobs > 0.5 ? ` · ${formatNum(current.jobs)} 岗位` : ''}${current.seats > 0.5 ? ` · ${formatNum(current.seats)} 学位` : ''}</p>
        <div class="floor-actions"><button id="frame-floor" type="button">${icon('focus')}聚焦本层</button><button class="floor-reset" data-floor-reset type="button">恢复整栋</button></div>
      </div>`
    : `<p class="note">点击上方层号可剖去更高楼板，观察单层空间。</p>`
  return `<h2>楼层剖切 (${slices.length}F)</h2><div class="floors">${buttons}</div>${detail}`
}

function metricLines(id: string, built: ReturnType<typeof measure>, zoneName: string): string {
  const item = getItem(id)
  const tiles: [string, string, boolean?][] = [['所属分区', zoneName, !built.floors && item.floorHeight <= 0]]
  if (built.floors > 1 || item.floorHeight > 0) tiles.push(['建筑层数', `${built.floors} 层`])
  if (built.residents) tiles.push(['常住人口', `${formatNum(built.residents)} 人`])
  if (built.jobs) tiles.push(['就业岗位', `${formatNum(built.jobs)} 个`])
  if (built.retail) tiles.push(['商业接待', `${formatNum(built.retail)} 人/日`])
  if (built.seats) tiles.push(['教育学位', `${formatNum(built.seats)} 个`])
  if (built.clinic) tiles.push(['医疗门诊', `${formatNum(built.clinic)} 人/日`])
  if (built.leisure) tiles.push(['游憩容量', `${formatNum(built.leisure)} 人/日`])
  if (built.output) tiles.push(['工业产能', `${formatNum(built.output)} 吨/日`])
  if (built.throughput) tiles.push(['仓储吞吐', `${formatNum(built.throughput)} 吨/日`])
  if (built.sea) tiles.push(['海运能力', `${formatNum(built.sea)} 吨/日`])
  if (built.freight) tiles.push(['货运需求', `${formatNum(built.freight)} 吨/日`])
  if (built.pcu) tiles.push(['通行能力', `${formatNum(built.pcu)} pcu/h`])
  return `<div class="spec-grid">${tiles
    .map(([k, v, wide]) => `<div class="stat-tile${wide ? ' wide' : ''}"><span>${k}</span><b>${v}</b></div>`)
    .join('')}</div>`
}

function zoneLines(zone: SimResult['zones'][string]): string {
  return `<div class="spec-grid">
    <div class="stat-tile"><span>用地面积</span><b>${formatNum(zone.area)} ㎡</b></div>
    <div class="stat-tile"><span>快速路可达</span><b>${zone.expressMin == null ? '> 15 min' : `${zone.expressMin.toFixed(1)} min`}</b></div>
    <div class="stat-tile"><span>片区人口</span><b>${formatNum(zone.residents)} 人</b></div>
    <div class="stat-tile"><span>片区岗位</span><b>${formatNum(zone.jobs)} 个</b></div>
    <div class="stat-tile"><span>工业产能</span><b>${formatNum(zone.output)} 吨</b></div>
    <div class="stat-tile"><span>物流吞吐</span><b>${formatNum(zone.throughput)} 吨</b></div>
  </div>`
}

function linkLines(title: string, links: SimResult['links']): string {
  if (links.length === 0) return ''
  const isOutbound = title.startsWith('下游')
  return `<h2>${title}</h2><div class="link-list">${links
    .map((link) => {
      const otherId = isOutbound ? link.to : link.from
      const other = locate(otherId)
      const color = LINK_HEX[link.kind] ?? '#e5c378'
      return `<div class="link"><div class="link-left"><i class="link-dot" style="background:${color}"></i><span class="link-kind">${LINK_LABEL[link.kind] ?? link.kind}</span><span class="link-name">${escapeHtml(other?.name ?? '设施')}</span></div><span class="link-amt">${formatNum(link.amount)}</span></div>`
    })
    .join('')}</div>`
}

inspectorEl.addEventListener('click', (ev) => {
  const floorBtn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-floor]')
  if (floorBtn?.dataset.floor) {
    const nextFloor = Number(floorBtn.dataset.floor)
    floorFocus = floorFocus === nextFloor ? null : nextFloor
    if (!view.updateSelection(city, selected, floorFocus)) syncView()
    paintInspector()
    return
  }
  if ((ev.target as HTMLElement).closest('[data-floor-reset]')) {
    floorFocus = null
    if (!view.updateSelection(city, selected, null)) syncView()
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
    } else {
      mode = 'select'
      poly = []
      rect = null
      view.setOrbitDrag(true)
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
  if ((ev.target as HTMLElement).closest('[data-lib-close]')) {
    libraryOn = false
    mode = 'select'
    poly = []
    rect = null
    view.setOrbitDrag(true)
    paintChrome()
    syncView()
    return
  }
  const tab = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-lib-group]')
  if (tab?.dataset.libGroup) {
    libraryGroup = tab.dataset.libGroup as (typeof GROUPS)[number]
    paintLibrary()
    return
  }
  const cat = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]')
  const sug = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-sug]')
  if (cat?.dataset.cat) choose(cat.dataset.cat)
  if (sug?.dataset.sug) {
    const item = getItem(catalogId)
    const found = item.suggestions.find((s) => s.id === sug.dataset.sug)
    if (found) drafts.set(catalogId, { length: found.length || item.anchor.length, width: found.width, height: found.height })
    paintLibrary()
    paintChrome()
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
  libraryGroup = item.group
  if (item.group === 'road' || item.id === 'river') mode = 'poly'
  else if (item.group === 'zone') mode = 'rect'
  else if (item.id === 'land' || item.id === 'ocean' || item.id === 'shore') mode = 'paint'
  else mode = 'place'
  poly = []
  rect = null
  view.setOrbitDrag(false)
  paintChrome()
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
    if (mode !== 'select') {
      mode = 'select'
      poly = []
      rect = null
      view.setOrbitDrag(true)
      paintChrome()
      syncView()
    } else if (selected) {
      clearSelection()
    }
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
