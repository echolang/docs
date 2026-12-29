// The people of the expedition: suit, pack, helmet, and a lamp on the shoulder. They look away from the camera.
import type { BufferGeometry, Material } from 'three'
import type { Kit, Point } from './hall'
import { dull } from './relic'

/** Answers what makes one more of them. */
export function crewOf(kit: Kit) {
  const { THREE, merge, keep } = kit
  const part = (g: BufferGeometry, x: number, y: number, z: number, turn = 0) => (g.index ? g.toNonIndexed() : g).rotateZ(turn).translate(x, y, z)

  const body = keep(merge([
    part(new THREE.CapsuleGeometry(0.12, 0.62, 4, 10), -0.14, 0.45, 0),
    part(new THREE.CapsuleGeometry(0.12, 0.62, 4, 10), 0.14, 0.45, 0),
    part(new THREE.CapsuleGeometry(0.25, 0.42, 6, 14).scale(1.08, 1, 0.78), 0, 1.14, 0),
    part(new THREE.CapsuleGeometry(0.085, 0.52, 4, 8), -0.36, 1.08, 0, -0.13),
    part(new THREE.CapsuleGeometry(0.085, 0.52, 4, 8), 0.36, 1.08, 0, 0.13),
  ]))
  const pack = keep(merge([
    part(new THREE.SphereGeometry(0.2, 18, 14), 0, 1.72, 0),
    part(new THREE.BoxGeometry(0.4, 0.52, 0.2), 0, 1.24, 0.27),
    part(new THREE.BoxGeometry(0.3, 0.12, 0.14), 0, 0.94, 0.26),
  ]))
  const bulb = keep(new THREE.SphereGeometry(0.045, 8, 6))

  return (cloth: (tint: Point) => Material = tint => dull(kit, tint), shine: Material = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.6, 3.2) }))) => {
    const lamp = new THREE.Mesh(bulb, shine)
    lamp.position.set(0.2, 1.46, 0.2)
    const cloths = [new THREE.Mesh(body, cloth([0.024, 0.037, 0.039])), new THREE.Mesh(pack, cloth([0.014, 0.02, 0.022]))]
    const g = new THREE.Group()
    g.add(...cloths, lamp)
    return { g, cloths, lamp }
  }
}
