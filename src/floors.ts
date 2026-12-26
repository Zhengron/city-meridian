import { getItem, measure } from './catalog'

export type Skin = 'glass' | 'masonry' | 'industry' | 'logistics' | 'crown'

export interface FloorSlice {
  index: number
  y0: number
  height: number
  length: number
  width: number
  skin: Skin
  use: string
  residents: number
  jobs: number
  retail: number
  seats: number
  area: number
}

/** 按层给出平面尺寸、用途和分摊人数。设备和纯大堂不摊住宅。 */
export function buildingFloors(id: string, length: number, width: number, height: number, profile = 0): FloorSlice[] {
  const item = getItem(id)
  const built = measure(id, { length, width, height })
  const fh = item.floorHeight > 0 ? item.floorHeight : Math.max(height, 3)
  const n = item.floorHeight > 0 ? Math.max(1, Math.round(height / item.floorHeight)) : 1
  const shop = id === 'retail' || id === 'mall'
  const office = item.group === 'office' && !shop
  const home = item.group === 'home'
  const pod = office && profile % 3 !== 0 ? 0 : (office && n >= 8) || (home && n >= 7) ? Math.min(office ? 3 : 2, n - 1) : 0
  const mech = office && n >= 12 ? n : 0
  const draft: FloorSlice[] = []
  for (let i = 1; i <= n; i++) {
    const y0 = (i - 1) * fh
    const y1 = Math.min(height, i * fh)
    const plate = y1 - y0
    if (plate < 0.3) continue
    let len = length
    let wid = width
    let skin: Skin = 'masonry'
    let use = '楼层'
    if (shop) {
      skin = i === 1 ? 'glass' : 'masonry'
      use = i === 1 ? '商业临街' : '商业楼层'
    } else if (office) {
      if (i === mech) {
        // Equipment remains a logical floor, enclosed by the continuous tower facade.
        len *= profile % 3 === 0 ? .84 : 1
        wid *= profile % 3 === 0 ? .84 : 1
        skin = 'glass'
        use = '设备层'
      } else if (i <= pod) {
        len *= 1
        wid *= 1
        skin = i === 1 ? 'glass' : 'masonry'
        use = i === 1 ? '大堂' : '裙房'
      } else {
        len *= profile % 3 === 0 ? .84 : 1
        wid *= profile % 3 === 0 ? .84 : 1
        skin = 'glass'
        use = '标准层'
      }
    } else if (home) {
      if (i <= pod) {
        len *= 1.04
        wid *= 1.02
        skin = 'masonry'
        use = i === 1 ? '架空与入户' : '裙房'
      } else {
        len *= 0.92
        wid *= 0.88
        skin = 'masonry'
        use = '住宅'
      }
    } else if (item.group === 'industry') {
      skin = 'industry'
      use = '生产'
    } else if (item.group === 'logistics') {
      skin = 'logistics'
      use = '仓储'
    } else {
      skin = i === 1 ? 'glass' : 'masonry'
      use = i === 1 ? '门厅' : '功能层'
    }
    draft.push({
      index: i,
      y0,
      height: plate,
      length: len,
      width: wid,
      skin,
      use,
      residents: 0,
      jobs: 0,
      retail: 0,
      seats: 0,
      area: len * wid,
    })
  }
  const live = draft.filter((s) => s.use !== '设备层' && s.use !== '大堂' && s.use !== '架空与入户')
  const shareN = Math.max(1, live.length)
  const lobbyJobs = office ? built.jobs * 0.04 : 0
  const restJobs = Math.max(0, built.jobs - lobbyJobs)
  for (const s of draft) {
    const on = s.use !== '设备层' && s.use !== '大堂' && s.use !== '架空与入户'
    if (s.use === '大堂') s.jobs = lobbyJobs
    if (!on) continue
    if (home) s.residents = built.residents / shareN
    s.jobs = restJobs / shareN
    s.retail = built.retail / shareN
    if (item.flags.school) s.seats = built.seats / shareN
  }
  return draft
}
