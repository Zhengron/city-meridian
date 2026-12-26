import { parkPlants } from './planting'
type Plants = ReadonlyArray<Readonly<ReturnType<typeof parkPlants>[number]>>
/** Bounded LRU; geometry is still rebuilt, only expensive planting placement is reused. */
export class PlantCache {
  private entries=new Map<string,Plants>()
  constructor(private capacity=16) {
    if(!Number.isInteger(capacity)||capacity<1) throw new RangeError('Positive cache capacity required')
  }
  get(length:number,width:number,seed:string): Plants {
    const key=JSON.stringify([length,width,seed])
    const cached=this.entries.get(key)
    if(cached) {this.entries.delete(key);this.entries.set(key,cached);return cached}
    const plants=Object.freeze(parkPlants(length,width,seed).map(p=>Object.freeze(p)))
    if(this.entries.size>=this.capacity) this.entries.delete(this.entries.keys().next().value!)
    this.entries.set(key,plants)
    return plants
  }
}
