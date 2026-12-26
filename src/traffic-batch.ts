import * as THREE from 'three'

/** Two draw calls for all moving cars; colors are per-instance. */
export class TrafficBatch {
  readonly body: THREE.InstancedMesh
  readonly cabin: THREE.InstancedMesh
  private readonly matrix = new THREE.Matrix4()
  private readonly bodyOffset = new THREE.Matrix4().makeTranslation(0,.38,0)
  private readonly cabinOffset = new THREE.Matrix4().makeTranslation(0,.86,-.2)
  constructor(count: number, bodyMaterial: THREE.Material, cabinMaterial: THREE.Material) {
    this.body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.72,.72,4.35),bodyMaterial,count)
    this.cabin = new THREE.InstancedMesh(new THREE.BoxGeometry(1.45,.52,1.9),cabinMaterial,count)
    for (const mesh of [this.body,this.cabin]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
    }
    const colors=[0x1e2430,0xf4f1ea,0xc4553a,0x8a939c]
    for(let i=0;i<count;i++) this.body.setColorAt(i,new THREE.Color(colors[i%4]))
  }
  update(poses: THREE.Object3D[]): void {
    if(poses.length!==this.body.count) throw new RangeError('Traffic pose count mismatch')
    poses.forEach((pose,i)=>{
      pose.updateMatrix()
      this.body.setMatrixAt(i,this.matrix.multiplyMatrices(pose.matrix,this.bodyOffset))
      this.cabin.setMatrixAt(i,this.matrix.multiplyMatrices(pose.matrix,this.cabinOffset))
    })
    this.body.instanceMatrix.needsUpdate=true
    this.cabin.instanceMatrix.needsUpdate=true
  }
}
