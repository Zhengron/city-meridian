import * as THREE from 'three'
import { CityView } from '../src/view.ts'
const samples:number[]=[]
let triangles=0
for(let run=0;run<5;run++) {
 const view=Object.create(CityView.prototype) as any
 view.root=new THREE.Group();view.shared=new Map()
 const material=new THREE.MeshStandardMaterial()
 const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,16000)
 const matrix=new THREE.Matrix4()
 for(let i=0;i<mesh.count;i++) mesh.setMatrixAt(i,matrix.makeTranslation(i%200,Math.floor(i/200)%40,Math.floor(i/8000)))
 view.root.add(mesh)
 const start=performance.now();view.batchStatic();const elapsed=performance.now()-start
 if(run>0) samples.push(elapsed)
 triangles=view.root.children.reduce((n:number,m:any)=>n+(m.geometry?.getAttribute('position').count??0)/3,0)
 view.clear(view.root);material.dispose()
}
samples.sort((a,b)=>a-b)
console.log(JSON.stringify({samplesMs:samples,medianMs:(samples[1]+samples[2])/2,triangles}))
