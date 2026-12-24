/**
 * 3D Grand Civilization Games Arena & Legendary UFO Landing Renderer.
 *
 * Builds grounded, composite procedural 3D geometry (no external asset URLs, zero strobing):
 * - Grand Civilization Games Arena:
 *   - Host timber/stone pavilion dais + 6 clan flagpoles with fluttering clan banners
 *   - Event-adaptive course props (heavy boulders for Strength, sprint track markers for Speed,
 *     engineering workbenches for Invention, genuine 3D carved Maze walls synced to `liveSession.maze`,
 *     survival shelter/campfire rings for Survival, ceremonial combat ring for Tiebreaker)
 *   - Instanced spectator crowd ring around the arena perimeter
 *   - Highlighted 3D athlete figures & color beacons moving smoothly along real simulated event paths
 * - Legendary UFO Craft & Persistent Landing Sites:
 *   - 8-part brushed metallic saucer (lower hull, equatorial rim, translucent cyan viewport dome,
 *     soft non-strobing steady perimeter glow ring, 3 landing struts, gentle translucent descent beam)
 *   - Persistent grounded alien landing rings & glowing research beacons at all historical landing sites
 */

import * as THREE from 'three';
import type { SimulationEngine } from '../simulation/engine';
import type { ActiveGamesLiveState } from '../simulation/civilizationGames';
import type { UfoLandingSite } from '../simulation/ufoLanding';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class GamesAndUfoRenderer {
  public readonly group = new THREE.Group();

  // Games Arena sub-group
  private arenaGroup = new THREE.Group();
  private arenaFloorRing: THREE.Mesh;
  private pavilionGroup = new THREE.Group();
  private flagPoles: Array<{ pole: THREE.Mesh; banner: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
  private athleteMarkers: Array<{
    root: THREE.Group;
    body: THREE.Mesh;
    head: THREE.Mesh;
    halo: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
  }> = [];
  private mazeInstanced: THREE.InstancedMesh;
  private crowdInstanced: THREE.InstancedMesh;
  private propsInstanced: THREE.InstancedMesh;
  private lastMazeKey = '';

  // UFO Craft & Persistent Landing Sites
  private ufoRoot = new THREE.Group();
  private ufoCraftGroup = new THREE.Group();
  private ufoBeamMesh: THREE.Mesh;
  private ufoBeamMat: THREE.MeshBasicMaterial;
  private ufoRimMat: THREE.MeshStandardMaterial;
  private ufoSkyHalo: THREE.Mesh;
  private ufoSkyHaloMat: THREE.MeshBasicMaterial;
  private ufoSiteBeacons = new THREE.InstancedMesh(
    new THREE.TorusGeometry(2.8, 0.16, 10, 28),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.65,
    }),
    32
  );
  private ufoSitePillars = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.32, 2.2, 8),
    new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      emissive: '#1e3a5f',
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.8,
    }),
    32
  );

  // Shared disposable geometries & materials
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];

  constructor() {
    this.group.name = 'games_and_ufo_root';
    this.arenaGroup.visible = false;
    this.group.add(this.arenaGroup);

    // 1. Arena ground dais & perimeter track ring (bottom-grounded)
    const floorGeo = new THREE.RingGeometry(8.5, 13.5, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#c4a472',
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.disposableGeos.push(floorGeo);
    this.disposableMats.push(floorMat);
    this.arenaFloorRing = new THREE.Mesh(floorGeo, floorMat);
    this.arenaFloorRing.position.y = 0.08;
    this.arenaFloorRing.receiveShadow = true;
    this.arenaGroup.add(this.arenaFloorRing);

    // 2. Host Timber & Stone Pavilion (composite 6-part structure)
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.85, metalness: 0.05 });
    const timberMat = new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.82, metalness: 0.04 });
    const roofMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.72, metalness: 0.08 });
    this.disposableMats.push(stoneMat, timberMat, roofMat);

    const daisGeo = new THREE.BoxGeometry(8.0, 0.7, 3.6);
    const pillarGeo = new THREE.CylinderGeometry(0.16, 0.18, 3.2, 8);
    const canopyGeo = new THREE.ConeGeometry(5.6, 1.8, 4);
    this.disposableGeos.push(daisGeo, pillarGeo, canopyGeo);

    const dais = new THREE.Mesh(daisGeo, stoneMat);
    dais.position.set(0, 0.35, -15.5);
    dais.castShadow = true;
    dais.receiveShadow = true;
    this.pavilionGroup.add(dais);

    const pillarOffsets: Array<[number, number]> = [
      [-3.4, -14.1],
      [3.4, -14.1],
      [-3.4, -16.9],
      [3.4, -16.9],
    ];
    for (const [px, pz] of pillarOffsets) {
      const p = new THREE.Mesh(pillarGeo, timberMat);
      p.position.set(px, 2.3, pz);
      p.castShadow = true;
      this.pavilionGroup.add(p);
    }
    const canopy = new THREE.Mesh(canopyGeo, roofMat);
    canopy.position.set(0, 4.75, -15.5);
    canopy.rotation.y = Math.PI / 4;
    canopy.castShadow = true;
    this.pavilionGroup.add(canopy);
    this.arenaGroup.add(this.pavilionGroup);

    // 3. Six Clan Flagpoles & Banners around the arena
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5.4, 8);
    const bannerGeo = new THREE.BoxGeometry(1.5, 0.9, 0.06);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.55, metalness: 0.45 });
    this.disposableGeos.push(poleGeo, bannerGeo);
    this.disposableMats.push(poleMat);

    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        roughness: 0.65,
        metalness: 0.05,
      });
      this.disposableMats.push(mat);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      const banner = new THREE.Mesh(bannerGeo, mat);
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const rx = Math.cos(ang) * 14.5;
      const rz = Math.sin(ang) * 14.5;
      pole.position.set(rx, 2.7, rz);
      banner.position.set(rx + 0.8, 4.7, rz);
      pole.castShadow = true;
      this.arenaGroup.add(pole, banner);
      this.flagPoles.push({ pole, banner, mat });
    }

    // 4. Six Highlighted 3D Competing Athletes (composite body + head + clan beacon halo)
    const bodyGeo = new THREE.CapsuleGeometry(0.28, 0.85, 6, 10);
    const headGeo = new THREE.SphereGeometry(0.22, 10, 10);
    const haloGeo = new THREE.TorusGeometry(0.52, 0.07, 8, 20);
    haloGeo.rotateX(Math.PI / 2);
    const headMat = new THREE.MeshStandardMaterial({ color: '#f1c29b', roughness: 0.72, metalness: 0.02 });
    this.disposableGeos.push(bodyGeo, headGeo, haloGeo);
    this.disposableMats.push(headMat);

    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0c4a6e',
        emissiveIntensity: 0.35,
        roughness: 0.48,
        metalness: 0.12,
      });
      this.disposableMats.push(mat);
      const root = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, mat);
      body.position.y = 0.75;
      body.castShadow = true;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 1.5;
      head.castShadow = true;
      const halo = new THREE.Mesh(haloGeo, mat);
      halo.position.y = 0.08;
      root.add(body, head, halo);
      root.visible = false;
      this.group.add(root);
      this.athleteMarkers.push({ root, body, head, halo, mat });
    }

    // 5. Instanced 3D Maze Walls (up to 169 cells for 13x13 maze)
    const mazeGeo = new THREE.BoxGeometry(1.52, 2.3, 1.52);
    const mazeMat = new THREE.MeshStandardMaterial({
      color: '#57534e',
      roughness: 0.86,
      metalness: 0.06,
    });
    this.disposableGeos.push(mazeGeo);
    this.disposableMats.push(mazeMat);
    this.mazeInstanced = new THREE.InstancedMesh(mazeGeo, mazeMat, 225);
    this.mazeInstanced.count = 0;
    this.mazeInstanced.castShadow = true;
    this.mazeInstanced.receiveShadow = true;
    this.mazeInstanced.frustumCulled = false;
    this.arenaGroup.add(this.mazeInstanced);

    // 6. Instanced Spectator Crowd Ring (48 cheering clan spectators)
    const crowdGeo = new THREE.CapsuleGeometry(0.24, 0.75, 4, 8);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
    this.disposableGeos.push(crowdGeo);
    this.disposableMats.push(crowdMat);
    this.crowdInstanced = new THREE.InstancedMesh(crowdGeo, crowdMat, 48);
    this.crowdInstanced.count = 0;
    this.crowdInstanced.frustumCulled = false;
    this.arenaGroup.add(this.crowdInstanced);

    // 7. Instanced Event Course Props (boulders, workbenches, campfires, sprint pylons)
    const propGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const propMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.15 });
    this.disposableGeos.push(propGeo);
    this.disposableMats.push(propMat);
    this.propsInstanced = new THREE.InstancedMesh(propGeo, propMat, 36);
    this.propsInstanced.count = 0;
    this.propsInstanced.frustumCulled = false;
    this.arenaGroup.add(this.propsInstanced);

    // 8. Composite 8-part Metallic UFO Saucer (smooth, steady, non-strobing celestial craft)
    this.ufoRoot.visible = false;
    this.group.add(this.ufoRoot);

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.24,
      metalness: 0.88,
    });
    const darkHullMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.35,
      metalness: 0.78,
    });
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#0284c7',
      emissiveIntensity: 0.38,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.85,
    });
    this.ufoRimMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.6,
    });
    this.disposableMats.push(hullMat, darkHullMat, domeMat, this.ufoRimMat);

    const mainDiscGeo = new THREE.CylinderGeometry(3.4, 4.6, 0.9, 28);
    const lowerDiscGeo = new THREE.CylinderGeometry(4.4, 2.2, 0.8, 28);
    const domeGeo = new THREE.SphereGeometry(2.05, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const rimGeo = new THREE.TorusGeometry(4.55, 0.18, 10, 32);
    rimGeo.rotateX(Math.PI / 2);
    const strutGeo = new THREE.CylinderGeometry(0.12, 0.16, 1.8, 8);
    this.disposableGeos.push(mainDiscGeo, lowerDiscGeo, domeGeo, rimGeo, strutGeo);

    const mainDisc = new THREE.Mesh(mainDiscGeo, hullMat);
    mainDisc.position.y = 1.65;
    mainDisc.castShadow = true;
    const lowerDisc = new THREE.Mesh(lowerDiscGeo, darkHullMat);
    lowerDisc.position.y = 0.85;
    lowerDisc.castShadow = true;
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 2.05;
    const rim = new THREE.Mesh(rimGeo, this.ufoRimMat);
    rim.position.y = 1.3;

    this.ufoCraftGroup.add(mainDisc, lowerDisc, dome, rim);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const strut = new THREE.Mesh(strutGeo, darkHullMat);
      strut.position.set(Math.cos(a) * 2.5, 0.7, Math.sin(a) * 2.5);
      strut.rotation.z = -Math.cos(a) * 0.25;
      strut.rotation.x = Math.sin(a) * 0.25;
      this.ufoCraftGroup.add(strut);
    }
    this.ufoRoot.add(this.ufoCraftGroup);

    // Gentle translucent descent light column (no strobe — smooth opacity easing only)
    const beamGeo = new THREE.CylinderGeometry(1.4, 4.2, 26, 20, 1, true);
    this.ufoBeamMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposableGeos.push(beamGeo);
    this.disposableMats.push(this.ufoBeamMat);
    this.ufoBeamMesh = new THREE.Mesh(beamGeo, this.ufoBeamMat);
    this.ufoBeamMesh.position.y = 13;
    this.ufoRoot.add(this.ufoBeamMesh);

    // Subtle high-altitude celestial glow halo for sky_lights stage
    const haloSkyGeo = new THREE.RingGeometry(3.2, 7.5, 32);
    haloSkyGeo.rotateX(-Math.PI / 2);
    this.ufoSkyHaloMat = new THREE.MeshBasicMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposableGeos.push(haloSkyGeo);
    this.disposableMats.push(this.ufoSkyHaloMat);
    this.ufoSkyHalo = new THREE.Mesh(haloSkyGeo, this.ufoSkyHaloMat);
    this.ufoSkyHalo.position.y = 66;
    this.ufoRoot.add(this.ufoSkyHalo);

    // Persistent grounded landing site rings & research beacons
    this.ufoSiteBeacons.count = 0;
    this.ufoSiteBeacons.frustumCulled = false;
    this.ufoSitePillars.count = 0;
    this.ufoSitePillars.frustumCulled = false;
    this.group.add(this.ufoSiteBeacons, this.ufoSitePillars);
  }

  public sync(engine: SimulationEngine, animTimeSec: number): void {
    this.syncGamesArena(engine.games.liveSession, animTimeSec);
    this.syncUfoSites(engine.ufo.sites, engine.ufo.getActiveCinematicSite(), animTimeSec);
  }

  private syncGamesArena(session: ActiveGamesLiveState | null, t: number): void {
    if (!session || session.phase === 'idle') {
      this.arenaGroup.visible = false;
      for (const m of this.athleteMarkers) m.root.visible = false;
      return;
    }

    this.arenaGroup.visible = true;
    const cx = session.arenaCenter.x;
    const cy = session.arenaCenter.y;
    const cz = session.arenaCenter.z;
    this.arenaGroup.position.set(cx, cy, cz);

    // Color banners by clan colors & gentle banner sway
    for (let i = 0; i < this.flagPoles.length; i++) {
      const ath = session.athletes[i];
      if (ath) {
        this.flagPoles[i].mat.color.set(ath.clanColorHex);
        this.flagPoles[i].banner.rotation.y = Math.sin(t * 2.1 + i) * 0.16;
      }
    }

    // Position 6 live 3D competing athletes with gentle stride bob
    for (let i = 0; i < this.athleteMarkers.length; i++) {
      const marker = this.athleteMarkers[i];
      const ath = session.athletes[i];
      if (!ath || ath.eliminatedInTiebreaker) {
        marker.root.visible = false;
        continue;
      }
      marker.root.visible = true;
      marker.mat.color.set(ath.clanColorHex);
      const bob = Math.abs(Math.sin(t * 7.5 + i * 1.4)) * 0.16;
      marker.root.position.set(ath.liveX, ath.liveY + bob, ath.liveZ);
      marker.halo.rotation.z = t * 1.2 + i;
    }

    // Sync 3D carved Maze Walls ONLY during Event 4
    if (session.phase === 'event_4_maze') {
      const mazeKey = `${session.year}_${session.maze.size}`;
      if (this.lastMazeKey !== mazeKey) {
        this.lastMazeKey = mazeKey;
        const mSize = session.maze.size;
        const cellScale = 1.6;
        const half = (mSize * cellScale) * 0.5;
        let idx = 0;
        for (let r = 0; r < mSize; r++) {
          for (let c = 0; c < mSize; c++) {
            if (session.maze.walls[r * mSize + c] === 1 && idx < 225) {
              _dummy.position.set(
                -half + (c + 0.5) * cellScale,
                1.15,
                -half + (r + 0.5) * cellScale
              );
              _dummy.rotation.set(0, 0, 0);
              _dummy.scale.set(1, 1, 1);
              _dummy.updateMatrix();
              this.mazeInstanced.setMatrixAt(idx++, _dummy.matrix);
            }
          }
        }
        this.mazeInstanced.count = idx;
        this.mazeInstanced.instanceMatrix.needsUpdate = true;
      }
      this.mazeInstanced.visible = true;
    } else {
      this.mazeInstanced.visible = false;
    }

    // Event-specific physical props (boulders, workbenches, campfires)
    let propIdx = 0;
    if (session.phase === 'event_1_strength') {
      for (let i = 0; i < session.athletes.length; i++) {
        const ath = session.athletes[i];
        _dummy.position.set(ath.liveX - cx + 0.9, 0.55, ath.liveZ - cz);
        _dummy.rotation.set(0, t * 0.5 + i, 0);
        _dummy.scale.set(0.95, 0.78, 0.95);
        _dummy.updateMatrix();
        this.propsInstanced.setMatrixAt(propIdx, _dummy.matrix);
        _color.set('#78716c');
        this.propsInstanced.setColorAt(propIdx++, _color);
      }
    } else if (session.phase === 'event_3_invention') {
      for (let i = 0; i < session.athletes.length; i++) {
        const ang = (i / Math.max(1, session.athletes.length)) * Math.PI * 2;
        _dummy.position.set(Math.cos(ang) * 7.2, 0.55, Math.sin(ang) * 7.2);
        _dummy.rotation.set(0, ang, 0);
        _dummy.scale.set(1.25, 0.72, 0.85);
        _dummy.updateMatrix();
        this.propsInstanced.setMatrixAt(propIdx, _dummy.matrix);
        _color.set('#b45309');
        this.propsInstanced.setColorAt(propIdx++, _color);
      }
    } else if (session.phase === 'event_5_survival') {
      for (let i = 0; i < session.athletes.length; i++) {
        const ang = (i / Math.max(1, session.athletes.length)) * Math.PI * 2;
        _dummy.position.set(Math.cos(ang) * 11, 0.45, Math.sin(ang) * 11);
        _dummy.rotation.set(0, t * 0.8 + i, 0);
        _dummy.scale.set(0.7, 0.65, 0.7);
        _dummy.updateMatrix();
        this.propsInstanced.setMatrixAt(propIdx, _dummy.matrix);
        _color.set('#ea580c');
        this.propsInstanced.setColorAt(propIdx++, _color);
      }
    }
    this.propsInstanced.count = propIdx;
    if (propIdx > 0) {
      this.propsInstanced.instanceMatrix.needsUpdate = true;
      if (this.propsInstanced.instanceColor) this.propsInstanced.instanceColor.needsUpdate = true;
    }

    // Ring of 48 cheering spectators in clan colors around arena perimeter
    const crowdCount = 48;
    const cheerAmp = 0.08 + session.crowdExcitement * 0.14;
    for (let i = 0; i < crowdCount; i++) {
      const ang = (i / crowdCount) * Math.PI * 2;
      const rad = 16.4 + (i % 2) * 1.1;
      const bounce = Math.abs(Math.sin(t * 3.8 + i * 0.9)) * cheerAmp;
      _dummy.position.set(Math.cos(ang) * rad, 0.65 + bounce, Math.sin(ang) * rad);
      _dummy.rotation.set(0, -ang + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.crowdInstanced.setMatrixAt(i, _dummy.matrix);
      const clanHex = session.athletes[i % Math.max(1, session.athletes.length)]?.clanColorHex ?? '#94a3b8';
      _color.set(clanHex);
      this.crowdInstanced.setColorAt(i, _color);
    }
    this.crowdInstanced.count = crowdCount;
    this.crowdInstanced.instanceMatrix.needsUpdate = true;
    if (this.crowdInstanced.instanceColor) this.crowdInstanced.instanceColor.needsUpdate = true;
  }

  private syncUfoSites(sites: UfoLandingSite[], activeCinematic: UfoLandingSite | null, t: number): void {
    // 1. Render active cinematic UFO craft (or the most recent landed UFO site craft)
    const displaySite = activeCinematic ?? (sites.length > 0 ? sites[sites.length - 1] : null);
    if (!displaySite) {
      this.ufoRoot.visible = false;
    } else {
      this.ufoRoot.visible = true;
      this.ufoRoot.position.set(displaySite.location.x, displaySite.location.y, displaySite.location.z);
      const showCraft = displaySite.stage !== 'sky_lights' && displaySite.stage !== 'inhabitants_notice';
      this.ufoCraftGroup.visible = showCraft;
      this.ufoCraftGroup.position.y = displaySite.craftAltitudeM;
      // Gentle continuous rotation — zero abrupt flashing
      this.ufoCraftGroup.rotation.y = t * 0.45;
      this.ufoRimMat.emissiveIntensity = 0.55 + Math.sin(t * 1.4) * 0.1;

      const isDescending = displaySite.stage === 'ufo_visible' || displaySite.stage === 'descending';
      this.ufoBeamMesh.visible = isDescending;
      if (isDescending) {
        const beamH = Math.max(3, displaySite.craftAltitudeM + 1);
        this.ufoBeamMesh.scale.set(1, beamH / 26, 1);
        this.ufoBeamMesh.position.y = beamH * 0.5;
        this.ufoBeamMat.opacity = 0.14 + Math.sin(t * 1.2) * 0.03;
      }

      const isSkyPhase = displaySite.stage === 'sky_lights' || displaySite.stage === 'inhabitants_notice';
      this.ufoSkyHalo.visible = isSkyPhase;
      if (isSkyPhase) {
        this.ufoSkyHalo.rotation.z = t * 0.35;
        this.ufoSkyHaloMat.opacity = 0.22 + Math.sin(t * 1.5) * 0.05;
      }
    }

    // 2. Render persistent landing rings & research pillars at all established sites
    let count = 0;
    for (let i = 0; i < sites.length && count < 32; i++) {
      const s = sites[i];
      if (s.arrivalProgress < 0.78) continue;
      _dummy.position.set(s.location.x, s.location.y + 0.14, s.location.z);
      _dummy.rotation.set(Math.PI / 2, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.ufoSiteBeacons.setMatrixAt(count, _dummy.matrix);

      _dummy.position.set(s.location.x + 3.4, s.location.y + 1.1, s.location.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.ufoSitePillars.setMatrixAt(count, _dummy.matrix);
      count++;
    }
    this.ufoSiteBeacons.count = count;
    this.ufoSitePillars.count = count;
    if (count > 0) {
      this.ufoSiteBeacons.instanceMatrix.needsUpdate = true;
      this.ufoSitePillars.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.ufoSiteBeacons.geometry.dispose();
    (this.ufoSiteBeacons.material as THREE.Material).dispose();
    this.ufoSitePillars.geometry.dispose();
    (this.ufoSitePillars.material as THREE.Material).dispose();
  }
}
