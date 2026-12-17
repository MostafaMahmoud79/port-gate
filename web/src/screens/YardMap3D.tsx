// The yard in three dimensions. Everything on screen comes from the same
// records the rest of the app reads: a ship is drawn because a vessel call
// exists at that berth, a stack is as tall as the boxes standing in that block,
// and a truck appears because a move was recorded in the last two hours.
//
// three.js is imported inside the effect, so it lands in its own chunk and the
// rest of the app never pays for it. WebGL is checked first: without it the
// caller keeps the drawn SVG map.
import { useEffect, useRef, useState } from 'react';
import type * as ThreeNS from 'three';
import type { YardMap as MapData, Lang } from '../api';

type T = (k: string, v?: Record<string, string | number>) => string;

type Props = {
  t: T;
  lang: Lang;
  data: MapData;
  onOpenContainer: (id: string) => void;
  onOpenVessel: (id: string) => void;
  onOpenBlock: (block: string) => void;
  onFps: (fps: number) => void;
};

export const webglAvailable = (): boolean => {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
};

const reduced = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const BERTH_X = [-72, 0, 72];
const BLOCK_SLOTS: Array<{ block: string; x: number; z: number }> = [
  { block: 'A', x: -58, z: 100 },
  { block: 'B', x: 58, z: 100 },
  { block: 'C', x: -58, z: 138 },
  { block: 'D', x: 58, z: 138 }
];
const LANE_Z = [52, 63, 74];
// A block is eight containers along the quay, three rows deep, four high.
const COL_X = 12.6;
const ROW_Z = 4.4;

