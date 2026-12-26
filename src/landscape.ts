import { plantRandom } from './planting'

/** World-scale grass mottling: no geometry or alpha overdraw. */
export function grassPixels(size=128): Uint8Array {
  if(!Number.isInteger(size)||size<2||size>512) throw new RangeError('Grass texture size must be 2..512')
  const random=plantRandom('meridian-meadow')
  const data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const a=x/size*Math.PI*2,b=y/size*Math.PI*2
    const patch=Math.sin(a*3+Math.cos(b*2))*Math.cos(b*3)+.35*Math.sin(a*11+b*7)
    const grain=(random()-.5)*14
    const at=(y*size+x)*4
    data[at]=65+patch*10+grain
    data[at+1]=92+patch*15+grain
    data[at+2]=42+patch*7+grain
    data[at+3]=255
  }
  return data
}
