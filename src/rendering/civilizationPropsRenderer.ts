/**
 * 3D In-World Civilization Props Renderer.
 *
 * Grounded strictly on real terrain elevation (`getSurfaceY`), rendering visible 3D
 * representations of real simulated systems (never decorative props without state):
 *  - Glazed Greenhouses (structural frame + translucent glass panels)
 *  - Water Infrastructure (stone wells with canopies, elevated water towers, dams/reservoirs)
 *  - Power Generators & Electric Lamps (windmills, solar arrays, lamps glowing ONLY when powered)
 *  - Operating Machines (mills, sawmills, refineries)
 *  - Vehicles (land carts/wagons/trucks/trains, water rafts/ships, air craft at live positions)
 *  - Negotiated Shared Towns (plaza pavilions & multi-clan market canopies)
 */

import * as THREE from 'three';
import type { SimulationEngine } from '../simulation/engine';

export class CivilizationPropsRenderer {
  public readonly group = new THREE.Group();

  // Shared geometries & materials (disposed cleanly on teardown)
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private ghFrameInst: THREE.InstancedMesh;
  private ghGlassInst: THREE.InstancedMesh;
  private wellBaseInst: THREE.InstancedMesh;
  private wellRoofInst: THREE.InstancedMesh;
  private waterTowerInst: THREE.InstancedMesh;
  private damWallInst: THREE.InstancedMesh;
  private generatorInst: THREE.InstancedMesh;
  private machineInst: THREE.InstancedMesh;
  private lampPostInst: THREE.InstancedMesh;
  private lampBulbLitInst: THREE.InstancedMesh;
  private lampBulbDarkInst: THREE.InstancedMesh;
  private vehicleInst: THREE.InstancedMesh;
  private sharedTownPlazaInst: THREE.InstancedMesh;
  private sharedTownCanopyInst: THREE.InstancedMesh;
  private storageFacilityInst: THREE.InstancedMesh;
  private craneRigInst: THREE.InstancedMesh;
  private civicFacilityInst: THREE.InstancedMesh;
  private spaceportPadInst: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private lastSyncAtMs = 0;

