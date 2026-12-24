import * as THREE from 'three';
import type { Inhabitant } from '../simulation/inhabitants';
import type { ToolObject } from '../simulation/crafting';
import { getMaterial } from '../simulation/materials';

export interface InhabitantMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  heldProp: THREE.Mesh;
  heldMat: THREE.MeshStandardMaterial;
  heldToolGroup: THREE.Group;
  toolHandleMesh: THREE.Mesh;
  toolHeadMesh: THREE.Mesh;
  toolHeadMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  selectionRing: THREE.Mesh;
  hitProxy: THREE.Mesh;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

interface SharedRigGeometries {
  shadowGeo: THREE.PlaneGeometry;
  ringGeo: THREE.RingGeometry;
  legGeo: THREE.BoxGeometry;
  bootGeo: THREE.BoxGeometry;
  torsoGeo: THREE.BoxGeometry;
  beltGeo: THREE.BoxGeometry;
  buckleGeo: THREE.BoxGeometry;
  collarGeo: THREE.BoxGeometry;
  sleeveGeo: THREE.BoxGeometry;
  forearmGeo: THREE.BoxGeometry;
  heldGeo: THREE.BoxGeometry;
  toolHandleGeo: THREE.BoxGeometry;
  toolHeadGeo: THREE.BoxGeometry;
  headGeo: THREE.BoxGeometry;
  eyeGeo: THREE.BoxGeometry;
  hairTopGeo: THREE.BoxGeometry;
  hairBackLongGeo: THREE.BoxGeometry;
  hairBackBobGeo: THREE.BoxGeometry;
  hairBackShortGeo: THREE.BoxGeometry;
  bunGeo: THREE.BoxGeometry;
  hitGeo: THREE.BoxGeometry;
}

let sharedRigGeos: SharedRigGeometries | null = null;

function getSharedRigGeometries(): SharedRigGeometries {
  if (!sharedRigGeos) {
    sharedRigGeos = {
      shadowGeo: new THREE.PlaneGeometry(0.95, 0.95),
      ringGeo: new THREE.RingGeometry(0.46, 0.58, 28),
      legGeo: new THREE.BoxGeometry(0.18, 0.54, 0.19),
      bootGeo: new THREE.BoxGeometry(0.2, 0.16, 0.24),
      torsoGeo: new THREE.BoxGeometry(0.46, 0.58, 0.26),
      beltGeo: new THREE.BoxGeometry(0.49, 0.09, 0.29),
      buckleGeo: new THREE.BoxGeometry(0.1, 0.09, 0.04),
      collarGeo: new THREE.BoxGeometry(0.32, 0.07, 0.28),
      sleeveGeo: new THREE.BoxGeometry(0.16, 0.34, 0.17),
      forearmGeo: new THREE.BoxGeometry(0.14, 0.26, 0.15),
      heldGeo: new THREE.BoxGeometry(0.24, 0.24, 0.24),
      toolHandleGeo: new THREE.BoxGeometry(0.055, 0.52, 0.055),
      toolHeadGeo: new THREE.BoxGeometry(0.16, 0.14, 0.12),
      headGeo: new THREE.BoxGeometry(0.36, 0.36, 0.36),
      eyeGeo: new THREE.BoxGeometry(0.055, 0.055, 0.02),
      hairTopGeo: new THREE.BoxGeometry(0.4, 0.12, 0.4),
      hairBackLongGeo: new THREE.BoxGeometry(0.39, 0.44, 0.1),
      hairBackBobGeo: new THREE.BoxGeometry(0.39, 0.3, 0.1),
      hairBackShortGeo: new THREE.BoxGeometry(0.39, 0.22, 0.1),
      bunGeo: new THREE.BoxGeometry(0.16, 0.16, 0.14),
      hitGeo: new THREE.BoxGeometry(0.85, 1.9, 0.85),
    };
  }
  return sharedRigGeos;
}

/**
 * Builds a composite 11-part voxel-inspired humanoid character rig grounded at y=0,
 * reflecting the inhabitant's distinct identity, clothing, hair style, and physical proportions.
 * Uses shared static BufferGeometries across all rigs for low mobile GPU memory footprint.
 */