export default function YardMap3D({ t, lang, data, onOpenContainer, onOpenVessel, onOpenBlock, onFps }: Props) {
  const host = useRef<HTMLDivElement | null>(null);
  const [live, setLive] = useState('');
  const labels = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let disposed = false;
    let frame = 0;
    let cleanup: (() => void) | null = null;

    void (async () => {
      const THREE = await import('three');
      if (disposed || !host.current) return;

      const dark = document.documentElement.dataset.theme === 'dark';
      const SKY = dark ? '#0c1620' : '#dfe8f0';
      const GROUND = dark ? '#1b2732' : '#a7b2bc';
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(SKY);
      scene.fog = new THREE.Fog(SKY, dark ? 360 : 420, dark ? 700 : 760);

      const width = host.current.clientWidth || 360;
      const height = Math.round(Math.min(460, Math.max(300, width * 1.05)));
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      host.current.appendChild(renderer.domElement);
      renderer.domElement.className = 'pg-map3d-canvas';

      const camera = new THREE.PerspectiveCamera(42, width / height, 1, 900);

      /* ---------- light: one soft sky, one low sun that throws the shadows ---------- */
      scene.add(new THREE.HemisphereLight(dark ? '#39536b' : '#cfe3f2', dark ? '#1b2732' : '#7f8b96', dark ? 0.85 : 1.15));
      const sun = new THREE.DirectionalLight(dark ? '#cfe0f0' : '#fff4dc', dark ? 1.0 : 1.5);
      sun.position.set(-120, 190, -60);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -190;
      sun.shadow.camera.right = 190;
      sun.shadow.camera.top = 190;
      sun.shadow.camera.bottom = -190;
      sun.shadow.camera.far = 520;
      sun.shadow.bias = -0.0009;
      scene.add(sun);

      /* ---------- ground: water, quay, lanes ---------- */
      const water = new THREE.Mesh(
        new THREE.PlaneGeometry(900, 320),
        new THREE.MeshStandardMaterial({ color: dark ? '#0a2b45' : '#11476c', roughness: 0.3, metalness: 0.2 })
      );
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, 0, -180);
      water.receiveShadow = true;
      scene.add(water);

      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(520, 2.2, 54),
        new THREE.MeshStandardMaterial({ color: dark ? '#26333f' : '#c9d2da', roughness: 0.95 })
      );
      apron.position.set(0, 1.1, 21);
      apron.receiveShadow = true;
      scene.add(apron);

      const yardFloor = new THREE.Mesh(
        new THREE.BoxGeometry(520, 2, 130),
        new THREE.MeshStandardMaterial({ color: dark ? '#212d38' : '#b9c3cc', roughness: 0.98 })
      );
      yardFloor.position.set(0, 1, 114);
      yardFloor.receiveShadow = true;
      scene.add(yardFloor);

      // the quay edge, so the water line reads as an edge and not a seam
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(420, 3.4, 2.4),
        new THREE.MeshStandardMaterial({ color: dark ? '#3a4a58' : '#9aa6b1', roughness: 0.9 })
      );
      edge.position.set(0, 1.7, -2);
      scene.add(edge);

      for (const z of LANE_Z) {
        const lane = new THREE.Mesh(
          new THREE.PlaneGeometry(400, 6.5),
          new THREE.MeshStandardMaterial({ color: '#aab4bd', roughness: 1 })
        );
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(0, 2.15, z);
        scene.add(lane);
      }

      /* ---------- ships: a hull, a deckhouse, and boxes on deck ---------- */
      const pickables: ThreeNS.Object3D[] = [];
      const shipMat = new THREE.MeshStandardMaterial({ color: '#2c5f86', roughness: 0.55, metalness: 0.15 });
      const deckMat = new THREE.MeshStandardMaterial({ color: '#d9e3ec', roughness: 0.7 });
      const boxMats = ['#c9a24a', '#4d7f9e', '#8fa9bd', '#b5723f'].map(
        (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
      );

      data.berths.forEach((slot, i) => {
        const x = BERTH_X[i] ?? 0;
        const group = new THREE.Group();
        group.position.set(x, 0, -17);
        group.userData = { kind: 'vessel', id: slot.vessel ? slot.vessel.id : '' };

        const hull = new THREE.Mesh(new THREE.BoxGeometry(86, 10, 18), shipMat);
        hull.position.y = 4;
        hull.castShadow = true;
        hull.receiveShadow = true;
        group.add(hull);

        const bow = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 10, 3, 1), shipMat);
        bow.rotation.z = Math.PI / 2;
        bow.rotation.y = Math.PI / 2;
        bow.position.set(43, 4, 0);
        bow.castShadow = true;
        group.add(bow);

        const deck = new THREE.Mesh(new THREE.BoxGeometry(82, 1.2, 17), deckMat);
        deck.position.y = 9;
        deck.castShadow = true;
        group.add(deck);

        // deck cargo: the same boxes, in the same colours as the yard
        const cargo = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 2.8, 2.8), boxMats[0] ?? shipMat, 40);
        const matrix = new THREE.Matrix4();
        for (let k = 0; k < 40; k += 1) {
          const col = k % 10;
          const row = Math.floor(k / 10);
          matrix.makeTranslation(-36 + col * 7.8, 12 + row * 2.9, row % 2 === 0 ? -4.2 : 4.2);
          cargo.setMatrixAt(k, matrix);
        }
        cargo.instanceMatrix.needsUpdate = true;
        cargo.castShadow = true;
        group.add(cargo);

        const bridge = new THREE.Mesh(new THREE.BoxGeometry(11, 14, 15), deckMat);
        bridge.position.set(-35, 17, 0);
        bridge.castShadow = true;
        group.add(bridge);

        if (slot.vessel) {
          group.visible = true;
          pickables.push(group);
        } else {
          // an empty berth still shows the fender line, so the quay reads whole
          const empty = new THREE.Mesh(
            new THREE.BoxGeometry(86, 0.6, 0.8),
            new THREE.MeshStandardMaterial({ color: '#7d8b98' })
          );
          empty.position.set(x, 2.6, -1.6);
          scene.add(empty);
          group.visible = false;
        }
        scene.add(group);
      });

      /* ---------- a ship on its way in, moving as the seconds pass ---------- */
      // The demo cannot wait a day for a real approach, so the track is walked in
      // about a minute while the numbers shown are the ones the record holds.
      // The badge says simulated, so nobody reads it as AIS.
      const inboundList = (data.inbound ?? []).filter((v) => v.distanceNm > 0);
      const inboundShips = inboundList.map((v, i) => {
        const berthIndex = ['B1', 'B2', 'B3'].indexOf(v.berth);
        const tx = BERTH_X[berthIndex >= 0 ? berthIndex : i % BERTH_X.length] ?? 0;
        const group = new THREE.Group();
        const hull = new THREE.Mesh(new THREE.BoxGeometry(86, 10, 18), shipMat);
        hull.position.y = 4;
        hull.castShadow = true;
        group.add(hull);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(82, 1.2, 17), deckMat);
        deck.position.y = 9;
        group.add(deck);
        const house = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 14), deckMat);
        house.position.set(-34, 16, 0);
        house.castShadow = true;
        group.add(house);
        const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 2.8, 2.8), boxMats[1] ?? shipMat, 30);
        const bm = new THREE.Matrix4();
        for (let k = 0; k < 30; k += 1) {
          bm.makeTranslation(-24 + (k % 10) * 7.4, 11, -5 + Math.floor(k / 10) * 5);
          boxes.setMatrixAt(k, bm);
        }
        boxes.instanceMatrix.needsUpdate = true;
        boxes.castShadow = true;
        group.add(boxes);
        // the wake: a flat pale triangle trailing the hull
        const wake = new THREE.Mesh(
          new THREE.PlaneGeometry(60, 22),
          new THREE.MeshBasicMaterial({ color: '#dff1fb', transparent: true, opacity: 0.32, depthWrite: false })
        );
        wake.rotation.x = -Math.PI / 2;
        wake.position.set(-70, 0.4, 0);
        group.add(wake);
        group.userData = { kind: 'vessel', id: v.id };
        scene.add(group);
        const from = new THREE.Vector3(Math.max(-200, tx - 200), 0, -78);
        const to = new THREE.Vector3(tx, 0, -17);
        group.position.copy(from);
        return { v, group, wake, from, to, t: 0, done: false, label: null as HTMLDivElement | null };
      });

      // the badge that makes the movement read as real, published to React
      const badge = { text: '' };
      const publish = (text: string) => { badge.text = text; setLive(text); };

      /* ---------- ship-to-shore cranes on rails ---------- */
      // The big ones: legs that straddle the ship, a boom that reaches out over
      // the deck, a trolley that runs the boom, a spreader that lowers, grabs a
      // box and lifts it. One of them works a loop so the quay looks alive.
      const craneMat = new THREE.MeshStandardMaterial({ color: dark ? '#c39a34' : '#e0b64a', roughness: 0.6, metalness: 0.15 });
      const trolleyMat = new THREE.MeshStandardMaterial({ color: '#d8dde2', roughness: 0.5, metalness: 0.3 });
      const railMat = new THREE.MeshStandardMaterial({ color: dark ? '#5c6b78' : '#8b98a6', roughness: 0.9, metalness: 0.4 });
      const RAIL_Z = [-30, 14];
      RAIL_Z.forEach((rz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(330, 0.6, 1.2), railMat);
        rail.position.set(0, 0.6, rz);
        rail.receiveShadow = true;
        scene.add(rail);
      });

      const working: { trolley: ThreeNS.Mesh; spreader: ThreeNS.Mesh; box: ThreeNS.Mesh; cable: ThreeNS.Mesh; base: ThreeNS.Vector3; phase: number }[] = [];
      data.berths.forEach((slot, i) => {
        if (!slot.vessel) return;
        const x = BERTH_X[i] ?? 0;
        const crane = new THREE.Group();
        crane.position.set(x, 0, 0);
        const legGeo = new THREE.BoxGeometry(2.2, 34, 2.2);
        for (const dx of [-13, 13]) {
          for (const rz of RAIL_Z) {
            const leg = new THREE.Mesh(legGeo, craneMat);
            leg.position.set(dx, 17.6, rz);
            leg.castShadow = true;
            crane.add(leg);
            const bogie = new THREE.Mesh(new THREE.BoxGeometry(4, 1.4, 3.4), railMat);
            bogie.position.set(dx, 1.4, rz);
            crane.add(bogie);
          }
        }
        // the portal beams over each rail line, and the ones across the ship
        for (const rz of RAIL_Z) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(30, 2.2, 2.2), craneMat);
          beam.position.set(0, 34.4, rz);
          beam.castShadow = true;
          crane.add(beam);
        }
        for (const dx of [-13, 13]) {
          const tie = new THREE.Mesh(new THREE.BoxGeometry(2, 2, RAIL_Z[1]! - RAIL_Z[0]!), craneMat);
          tie.position.set(dx, 34.4, (RAIL_Z[0]! + RAIL_Z[1]!) / 2);
          tie.castShadow = true;
          crane.add(tie);
        }
        // the boom: out over the water past the ship, and a short backreach
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2, 92), craneMat);
        boom.position.set(0, 35.4, -20);
        boom.castShadow = true;
        crane.add(boom);
        const backreach = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2, 18), craneMat);
        backreach.position.set(0, 35.4, 22);
        crane.add(backreach);
        // the A-frame and its tie bars, so the boom reads as hung rather than floating
        for (const dx of [-6, 6]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(1.6, 12, 1.6), craneMat);
          post.position.set(dx, 41, 10);
          crane.add(post);
        }
        const apex = new THREE.Mesh(new THREE.BoxGeometry(13, 1.6, 1.6), craneMat);
        apex.position.set(0, 47, 10);
        crane.add(apex);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 58), trolleyMat);
        bar.position.set(0, 44, -14);
        bar.rotation.x = -0.22;
        crane.add(bar);

        // trolley, cable, spreader, and the box it is carrying
        const trolley = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 5), trolleyMat);
        trolley.position.set(0, 33.4, -40);
        trolley.castShadow = true;
        crane.add(trolley);
        const cable = new THREE.Mesh(new THREE.BoxGeometry(0.35, 18, 0.35), trolleyMat);
        cable.position.set(0, 23, -40);
        crane.add(cable);
        const spreader = new THREE.Mesh(new THREE.BoxGeometry(7, 0.9, 3), trolleyMat);
        spreader.position.set(0, 14, -40);
        spreader.castShadow = true;
        crane.add(spreader);
        const box = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.7, 2.7), boxMats[0] ?? shipMat);
        box.position.set(0, 12, -40);
        box.castShadow = true;
        crane.add(box);
        scene.add(crane);
        working.push({ trolley, spreader, box, cable, base: new THREE.Vector3(x, 0, 0), phase: i * 0.35 });
      });

      /* ---------- gantries over the blocks: the yard's own cranes ---------- */
      const rtgMat = new THREE.MeshStandardMaterial({ color: dark ? '#7f8d99' : '#c9d3dc', roughness: 0.75, metalness: 0.2 });
      const rtgLeg = new THREE.BoxGeometry(1.2, 16, 1.2);
      BLOCK_SLOTS.filter((_, i) => i % 2 === 0).forEach((slot) => {
        const group = new THREE.Group();
        for (const dx of [-COL_X * 3.2, COL_X * 3.2]) {
          for (const dz of [-ROW_Z * 1.6, ROW_Z * 1.6]) {
            const leg = new THREE.Mesh(rtgLeg, rtgMat);
            leg.position.set(dx, 11.4, dz);
            leg.castShadow = true;
            group.add(leg);
          }
        }
        const span = new THREE.Mesh(new THREE.BoxGeometry(COL_X * 6.6, 1.6, 1.6), rtgMat);
        span.position.set(0, 19.4, -ROW_Z * 1.6);
        group.add(span);
        const span2 = span.clone();
        span2.position.z = ROW_Z * 1.6;
        group.add(span2);
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, ROW_Z * 3.4), rtgMat);
        bridge.position.set(0, 18.6, 0);
        group.add(bridge);
        group.position.set(slot.x, 0, slot.z);
        scene.add(group);
      });

      /* ---------- people: the yard is worked by people, not only boxes ---------- */
      const personGeo = new THREE.CapsuleGeometry(0.5, 1.4, 2, 6);
      const personMat = new THREE.MeshStandardMaterial({ color: '#f2b544', roughness: 0.95 });
      const PEOPLE = 18;
      const people = new THREE.InstancedMesh(personGeo, personMat, PEOPLE);
      const personM = new THREE.Matrix4();
      const personState = Array.from({ length: PEOPLE }, (_, i) => ({
        z: i % 3 === 0 ? 15 + (i % 4) * 2 : (LANE_Z[i % LANE_Z.length] ?? 56) + (i % 2 === 0 ? 5 : -5),
        phase: (i / PEOPLE) * Math.PI * 2,
        speed: 0.05 + (i % 6) * 0.008,
        span: 60 + (i % 5) * 18,
        base: -140 + (i % 7) * 40
      }));
      personState.forEach((p, i) => {
        personM.makeTranslation(p.base, 3.6, p.z);
        people.setMatrixAt(i, personM);
      });
      people.instanceMatrix.needsUpdate = true;
      people.castShadow = true;
      scene.add(people);

      /* ---------- the blocks: one instanced mesh per block ---------- */
      const containerGeo = new THREE.BoxGeometry(12.2, 2.6, 2.6);
      const colorFor = (size: 20 | 40, dg: boolean, damaged: boolean) =>
        damaged ? '#b02a1d' : dg ? '#a35a05' : size === 40 ? '#12724a' : '#0b5fa5';

      const stackGroups: ThreeNS.Object3D[] = [];
      for (const slot of BLOCK_SLOTS) {
        const block = data.blocks.find((b) => b.block === slot.block);
        const list = block ? block.containers.slice(0, 72) : [];
        const mesh = new THREE.InstancedMesh(
          containerGeo,
          new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 }),
          Math.max(1, list.length)
        );
        const m = new THREE.Matrix4();
        const color = new THREE.Color();
        list.forEach((c, i) => {
          const col = i % 8;
          const row = Math.floor(i / 8) % 3;
          const tier = Math.floor(i / 24);
          const px = slot.x - (COL_X * 3.5) + col * COL_X;
          const pz = slot.z - ROW_Z + row * ROW_Z;
          const py = 3.4 + tier * 2.7;
          m.makeTranslation(px, py, pz);
          mesh.setMatrixAt(i, m);
          color.set(colorFor(c.size, c.dg, c.damaged));
          mesh.setColorAt(i, color);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { kind: 'block', id: slot.block };
        mesh.count = Math.max(1, list.length);
        scene.add(mesh);
        stackGroups.push(mesh);

        // the block's slab, so an empty block still reads as a place
        const slab = new THREE.Mesh(
          new THREE.BoxGeometry(COL_X * 8 + 4, 0.6, ROW_Z * 3 + 6),
          new THREE.MeshStandardMaterial({ color: GROUND, roughness: 1 })
        );
        slab.position.set(slot.x, 2.4, slot.z);
        slab.receiveShadow = true;
        scene.add(slab);
      }

      /* ---------- trucks on the lanes ---------- */
      const truckGeo = new THREE.BoxGeometry(9, 2.6, 2.6);
      const truckMat = new THREE.MeshStandardMaterial({ color: '#b5651d', roughness: 0.8 });
      const trucks = new THREE.InstancedMesh(truckGeo, truckMat, Math.max(1, data.lanes.length));
      const truckM = new THREE.Matrix4();
      const truckState = data.lanes.map((lane, i) => ({ i, lane: lane.lane, p: lane.progress, id: lane.containerId }));
      truckState.forEach((s) => {
        truckM.makeTranslation(-180 + s.p * 360, 3.4, LANE_Z[s.lane] ?? LANE_Z[0] ?? 56);
        trucks.setMatrixAt(s.i, truckM);
      });
      trucks.instanceMatrix.needsUpdate = true;
      trucks.castShadow = true;
      trucks.count = Math.max(1, truckState.length);
      scene.add(trucks);

      const cabGeo = new THREE.BoxGeometry(2.6, 2.9, 2.9);
      const cabMat = new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.7 });
      const cabs = new THREE.InstancedMesh(cabGeo, cabMat, Math.max(1, data.lanes.length));
      truckState.forEach((s2) => {
        truckM.makeTranslation(-180 + s2.p * 360 + 6, 3.6, LANE_Z[s2.lane] ?? LANE_Z[0] ?? 56);
        cabs.setMatrixAt(s2.i, truckM);
      });
      cabs.instanceMatrix.needsUpdate = true;
      cabs.castShadow = true;
      cabs.count = Math.max(1, truckState.length);
      scene.add(cabs);

      /* ---------- labels that stay readable ---------- */
      const labelHost = labels.current;
      const labelNodes: { el: HTMLDivElement; pos: ThreeNS.Vector3 }[] = [];
      const addLabel = (text: string, x: number, y: number, z: number, cls: string) => {
        if (!labelHost) return;
        const el = document.createElement('div');
        el.className = 'pg-map3d-label ' + cls;
        el.textContent = text;
        labelHost.appendChild(el);
        labelNodes.push({ el, pos: new THREE.Vector3(x, y, z) });
      };
      data.berths.forEach((slot, i) => {
        addLabel(
          slot.vessel ? slot.vessel.name.slice(0, 12) : t('map.freeBerth'),
          BERTH_X[i] ?? 0,
          30,
          -26,
          slot.vessel ? 'is-vessel' : 'is-empty'
        );
      });
      for (const slot of BLOCK_SLOTS) {
        const block = data.blocks.find((b) => b.block === slot.block);
        addLabel('Block ' + slot.block + ' · ' + (block ? block.percent : 0) + '%', slot.x, 22, slot.z, 'is-block');
      }

      /* ---------- camera and touch controls ---------- */
      const target = new THREE.Vector3(0, 8, 72);
      const orbit = { theta: 0.30, phi: 0.64, radius: width < 420 ? 330 : 285 };
      const placeCamera = () => {
        const sinPhi = Math.sin(orbit.phi);
        camera.position.set(
          target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
          target.y + orbit.radius * Math.cos(orbit.phi),
          target.z + orbit.radius * sinPhi * Math.cos(orbit.theta)
        );
        camera.lookAt(target);
      };
      placeCamera();

      const pointers = new Map<number, { x: number; y: number }>();
      let pinchStart = 0;
      let pinchRadius = orbit.radius;
      let moved = 0;

      const onDown = (e: PointerEvent) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        moved = 0;
        if (pointers.size === 2) {
          const [a, b] = [...pointers.values()];
          if (a && b) { pinchStart = Math.hypot(a.x - b.x, a.y - b.y); pinchRadius = orbit.radius; }
        }
        renderer.domElement.setPointerCapture(e.pointerId);
      };

      const onMove = (e: PointerEvent) => {
        const prev = pointers.get(e.pointerId);
        if (!prev) return;
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        moved += Math.abs(dx) + Math.abs(dy);
        if (pointers.size === 2) {
          const [a, b] = [...pointers.values()];
          if (a && b && pinchStart > 0) {
            const distance = Math.hypot(a.x - b.x, a.y - b.y);
            orbit.radius = Math.max(120, Math.min(460, (pinchRadius * pinchStart) / Math.max(1, distance)));
            placeCamera();
          }
          return;
        }
        orbit.theta -= dx * 0.006;
        orbit.phi = Math.max(0.32, Math.min(1.32, orbit.phi - dy * 0.005));
        placeCamera();
      };

      const onUp = (e: PointerEvent) => {
        const start = pointers.get(e.pointerId);
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchStart = 0;
        if (!start || moved > 8) return;
        // a tap: what did it land on?
        const rect = renderer.domElement.getBoundingClientRect();
        const point = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(point, camera);
        const hits = raycaster.intersectObjects([...pickables, ...stackGroups], true);
        const hit = hits[0];
        if (!hit) return;
        let node: ThreeNS.Object3D | null = hit.object;
        while (node && !node.userData.kind) node = node.parent;
        const kind = node ? String(node.userData.kind) : '';
        const id = node ? String(node.userData.id) : '';
        if (kind === 'vessel' && id) onOpenVessel(id);
        if (kind === 'block' && id) onOpenBlock(id);
        if (kind === 'container' && id) onOpenContainer(id);
      };

      renderer.domElement.addEventListener('pointerdown', onDown);
      renderer.domElement.addEventListener('pointermove', onMove);
      renderer.domElement.addEventListener('pointerup', onUp);
      renderer.domElement.addEventListener('pointercancel', onUp);

      const project = new THREE.Vector3();
      let frames = 0;
      let fpsFrom = performance.now();
      // A weak device gets a cheaper picture rather than a slideshow: after the
      // first seconds the scene drops its shadows and its extra pixels once.
      let degraded = false;
      let checks = 0;
      let labelTick = 0;
      const still = reduced();

      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        // trucks creep along their lane; nothing moves for a reduced-motion visitor
        if (!still) {
          const t2 = now / 1000;
          truckState.forEach((s) => {
            const p = (s.p + ((t2 * 0.012) % 1)) % 1;
            truckM.makeTranslation(-180 + p * 360, 3.4, LANE_Z[s.lane] ?? 56);
            trucks.setMatrixAt(s.i, truckM);
            truckM.makeTranslation(-180 + p * 360 + 6, 3.6, LANE_Z[s.lane] ?? 56);
            cabs.setMatrixAt(s.i, truckM);
          });
          trucks.instanceMatrix.needsUpdate = true;
          cabs.instanceMatrix.needsUpdate = true;

          // the inbound ship walks its track, turns, and berths
          inboundShips.forEach((ship) => {
            if (ship.done) return;
            ship.t = Math.min(1, ship.t + 1 / (60 * 75));
            const e = ship.t < 0.5 ? 2 * ship.t * ship.t : 1 - Math.pow(-2 * ship.t + 2, 2) / 2;
            ship.group.position.lerpVectors(ship.from, ship.to, e);
            // it swings round to face the quay as it comes alongside
            const turn = Math.min(1, Math.max(0, (e - 0.55) / 0.45));
            const bearing = (ship.v.headingDeg || 315) * Math.PI / 180;
            const finalBearing = Math.PI / 2;
            ship.group.rotation.y = bearing * (1 - turn) + finalBearing * turn;
            ship.wake.material.opacity = 0.34 * (1 - turn * 0.75);
            ship.wake.scale.setScalar(1 - turn * 0.45);
            if (ship.t >= 1) ship.done = true;
          });
          if (inboundShips.length) {
            const ship = inboundShips[0]!;
            const left = ship.v.distanceNm * (1 - ship.t);
            const hours = ship.v.speedKn > 0 ? left / ship.v.speedKn : 0;
            publish(ship.done
              ? ship.v.name + ' · ' + (lang === 'ar' ? 'رست على الرصيف ' : 'berthed at ') + ship.v.berth
              : ship.v.name + ' · ' + Math.round(ship.v.speedKn) + ' kn · ' + Math.round(ship.v.headingDeg) + '° · '
                + Math.round(left) + ' nm · ' + (hours >= 1 ? Math.round(hours) + 'h' : Math.round(hours * 60) + 'm')
                + ' · ' + (lang === 'ar' ? 'محاكاة' : 'simulated'));
          }

          // one crane works a box from the deck to the quay and back for another
          working.forEach((c) => {
            const p = (t2 * 0.055 + c.phase) % 1;
            const shipZ = -40;
            const quayZ = 4;
            const up = 33.4;
            const downShip = 15.5;
            const downQuay = 12;
            let z = shipZ;
            let y = up;
            let carrying = 1;
            if (p < 0.18) { // lower onto the deck
              z = shipZ; y = up - (up - downShip) * (p / 0.18);
            } else if (p < 0.3) { // lift it clear
              z = shipZ; y = downShip + (up - downShip) * ((p - 0.18) / 0.12);
            } else if (p < 0.62) { // travel the boom
              const k = (p - 0.3) / 0.32;
              z = shipZ + (quayZ - shipZ) * k; y = up;
            } else if (p < 0.74) { // set it down on the quay
              z = quayZ; y = up - (up - downQuay) * ((p - 0.62) / 0.12);
            } else if (p < 0.8) { // release: the box stays, the spreader rises empty
              z = quayZ; y = downQuay + (up - downQuay) * ((p - 0.74) / 0.06); carrying = 0;
            } else { // back out over the water, empty
              const k = (p - 0.8) / 0.2;
              z = quayZ + (shipZ - quayZ) * k; y = up; carrying = 0;
            }
            c.trolley.position.z = z;
            c.trolley.position.y = y + 2;
            c.spreader.position.set(0, y, z);
            c.box.position.set(0, y - 1.6, z);
            c.box.visible = carrying === 1;
            const cableTop = y + 2;
            c.cable.position.set(0, (cableTop + y) / 2, z);
            c.cable.scale.y = Math.max(0.05, (cableTop - y) / 18);
          });

          // people walking their stretch of quay or lane
          personState.forEach((p, i) => {
            const x = p.base + Math.sin(t2 * p.speed + p.phase) * p.span;
            personM.makeTranslation(x, 3.6, p.z);
            people.setMatrixAt(i, personM);
          });
          people.instanceMatrix.needsUpdate = true;
        }
        renderer.render(scene, camera);

        frames += 1;
        if (now - fpsFrom > 1000) {
          const fps = Math.round((frames * 1000) / (now - fpsFrom));
          onFps(fps);
          if (host.current) host.current.dataset.fps = String(fps);
          frames = 0;
          fpsFrom = now;
          checks += 1;
          if (!degraded && checks >= 2 && fps < 32) {
            degraded = true;
            renderer.setPixelRatio(1);
            renderer.shadowMap.enabled = false;
            sun.castShadow = false;
            scene.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.castShadow = false; });
          }
        }

        labelTick += 1;
        if (labelTick % 6 === 0 && labelHost) {
          const rect = renderer.domElement.getBoundingClientRect();
          for (const node of labelNodes) {
            project.copy(node.pos).project(camera);
            const x = (project.x * 0.5 + 0.5) * rect.width;
            const y = (-project.y * 0.5 + 0.5) * rect.height;
            const inside = project.z <= 1 && x > 34 && x < rect.width - 34 && y > 18 && y < rect.height - 6;
            node.el.style.transform = 'translate(-50%,-100%) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
            node.el.style.opacity = inside ? '1' : '0';
          }
        }
      };
      frame = requestAnimationFrame(tick);

      const onResize = () => {
        if (!host.current) return;
        const w = host.current.clientWidth || 360;
        const h = Math.round(Math.min(460, Math.max(300, w * 1.05)));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      window.addEventListener('resize', onResize);

      cleanup = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('resize', onResize);
        renderer.domElement.removeEventListener('pointerdown', onDown);
        renderer.domElement.removeEventListener('pointermove', onMove);
        renderer.domElement.removeEventListener('pointerup', onUp);
        renderer.domElement.removeEventListener('pointercancel', onUp);
        for (const node of labelNodes) node.el.remove();
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            const material = obj.material;
            if (Array.isArray(material)) material.forEach((m) => m.dispose());
            else material.dispose();
          }
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
    })().catch(() => setError(true));

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [data, lang, onFps, onOpenBlock, onOpenContainer, onOpenVessel, t]);

  return (
    <div className="pg-map3d">
      <div className="pg-map3d-stage" ref={host} aria-label={t('map.scene3d')} role="img">
        <div className="pg-map3d-labels" ref={labels} aria-hidden="true" />
        {live ? <div className="pg-map3d-badge" aria-live="polite">{live}</div> : null}
      </div>
      {error && <p className="pg-hint">{t('map.webglOff')}</p>}
    </div>
  );
}