  constructor() {
    this.group.name = 'CivilizationPropsGroup';

    const makeBox = (w: number, h: number, d: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      this.geometries.push(g);
      return g;
    };
    const makeCyl = (rt: number, rb: number, h: number, seg = 10) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.geometries.push(g);
      return g;
    };
    const makeCone = (r: number, h: number, seg = 6) => {
      const g = new THREE.ConeGeometry(r, h, seg);
      this.geometries.push(g);
      return g;
    };
    const makeSphere = (r: number) => {
      const g = new THREE.SphereGeometry(r, 8, 6);
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, castShadow = false) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.count = 0;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };

    // 1. Greenhouses (timber/steel frame + translucent glass panels)
    this.ghFrameInst = makeInst(
      makeBox(4.8, 0.25, 6.2),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.78 })),
      32
    );
    this.ghGlassInst = makeInst(
      makeBox(4.5, 2.3, 5.9),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xaee6f0,
          transparent: true,
          opacity: 0.44,
          roughness: 0.14,
          metalness: 0.12,
        })
      ),
      32
    );

    // 2. Water Engineering: Wells, Water Towers, Dams
    this.wellBaseInst = makeInst(
      makeCyl(0.85, 0.95, 1.0, 10),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x8b8e93, roughness: 0.9 })),
      48,
      true
    );
    this.wellRoofInst = makeInst(
      makeCone(1.15, 0.85, 4),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x7a4f31, roughness: 0.82 })),
      48
    );
    this.waterTowerInst = makeInst(
      makeCyl(1.4, 1.35, 3.8, 12),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x5c7285, roughness: 0.65, metalness: 0.25 })),
      32,
      true
    );
    this.damWallInst = makeInst(
      makeBox(8.5, 3.2, 2.2),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x767c82, roughness: 0.88 })),
      24,
      true
    );

    // 3. Generators & Machines
    this.generatorInst = makeInst(
      makeBox(2.2, 3.6, 2.2),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.55, metalness: 0.3 })),
      48,
      true
    );
    this.machineInst = makeInst(
      makeBox(2.0, 1.6, 2.4),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.72, metalness: 0.25 })),
      64,
      true
    );

    // 4. Electric Lamps (lit emissive vs unlit dark)
    this.lampPostInst = makeInst(
      makeCyl(0.08, 0.12, 3.2, 6),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x2d333b, roughness: 0.5, metalness: 0.65 })),
      64
    );
    this.lampBulbLitInst = makeInst(
      makeSphere(0.28),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3c4,
          emissive: 0xffc857,
          emissiveIntensity: 2.2,
          roughness: 0.2,
        })
      ),
      64
    );
    this.lampBulbDarkInst = makeInst(
      makeSphere(0.24),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x586069, roughness: 0.6 })),
      64
    );

    // 5. Vehicles
    this.vehicleInst = makeInst(
      makeBox(1.8, 1.1, 3.0),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.2 })),
      64,
      true
    );

    // 6. Negotiated Shared Towns (Central Plaza + Market Canopy)
    this.sharedTownPlazaInst = makeInst(
      makeCyl(4.6, 5.0, 0.4, 8),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xb7aa92, roughness: 0.88 })),
      16
    );
    this.sharedTownCanopyInst = makeInst(
      makeCone(3.1, 1.9, 6),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xc96c3e, roughness: 0.72 })),
      16,
      true
    );

    // 7. Dynamic Storage Containers & Warehouses (granaries, silos, warehouses, cold storage, fuel depots)
    this.storageFacilityInst = makeInst(
      makeBox(2.4, 2.0, 2.8),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.14 })),
      96,
      true
    );

    // 8. Climbing, Scaffolding & Crane Derricks
    this.craneRigInst = makeInst(
      makeBox(0.9, 5.2, 0.9),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xc7923a, roughness: 0.65, metalness: 0.35 })),
      48,
      true
    );

    // 9. Civic Medical Clinics, Hospitals & Research Institutions
    this.civicFacilityInst = makeInst(
      makeBox(3.8, 2.9, 4.2),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.1 })),
      48,
      true
    );

    // 10. Spaceport Launchpads & Airfield Pads
    this.spaceportPadInst = makeInst(
      makeCyl(5.2, 5.8, 0.55, 12),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x6b747d, roughness: 0.82, metalness: 0.25 })),
      16,
      true
    );
  }

  public sync(engine: SimulationEngine, nowMs: number, animTimeSec: number): void {
    // Throttle heavy instance matrix rebuilds to ~5Hz while keeping smooth animations
    if (nowMs - this.lastSyncAtMs < 200) return;
    this.lastSyncAtMs = nowMs;

    const getY = (x: number, z: number) => engine.world.getSurfaceY(Math.round(x), Math.round(z)) + 1;

    // 1. Greenhouses
    const ghs = engine.agriculture.greenhouses;
    let ghCount = 0;
    for (let i = 0; i < ghs.length && ghCount < 32; i++) {
      const gh = ghs[i];
      const gy = getY(gh.x, gh.z);
      this.dummy.position.set(gh.x, gy + 0.14, gh.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.ghFrameInst.setMatrixAt(ghCount, this.dummy.matrix);

      this.dummy.position.set(gh.x, gy + 1.25, gh.z);
      this.dummy.updateMatrix();
      this.ghGlassInst.setMatrixAt(ghCount, this.dummy.matrix);
      ghCount++;
    }
    this.ghFrameInst.count = ghCount;
    this.ghGlassInst.count = ghCount;
    this.ghFrameInst.instanceMatrix.needsUpdate = true;
    this.ghGlassInst.instanceMatrix.needsUpdate = true;

    // 2. Wells
    const wells = engine.waterEngineering.wells;
    let wellCount = 0;
    for (let i = 0; i < wells.length && wellCount < 48; i++) {
      const w = wells[i];
      const gy = getY(w.x, w.z);
      this.dummy.position.set(w.x, gy + 0.5, w.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.wellBaseInst.setMatrixAt(wellCount, this.dummy.matrix);

      this.dummy.position.set(w.x, gy + 1.85, w.z);
      this.dummy.rotation.set(0, Math.PI * 0.25, 0);
      this.dummy.updateMatrix();
      this.wellRoofInst.setMatrixAt(wellCount, this.dummy.matrix);
      wellCount++;
    }
    this.wellBaseInst.count = wellCount;
    this.wellRoofInst.count = wellCount;
    this.wellBaseInst.instanceMatrix.needsUpdate = true;
    this.wellRoofInst.instanceMatrix.needsUpdate = true;

    // 3. Water Towers / Cisterns
    let towerCount = 0;
    for (const c of engine.waterEngineering.conduits) {
      if (towerCount >= 32) break;
      const gy = getY(c.x, c.z);
      const isTall = c.kind === 'water_tower' || c.kind === 'stone_aqueduct';
      this.dummy.position.set(c.x, gy + (isTall ? 1.9 : 0.6), c.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(isTall ? 1.0 : 0.8, isTall ? 1.0 : 0.35, isTall ? 1.0 : 0.8);
      this.dummy.updateMatrix();
      this.waterTowerInst.setMatrixAt(towerCount, this.dummy.matrix);
      towerCount++;
    }
    this.waterTowerInst.count = towerCount;
    this.waterTowerInst.instanceMatrix.needsUpdate = true;

    // 4. Dams & Hydraulic Structures
    let damCount = 0;
    for (const h of engine.waterEngineering.hydraulics) {
      if (damCount >= 24) break;
      const gy = getY(h.x, h.z);
      this.dummy.position.set(h.x, gy + 1.4, h.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(h.kind === 'dam' ? 1.2 : 0.75, h.kind === 'dam' ? 1.1 : 0.55, 1);
      this.dummy.updateMatrix();
      this.damWallInst.setMatrixAt(damCount, this.dummy.matrix);
      damCount++;
    }
    this.damWallInst.count = damCount;
    this.damWallInst.instanceMatrix.needsUpdate = true;

    // 5. Energy Generators
    let genCount = 0;
    for (const g of engine.energyIndustry.energyNodes) {
      if (genCount >= 48) break;
      const gy = getY(g.x, g.z);
      this.dummy.position.set(g.x, gy + 1.8, g.z);
      this.dummy.rotation.set(0, g.kind === 'windmill' ? animTimeSec * 0.4 : 0, 0);
      this.dummy.scale.set(
        g.kind === 'solar_array' ? 1.6 : 1.0,
        g.kind === 'solar_array' ? 0.35 : 1.0,
        g.kind === 'solar_array' ? 1.4 : 1.0
      );
      this.dummy.updateMatrix();
      this.generatorInst.setMatrixAt(genCount, this.dummy.matrix);
      this.color.setHex(
        g.kind === 'solar_array'
          ? 0x1e3a5f
          : g.kind === 'geothermal_plant'
          ? 0x4f7d78
          : g.kind === 'coal_generator' || g.kind === 'steam_boiler'
          ? 0x5c534c
          : 0xd8dee6
      );
      this.generatorInst.setColorAt(genCount, this.color);
      genCount++;
    }
    this.generatorInst.count = genCount;
    this.generatorInst.instanceMatrix.needsUpdate = true;
    if (this.generatorInst.instanceColor) this.generatorInst.instanceColor.needsUpdate = true;

    // 6. Machines & Electric Lamps (lit ONLY when powered && !blackout!)
    let machCount = 0;
    let postCount = 0;
    let litCount = 0;
    let darkCount = 0;
    for (const m of engine.energyIndustry.machines) {
      const gy = getY(m.x, m.z);
      if (m.kind === 'electric_lamp') {
        if (postCount < 64) {
          this.dummy.position.set(m.x, gy + 1.6, m.z);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          this.lampPostInst.setMatrixAt(postCount++, this.dummy.matrix);
        }
        this.dummy.position.set(m.x, gy + 3.3, m.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        if (m.lit && litCount < 64) {
          this.lampBulbLitInst.setMatrixAt(litCount++, this.dummy.matrix);
        } else if (!m.lit && darkCount < 64) {
          this.lampBulbDarkInst.setMatrixAt(darkCount++, this.dummy.matrix);
        }
      } else if (machCount < 64) {
        this.dummy.position.set(m.x, gy + 0.85, m.z);
        this.dummy.rotation.set(0, m.operating ? Math.sin(animTimeSec * 2) * 0.06 : 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.machineInst.setMatrixAt(machCount++, this.dummy.matrix);
      }
    }
    this.machineInst.count = machCount;
    this.lampPostInst.count = postCount;
    this.lampBulbLitInst.count = litCount;
    this.lampBulbDarkInst.count = darkCount;
    this.machineInst.instanceMatrix.needsUpdate = true;
    this.lampPostInst.instanceMatrix.needsUpdate = true;
    this.lampBulbLitInst.instanceMatrix.needsUpdate = true;
    this.lampBulbDarkInst.instanceMatrix.needsUpdate = true;

    // 7. Vehicles
    const dayFloat = engine.dayCount + engine.timeOfDay / 24;
    const vehicles = engine.transportation.getRenderableVehicles(dayFloat);
    let vehCount = 0;
    for (let i = 0; i < vehicles.length && vehCount < 64; i++) {
      const v = vehicles[i];
      const gy = getY(v.x, v.z);
      const liftY = v.domain === 'air' && v.inTransit ? 14 : v.domain === 'water' ? 0.45 : 0.6;
      this.dummy.position.set(v.x, gy + liftY, v.z);
      this.dummy.rotation.set(0, v.headingRad, 0);
      this.dummy.scale.set(
        v.domain === 'air' ? 2.4 : v.typeId === 'rail_locomotive' ? 1.2 : 1.0,
        v.typeId === 'rail_locomotive' ? 1.4 : 0.9,
        v.typeId === 'sailing_ship' || v.typeId === 'steamship' ? 2.2 : 1.0
      );
      this.dummy.updateMatrix();
      this.vehicleInst.setMatrixAt(vehCount, this.dummy.matrix);
      this.color.setHex(
        v.domain === 'water'
          ? 0x7c5434
          : v.domain === 'air'
          ? 0xdce4ed
          : v.typeId === 'rail_locomotive'
          ? 0x2f3640
          : 0xa67340
      );
      this.vehicleInst.setColorAt(vehCount, this.color);
      vehCount++;
    }
    this.vehicleInst.count = vehCount;
    this.vehicleInst.instanceMatrix.needsUpdate = true;
    if (this.vehicleInst.instanceColor) this.vehicleInst.instanceColor.needsUpdate = true;

    // 8. Negotiated Shared Towns
    let townCount = 0;
    for (const town of engine.society.sharedTowns) {
      if (townCount >= 16) break;
      const gy = getY(town.location.x, town.location.z);
      this.dummy.position.set(town.location.x, gy + 0.2, town.location.z);
      this.dummy.rotation.set(0, 0, 0);
      const scale = town.districtStage === 'joint_civic_hub' ? 1.45 : town.districtStage === 'commercial_district' ? 1.25 : 1.0;
      this.dummy.scale.set(scale, 1, scale);
      this.dummy.updateMatrix();
      this.sharedTownPlazaInst.setMatrixAt(townCount, this.dummy.matrix);

      this.dummy.position.set(town.location.x, gy + 2.6, town.location.z);
      this.dummy.updateMatrix();
      this.sharedTownCanopyInst.setMatrixAt(townCount, this.dummy.matrix);
      townCount++;
    }
    this.sharedTownPlazaInst.count = townCount;
    this.sharedTownCanopyInst.count = townCount;
    this.sharedTownPlazaInst.instanceMatrix.needsUpdate = true;
    this.sharedTownCanopyInst.instanceMatrix.needsUpdate = true;

    // 9. Dynamic Storage Containers & Warehouses
    let storageCount = 0;
    const containers = engine.storageLogistics?.containers ?? [];
    for (let i = 0; i < containers.length && storageCount < 96; i++) {
      const c = containers[i];
      const gy = getY(c.x, c.z);
      const isLarge =
        c.kind === 'warehouse' ||
        c.kind === 'cold_storage' ||
        c.kind === 'silo' ||
        c.kind === 'granary' ||
        c.kind === 'fuel_depot' ||
        c.kind === 'hazmat_vault';
      const sx = isLarge ? 1.45 : c.kind === 'root_cellar' ? 1.05 : 0.45;
      const sy = c.kind === 'silo' ? 2.1 : isLarge ? 1.35 : c.kind === 'root_cellar' ? 0.95 : 0.42;
      const sz = isLarge ? 1.45 : c.kind === 'root_cellar' ? 1.05 : 0.45;
      this.dummy.position.set(c.x, gy + sy, c.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.storageFacilityInst.setMatrixAt(storageCount, this.dummy.matrix);
      this.color.setHex(
        c.kind === 'cold_storage'
          ? 0x8fb8cc
          : c.kind === 'fuel_depot'
          ? 0x616973
          : c.kind === 'hazmat_vault'
          ? 0x8f7d3a
          : c.kind === 'silo' || c.kind === 'granary'
          ? 0xc8a97e
          : 0x9c7248
      );
      this.storageFacilityInst.setColorAt(storageCount, this.color);
      storageCount++;
    }
    this.storageFacilityInst.count = storageCount;
    this.storageFacilityInst.instanceMatrix.needsUpdate = true;
    if (this.storageFacilityInst.instanceColor) this.storageFacilityInst.instanceColor.needsUpdate = true;

    // 10. Cranes, Hoists & Scaffolding Rigs
    let craneCount = 0;
    const comps = engine.modularConstruction?.components ?? [];
    for (let i = 0; i < comps.length && craneCount < 48; i++) {
      const comp = comps[i];
      if (comp.kind !== 'crane_derrick' && comp.kind !== 'hoist_rig' && comp.kind !== 'scaffolding') continue;
      const prop = engine.housing?.properties?.find((p) => p.id === comp.propertyId);
      if (!prop) continue;
      const gy = getY(prop.origin.x + 2, prop.origin.z + 2);
      const scaleY = comp.kind === 'crane_derrick' ? 1.6 : comp.kind === 'hoist_rig' ? 0.9 : 0.65;
      this.dummy.position.set(prop.origin.x + 2, gy + 2.6 * scaleY, prop.origin.z + 2);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, scaleY, 1);
      this.dummy.updateMatrix();
      this.craneRigInst.setMatrixAt(craneCount++, this.dummy.matrix);
    }
    this.craneRigInst.count = craneCount;
    this.craneRigInst.instanceMatrix.needsUpdate = true;

    // 11. Medical Facilities & Research Institutions
    let civicCount = 0;
    const medFacilities = engine.capabilities?.medicalFacilities ?? [];
    for (let i = 0; i < medFacilities.length && civicCount < 48; i++) {
      const f = medFacilities[i];
      const gy = getY(f.x, f.z);
      this.dummy.position.set(f.x, gy + 1.45, f.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(f.kind === 'hospital' ? 1.4 : 0.95, f.kind === 'hospital' ? 1.35 : 0.9, f.kind === 'hospital' ? 1.4 : 0.95);
      this.dummy.updateMatrix();
      this.civicFacilityInst.setMatrixAt(civicCount, this.dummy.matrix);
      this.color.setHex(0xe2e8ee);
      this.civicFacilityInst.setColorAt(civicCount, this.color);
      civicCount++;
    }
    const institutions = engine.capabilities?.researchInstitutions ?? [];
    for (let i = 0; i < institutions.length && civicCount < 48; i++) {
      const inst = institutions[i];
      const gy = getY(inst.x, inst.z);
      this.dummy.position.set(inst.x, gy + 1.5, inst.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(inst.kind === 'university' ? 1.45 : 1.0, inst.kind === 'university' ? 1.3 : 1.0, inst.kind === 'university' ? 1.45 : 1.0);
      this.dummy.updateMatrix();
      this.civicFacilityInst.setMatrixAt(civicCount, this.dummy.matrix);
      this.color.setHex(0xc9b48c);
      this.civicFacilityInst.setColorAt(civicCount, this.color);
      civicCount++;
    }
    this.civicFacilityInst.count = civicCount;
    this.civicFacilityInst.instanceMatrix.needsUpdate = true;
    if (this.civicFacilityInst.instanceColor) this.civicFacilityInst.instanceColor.needsUpdate = true;

    // 12. Spaceport & Airfield Pads
    let padCount = 0;
    for (const infra of engine.transportation.infrastructure) {
      if (padCount >= 16) break;
      if (infra.kind !== 'spaceport' && infra.kind !== 'airfield') continue;
      const gy = getY(infra.from.x, infra.from.z);
      this.dummy.position.set(infra.from.x, gy + 0.3, infra.from.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(infra.kind === 'spaceport' ? 1.3 : 1.0, 1, infra.kind === 'spaceport' ? 1.3 : 1.0);
      this.dummy.updateMatrix();
      this.spaceportPadInst.setMatrixAt(padCount++, this.dummy.matrix);
    }
    this.spaceportPadInst.count = padCount;
    this.spaceportPadInst.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries = [];
    this.materials = [];
  }
}
