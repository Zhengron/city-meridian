import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameLoop, type FrameHost } from '../src/frame-loop.ts'

function fixture() {
  let now=0, hidden=false, id=0
  const raf=new Map<number,(now:number)=>void>()
  const timers=new Map<number,{run:()=>void;delay:number}>()
  const drawn:number[]=[]
  const host:FrameHost={now:()=>now,hidden:()=>hidden,request:cb=>{raf.set(++id,cb);return id},cancel:id=>{raf.delete(id)},timer:(run,delay)=>{timers.set(++id,{run,delay});return id},clearTimer:id=>{timers.delete(id)}}
  const loop=new FrameLoop(t=>drawn.push(t),host)
  return {loop,host,raf,timers,drawn,time:(t:number)=>{now=t},hide:(v:boolean)=>{hidden=v}}
}
test('native vsync wins; stale fallback cannot double render; stop is idempotent',()=>{
  const f=fixture();f.loop.stop();f.loop.start();f.loop.start()
  assert.equal(f.raf.size,1);assert.equal(f.timers.size,1)
  const stale=[...f.timers.values()][0].run
  f.time(16);[...f.raf.values()][0](16);stale()
  assert.deepEqual(f.drawn,[16]);assert.equal(f.raf.size,1)
  const late=[...f.raf.values()][0];f.loop.stop();late(32)
  assert.equal(f.raf.size,0);assert.equal(f.timers.size,0);assert.deepEqual(f.drawn,[16])
})
test('starved rAF recovers at 30 FPS without duplicate native callbacks',()=>{
  const f=fixture();f.loop.start()
  for(let i=1;i<=150;i++) {
    const stale=[...f.raf.values()][0]
    const timer=[...f.timers.values()][0]
    assert.ok(Math.abs(timer.delay-1000/30)<.001)
    f.time(i*1000/30);timer.run();stale(i*1000/30)
  }
  assert.equal(f.drawn.length,150);f.loop.stop()
})
test('hidden pages stop drawing and timers; visibility restart resets stale ownership',()=>{
  const f=fixture();f.loop.start();f.hide(true)
  f.time(20);[...f.raf.values()][0](20)
  assert.equal(f.timers.size,0);assert.equal(f.drawn.length,0)
  f.loop.stop();f.hide(false);f.time(1000);f.loop.start()
  f.time(1016);[...f.raf.values()][0](1016)
  assert.deepEqual(f.drawn,[1016]);f.loop.stop()
})
test('slow draw has no negative delay and stop from callback leaves no work',()=>{
  const f=fixture()
  let loop=new FrameLoop(()=>f.time(100),f.host);loop.start()
  f.time(16);[...f.raf.values()][0](16)
  assert.equal([...f.timers.values()][0].delay,0);loop.stop()
  loop=new FrameLoop(()=>loop.stop(),f.host);loop.start()
  ;[...f.raf.values()][0](120)
  assert.equal(f.timers.size,0);assert.equal(f.raf.size,0)
})
