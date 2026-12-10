import * as THREE from 'three';

// Маркеры целей: световой столб + парящий ромб. Их же показывает миникарта и стрелка-компас.
const beamGeo = new THREE.CylinderGeometry(0.55, 0.55, 1, 16, 1, true).translate(0, 0.5, 0);
const diamondGeo = new THREE.OctahedronGeometry(0.6, 0);
const ringGeo = new THREE.RingGeometry(1.1, 1.45, 32).rotateX(-Math.PI / 2);

export class Markers {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.time = 0;
  }

  /**
   * pos — THREE.Vector3 (можно менять позже) или функция, возвращающая Vector3.
   * opts.beam — показывать ли столб, opts.primary — участвует в стрелке-компасе.
   */
  add(pos, { color = '#2ee6a6', beam = true, height = 60, label = '', primary = true, visual = true } = {}) {
    const g = new THREE.Group();
    const mBeam = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const mSolid = new THREE.MeshBasicMaterial({ color });
    const mRing = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    let beamMesh = null;
    if (beam && visual) {
      beamMesh = new THREE.Mesh(beamGeo, mBeam);
      beamMesh.scale.set(1, height, 1);
      g.add(beamMesh);
    }
    const diamond = new THREE.Mesh(diamondGeo, mSolid);
    diamond.position.y = 3.6;
    const ring = new THREE.Mesh(ringGeo, mRing);
    ring.position.y = 0.32;
    if (visual) g.add(diamond, ring);
    this.scene.add(g);
    const marker = {
      group: g, diamond, ring, color, label, primary, active: true, getPos: typeof pos === 'function' ? pos : () => pos,
      remove: () => this.remove(marker),
    };
    this.list.push(marker);
    this._place(marker);
    return marker;
  }

  remove(marker) {
    const i = this.list.indexOf(marker);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(marker.group);
    marker.group.traverse((o) => { if (o.material) o.material.dispose(); });
    marker.active = false;
  }

  clear() { for (const m of [...this.list]) this.remove(m); }

  _place(m) {
    const p = m.getPos();
    if (p) m.group.position.set(p.x, p.y || 0, p.z);
  }

  update(dt) {
    this.time += dt;
    for (const m of this.list) {
      this._place(m);
      m.diamond.rotation.y += dt * 2;
      m.diamond.position.y = 3.6 + Math.sin(this.time * 3) * 0.3;
      const s = 1 + ((this.time * 0.8) % 1) * 0.8;
      m.ring.scale.set(s, 1, s);
      m.ring.material.opacity = 0.9 * (1 - ((this.time * 0.8) % 1));
    }
  }

  /** Ближайший основной маркер к точке. */
  nearestPrimary(p) {
    let best = null, bd = Infinity;
    for (const m of this.list) {
      if (!m.primary) continue;
      const q = m.getPos();
      if (!q) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = m; }
    }
    return best ? { marker: best, dist: bd, pos: best.getPos() } : null;
  }
}