export function createInhabitantRig(agent: Inhabitant, shadowsEnabled: boolean): InhabitantMeshRig {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  const geos = getSharedRigGeometries();

  const root = new THREE.Group();
  root.name = `inhabitant_${agent.id}`;

  const materials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: agent.appearance.skinHex,
      roughness: 0.72,
      metalness: 0.02,
    })
  );
  const hairMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: agent.appearance.hairHex,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  const tunicMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: agent.appearance.tunicHex,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const trouserMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: agent.appearance.trouserHex,
      roughness: 0.85,
      metalness: 0.03,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: agent.appearance.accentHex,
      roughness: 0.45,
      metalness: 0.28,
    })
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3a2b20',
      roughness: 0.62,
      metalness: 0.08,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b1d22',
      roughness: 0.25,
      metalness: 0.1,
    })
  );

  // Soft grounded contact shadow disc (offset +0.02 to prevent Z-fighting)
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.8,
    })
  );
  const contactShadow = new THREE.Mesh(geos.shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Crisp selection ring (hidden unless selected)
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f5b942',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  const selectionRing = new THREE.Mesh(geos.ringGeo, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.035;
  selectionRing.visible = false;
  root.add(selectionRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const buildLeg = (xOff: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.68, 0);
    const leg = new THREE.Mesh(geos.legGeo, trouserMat);
    leg.position.set(0, -0.27, 0);
    leg.castShadow = shadowsEnabled;
    leg.receiveShadow = shadowsEnabled;
    pivot.add(leg);

    const boot = new THREE.Mesh(geos.bootGeo, bootMat);
    boot.position.set(0, -0.60, 0.02);
    boot.castShadow = shadowsEnabled;
    pivot.add(boot);
    bodyGroup.add(pivot);
    return pivot;
  };

  const leftLegPivot = buildLeg(-0.115);
  const rightLegPivot = buildLeg(0.115);

  const torso = new THREE.Mesh(geos.torsoGeo, tunicMat);
  torso.position.set(0, 0.97, 0);
  torso.castShadow = shadowsEnabled;
  torso.receiveShadow = shadowsEnabled;
  bodyGroup.add(torso);

  const belt = new THREE.Mesh(geos.beltGeo, bootMat);
  belt.position.set(0, 0.74, 0);
  bodyGroup.add(belt);

  const buckle = new THREE.Mesh(geos.buckleGeo, accentMat);
  buckle.position.set(0, 0.74, 0.15);
  bodyGroup.add(buckle);

  const collar = new THREE.Mesh(geos.collarGeo, accentMat);
  collar.position.set(0, 1.24, 0);
  bodyGroup.add(collar);

  const buildArm = (xOff: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 1.2, 0);

    const sleeve = new THREE.Mesh(geos.sleeveGeo, tunicMat);
    sleeve.position.set(0, -0.15, 0);
    sleeve.castShadow = shadowsEnabled;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(geos.forearmGeo, skinMat);
    hand.position.set(0, -0.42, 0);
    hand.castShadow = shadowsEnabled;
    pivot.add(hand);

    bodyGroup.add(pivot);
    return pivot;
  };

  const leftArmPivot = buildArm(-0.31);
  const rightArmPivot = buildArm(0.31);

  const heldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a98153',
      roughness: 0.72,
      metalness: 0.1,
    })
  );
  const heldProp = new THREE.Mesh(geos.heldGeo, heldMat);
  heldProp.position.set(0, -0.56, 0.16);
  heldProp.visible = false;
  heldProp.castShadow = shadowsEnabled;
  rightArmPivot.add(heldProp);

  const heldToolGroup = new THREE.Group();
  heldToolGroup.position.set(0.02, -0.52, 0.14);
  heldToolGroup.visible = false;
  const toolHandleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#7a5430', roughness: 0.85, metalness: 0.05 })
  );
  const toolHandleMesh = new THREE.Mesh(geos.toolHandleGeo, toolHandleMat);
  toolHandleMesh.position.set(0, -0.05, 0.14);
  toolHandleMesh.rotation.x = Math.PI * 0.42;
  toolHandleMesh.castShadow = shadowsEnabled;
  heldToolGroup.add(toolHandleMesh);

  const toolHeadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.55, metalness: 0.25 })
  );
  const toolHeadMesh = new THREE.Mesh(geos.toolHeadGeo, toolHeadMat);
  toolHeadMesh.position.set(0, 0.02, 0.36);
  toolHeadMesh.castShadow = shadowsEnabled;
  heldToolGroup.add(toolHeadMesh);
  rightArmPivot.add(heldToolGroup);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.3, 0);
  bodyGroup.add(headGroup);

  const headMesh = new THREE.Mesh(geos.headGeo, skinMat);
  headMesh.position.set(0, 0.18, 0);
  headMesh.castShadow = shadowsEnabled;
  headMesh.receiveShadow = shadowsEnabled;
  headGroup.add(headMesh);

  const leftEye = new THREE.Mesh(geos.eyeGeo, eyeMat);
  leftEye.position.set(-0.085, 0.20, 0.182);
  headGroup.add(leftEye);
  const rightEye = new THREE.Mesh(geos.eyeGeo, eyeMat);
  rightEye.position.set(0.085, 0.20, 0.182);
  headGroup.add(rightEye);

  const hairTop = new THREE.Mesh(geos.hairTopGeo, hairMat);
  hairTop.position.set(0, 0.36, -0.01);
  hairTop.castShadow = shadowsEnabled;
  headGroup.add(hairTop);

  const hairBackGeo =
    agent.appearance.hairStyle === 'long'
      ? geos.hairBackLongGeo
      : agent.appearance.hairStyle === 'bob'
      ? geos.hairBackBobGeo
      : geos.hairBackShortGeo;
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(
    0,
    agent.appearance.hairStyle === 'long' ? 0.14 : agent.appearance.hairStyle === 'bob' ? 0.20 : 0.24,
    -0.17
  );
  headGroup.add(hairBack);

  if (agent.appearance.hairStyle === 'bun') {
    const bun = new THREE.Mesh(geos.bunGeo, hairMat);
    bun.position.set(0, 0.32, -0.24);
    headGroup.add(bun);
  }

  // Dedicated invisible raycast hitbox on layer 1 for effortless desktop + touch selection
  const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitProxy = new THREE.Mesh(geos.hitGeo, hitMat);
  hitProxy.position.set(0, 0.95, 0);
  hitProxy.userData.inhabitantId = agent.id;
  hitProxy.layers.enable(1);
  root.add(hitProxy);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    heldProp,
    heldMat,
    heldToolGroup,
    toolHandleMesh,
    toolHeadMesh,
    toolHeadMat,
    hairMat,
    selectionRing,
    hitProxy,
    dispose: () => {
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Updates 3D transform, physical proportions, held resource prop, and procedural limb animations.
 */
export function updateInhabitantRig(
  rig: InhabitantMeshRig,
  agent: Inhabitant,
  isSelected: boolean,
  dt: number,
  equippedTool?: ToolObject
): void {
  // Smoothly interpolate visual position to keep motion silky at any simulation speed
  const lerpAlpha = 1 - Math.exp(-16 * Math.min(0.1, dt));
  rig.root.position.x = THREE.MathUtils.lerp(rig.root.position.x, agent.x, lerpAlpha);
  rig.root.position.y = THREE.MathUtils.lerp(rig.root.position.y, agent.y, lerpAlpha);
  rig.root.position.z = THREE.MathUtils.lerp(rig.root.position.z, agent.z, lerpAlpha);

  // Shortest-angle yaw damping
  let diff = agent.yaw - rig.bodyGroup.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  rig.bodyGroup.rotation.y += diff * (1 - Math.exp(-12 * Math.min(0.1, dt)));

  // Hide deceased inhabitants so past generations don't clutter the terrain
  if (!agent.alive) {
    rig.root.visible = false;
    return;
  }
  rig.root.visible = true;

  // Reflect actual physical body height, life-stage build & 1x-5x biological development multiplier
  const bioSizeMult = Math.max(1.0, Math.min(5.0, agent.biologicalDevelopment?.sizeMultiplier ?? 1.0));
  const heightScale = Math.max(0.32, agent.body.heightM / 1.7);
  const baseWidthScale =
    agent.lifeStage === 'infant'
      ? 0.44
      : agent.lifeStage === 'child'
      ? 0.64
      : agent.lifeStage === 'adolescent'
      ? 0.82
      : 0.88 + Math.min(0.28, Math.max(0, (agent.body.bodyMassKg / Math.pow(bioSizeMult, 2.25) - 52) / 115));
  const massWidthScale = baseWidthScale * Math.pow(bioSizeMult, 0.92);
  rig.bodyGroup.scale.set(massWidthScale, heightScale, massWidthScale);

  // Keep raycast hitbox and selection ring proportional to physical stature (grounded at y = 0)
  rig.hitProxy.scale.set(massWidthScale, heightScale, massWidthScale);
  rig.hitProxy.position.y = 0.95 * heightScale;
  rig.selectionRing.scale.set(massWidthScale, massWidthScale, 1);

  if (agent.lifeStage === 'elder') {
    rig.hairMat.color.set('#c8ccd0');
  } else {
    rig.hairMat.color.set(agent.appearance.hairHex);
  }

  rig.selectionRing.visible = isSelected;

  // Held physical tool OR resource prop visibility & styling
  const hasTool = Boolean(equippedTool && !equippedTool.broken);
  if (hasTool && equippedTool) {
    rig.heldToolGroup.visible = true;
    rig.heldProp.visible = false;
    const t = equippedTool.type;
    if (t === 'clay_pot' || t === 'woven_basket') {
      rig.toolHandleMesh.visible = false;
      rig.toolHeadMesh.scale.set(1.35, 1.35, 1.35);
      rig.toolHeadMesh.position.set(0, -0.06, 0.16);
      rig.toolHeadMat.color.set(t === 'clay_pot' ? '#b86a43' : '#c2a66b');
    } else if (t === 'wooden_spear' || t === 'fishing_net') {
      rig.toolHandleMesh.visible = true;
      rig.toolHandleMesh.scale.set(0.85, 1.65, 0.85);
      rig.toolHeadMesh.scale.set(0.6, 0.6, 1.45);
      rig.toolHeadMesh.position.set(0, 0.08, 0.56);
      rig.toolHeadMat.color.set(t === 'fishing_net' ? '#a6946b' : '#b7b9bd');
    } else {
      rig.toolHandleMesh.visible = true;
      rig.toolHandleMesh.scale.set(1, 1, 1);
      rig.toolHeadMesh.scale.set(t === 'stone_hoe' ? 1.35 : 0.9, 1.0, 1.15);
      rig.toolHeadMesh.position.set(0, 0.03, 0.36);
      rig.toolHeadMat.color.set(t === 'copper_axe' ? '#c87d4b' : '#8f969e');
    }
  } else {
    rig.heldToolGroup.visible = false;
    if (agent.heldMaterialId !== null) {
      rig.heldProp.visible = true;
      rig.heldMat.color.set(getMaterial(agent.heldMaterialId).visual.hex);
    } else {
      rig.heldProp.visible = false;
    }
  }

  // Procedural posture & limb animation
  const p = agent.animPhase;
  rig.bodyGroup.position.y = 0;
  rig.bodyGroup.rotation.set(0, 0, 0);

  switch (agent.currentAction) {
    case 'MOVE': {
      const swing = Math.sin(p) * 0.65;
      rig.leftLegPivot.rotation.x = swing;
      rig.rightLegPivot.rotation.x = -swing;
      rig.leftArmPivot.rotation.x = -swing * 0.78;
      rig.rightArmPivot.rotation.x = agent.heldMaterialId || hasTool ? -0.58 : swing * 0.78;
      rig.bodyGroup.position.y = Math.abs(Math.sin(p)) * 0.06;
      rig.headGroup.rotation.y = Math.sin(p * 0.5) * 0.08;
      break;
    }
    case 'FELL_TREE':
    case 'SPLIT_FIREWOOD':
    case 'MINE': {
      // Distinct, readable overhead chopping cycle rather than the generic work pose.
      const strike = Math.max(0, Math.sin(p * 2.1));
      rig.rightArmPivot.rotation.x = -1.65 + strike * 1.25;
      rig.leftArmPivot.rotation.x = -1.25 + strike * 0.55;
      rig.leftLegPivot.rotation.x = -0.12;
      rig.rightLegPivot.rotation.x = 0.12;
      rig.bodyGroup.rotation.x = 0.12 + strike * 0.08;
      rig.bodyGroup.rotation.z = Math.sin(p * 1.05) * 0.07;
      rig.headGroup.rotation.y = 0;
      break;
    }
    case 'HARVEST':
    case 'CLEAR_SITE':
    case 'PLANT':
    case 'FARM_WORK': {
      // Low working posture makes crop tending and planting legible at a glance.
      const reach = Math.sin(p * 1.8);
      rig.rightArmPivot.rotation.x = -0.75 + reach * 0.3;
      rig.leftArmPivot.rotation.x = -0.62 - reach * 0.22;
      rig.leftLegPivot.rotation.x = -0.32;
      rig.rightLegPivot.rotation.x = 0.32;
      rig.bodyGroup.rotation.x = 0.32;
      rig.headGroup.rotation.x = 0.16;
      rig.headGroup.rotation.y = Math.sin(p * 0.7) * 0.08;
      break;
    }
    case 'BUILD':
    case 'BUILD_PROPERTY':
    case 'BUILD_ROAD':
    case 'TEND_HEARTH_ACTION':
    case 'CRAFT':
    case 'COOK': {
      const work = Math.sin(p * 2.4);
      rig.rightArmPivot.rotation.x = -0.95 + work * 0.48;
      rig.leftArmPivot.rotation.x = -0.5 + Math.cos(p * 2.4) * 0.22;
      rig.leftLegPivot.rotation.x = -0.15;
      rig.rightLegPivot.rotation.x = 0.15;
      rig.bodyGroup.rotation.x = 0.18;
      rig.headGroup.rotation.y = 0;
      break;
    }
    case 'FISH': {
      const cast = -0.95 + Math.sin(p * 1.4) * 0.28;
      rig.rightArmPivot.rotation.x = cast;
      rig.leftArmPivot.rotation.x = -0.42;
      rig.leftLegPivot.rotation.x = -0.08;
      rig.rightLegPivot.rotation.x = 0.08;
      rig.bodyGroup.rotation.x = 0.12;
      rig.headGroup.rotation.x = 0.16;
      break;
    }
    case 'COLLECT_BUNDLE':
    case 'PICKUP':
    case 'DEPOSIT':
    case 'WITHDRAW': {
      const reach = -0.85 + Math.sin(p * 2.2) * 0.25;
      rig.rightArmPivot.rotation.x = reach;
      rig.leftArmPivot.rotation.x = reach * 0.85;
      rig.leftLegPivot.rotation.x = -0.12;
      rig.rightLegPivot.rotation.x = 0.12;
      rig.bodyGroup.rotation.x = 0.22;
      rig.headGroup.rotation.x = 0.14;
      break;
    }
    case 'EAT':
    case 'DRINK': {
      const sip = -1.15 + Math.sin(p * 2.2) * 0.22;
      rig.rightArmPivot.rotation.x = sip;
      rig.leftArmPivot.rotation.x = -0.25;
      rig.leftLegPivot.rotation.x = 0;
      rig.rightLegPivot.rotation.x = 0;
      rig.headGroup.rotation.x = 0.12 + Math.sin(p * 2.2) * 0.08;
      break;
    }
    case 'REST': {
      rig.bodyGroup.position.y = -0.24 * heightScale;
      rig.leftLegPivot.rotation.x = -1.1;
      rig.rightLegPivot.rotation.x = -1.1;
      rig.leftArmPivot.rotation.x = -0.45;
      rig.rightArmPivot.rotation.x = -0.45;
      rig.headGroup.rotation.x = 0.18 + Math.sin(p * 0.5) * 0.05;
      break;
    }
    case 'ANIMAL_CARE': {
      const tend = Math.sin(p * 1.6);
      rig.rightArmPivot.rotation.x = -0.82 + tend * 0.18;
      rig.leftArmPivot.rotation.x = -0.68 - tend * 0.12;
      rig.leftLegPivot.rotation.x = -0.22;
      rig.rightLegPivot.rotation.x = 0.22;
      rig.bodyGroup.rotation.x = 0.28;
      rig.headGroup.rotation.x = 0.22;
      break;
    }
    case 'SOCIALIZE':
    case 'TRADE':
    case 'CARE':
    case 'STUDY_EXPERIMENT':
    case 'TEACH_PEER': {
      rig.leftLegPivot.rotation.x = 0;
      rig.rightLegPivot.rotation.x = 0;
      rig.rightArmPivot.rotation.x = -0.55 + Math.sin(p * 1.8) * 0.22;
      rig.leftArmPivot.rotation.x = -0.25 + Math.cos(p * 1.4) * 0.15;
      rig.headGroup.rotation.y = Math.sin(p * 0.9) * 0.18;
      break;
    }
    default: {
      rig.leftLegPivot.rotation.x = 0;
      rig.rightLegPivot.rotation.x = 0;
      rig.leftArmPivot.rotation.x = Math.sin(p * 0.6) * 0.08;
      rig.rightArmPivot.rotation.x = -Math.sin(p * 0.6) * 0.08;
      rig.headGroup.rotation.y = Math.sin(p * 0.45) * 0.25;
      rig.headGroup.rotation.x = 0;
      break;
    }
  }
}
