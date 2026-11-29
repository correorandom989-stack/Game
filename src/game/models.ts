import * as THREE from 'three';
import {
  ARENA_CORNER_RADIUS,
  AWAY_COLORS,
  BALL_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  HOME_COLORS,
  PITCH_HALF_L,
  PITCH_HALF_W,
  POST_RADIUS,
} from './constants';
import {
  getContrastTextColor,
  getTeamKitColors,
  type KitColors,
} from './squad';
import {
  createAdBoardTexture,
  createBallTexture,
  createContactShadowTexture,
  createJerseyNumberTexture,
  createNetTexture,
  createPitchTexture,
  createPlayerNameTexture,
} from './textures';
import type { LinesmanMeshes, PlayerMeshes, PlayerRole, RefereeMeshes, TeamId } from './types';

export interface StadiumAssets {
  stadiumGroup: THREE.Group;
  pitchMat: THREE.MeshStandardMaterial;
  leftNetMeshes: THREE.Mesh[];
  rightNetMeshes: THREE.Mesh[];
  cornerFlags: THREE.Mesh[];
  crowdMesh: THREE.InstancedMesh;
  disposables: Array<{ dispose: () => void }>;
}

const SKIN_TONES = [0xf2c6a0, 0xd99b72, 0x8d5524, 0xf5d0b5, 0xc68642];
const HAIR_TONES = [0x1c1917, 0x451a03, 0x92400e, 0xd97706, 0x0f172a];

export function createPlayerModel(
  team: TeamId,
  role: PlayerRole,
  number: number,
  name: string,
  shadowTex: THREE.CanvasTexture,
  kitColors?: KitColors,
): { meshes: PlayerMeshes; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];
  const palette = team === 'HOME' ? HOME_COLORS : AWAY_COLORS;
  const resolvedKit = kitColors ?? getTeamKitColors(undefined, team);
  const isGK = role === 'GK';
  const jerseyColor: number | string = isGK ? palette.gkPrimary : resolvedKit.primary;
  const accentColor: number | string = isGK ? palette.gkSecondary : resolvedKit.secondary;
  const sockColor: number | string = isGK ? palette.gkSecondary : resolvedKit.primary;
  const numberTextColor = isGK ? '#0f172a' : getContrastTextColor(resolvedKit.primary);
  const skinColor = SKIN_TONES[number % SKIN_TONES.length];
  const hairColor = HAIR_TONES[(number * 3) % HAIR_TONES.length];

  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Materials (varied roughness >= 0.25 between matte fabric and polished boots/ring)
  const jerseyTex = createJerseyNumberTexture(number, jerseyColor, numberTextColor, accentColor);
  disposables.push(jerseyTex);

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyColor,
    roughness: 0.78,
    metalness: 0.04,
  });
  const backBadgeMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    roughness: 0.75,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.72,
    metalness: 0.05,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: palette.shorts,
    roughness: 0.8,
    metalness: 0.04,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: sockColor,
    roughness: 0.78,
    metalness: 0.04,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.28,
    metalness: 0.25,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.85,
    metalness: 0.05,
  });
  disposables.push(jerseyMat, backBadgeMat, accentMat, shortsMat, sockMat, bootMat, skinMat, hairMat);

  // Helper to create articulated leg pivoted at hip (y = 0.82)
  const makeLeg = (zOffset: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(0, 0.82, zOffset);

    const thighGeo = new THREE.CylinderGeometry(0.145, 0.125, 0.36, 10);
    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    hip.add(thigh);

    const shinGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.34, 10);
    const shin = new THREE.Mesh(shinGeo, sockMat);
    shin.position.y = -0.52;
    shin.castShadow = true;
    hip.add(shin);

    // Sock cuff stripe band
    const bandGeo = new THREE.CylinderGeometry(0.114, 0.114, 0.06, 10);
    const band = new THREE.Mesh(bandGeo, accentMat);
    band.position.y = -0.37;
    hip.add(band);

    // Cleat/Boot (extends forward in +X local direction) with heel trim & sole studs
    const bootGeo = new THREE.BoxGeometry(0.36, 0.13, 0.19);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0.06, -0.74, 0);
    boot.castShadow = true;
    hip.add(boot);

    const toeTrimGeo = new THREE.BoxGeometry(0.14, 0.06, 0.195);
    const toeTrim = new THREE.Mesh(toeTrimGeo, accentMat);
    toeTrim.position.set(0.17, -0.76, 0);
    hip.add(toeTrim);

    disposables.push(thighGeo, shinGeo, bandGeo, bootGeo, toeTrimGeo);
    return hip;
  };

  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);
  bodyTilt.add(leftLeg, rightLeg);

  // Pelvis / shorts waist
  const pelvisGeo = new THREE.CylinderGeometry(0.30, 0.28, 0.22, 12);
  const pelvis = new THREE.Mesh(pelvisGeo, shortsMat);
  pelvis.position.y = 0.86;
  pelvis.castShadow = true;
  bodyTilt.add(pelvis);

  // Athletic tapered torso
  const torsoGeo = new THREE.CylinderGeometry(0.36, 0.29, 0.68, 12);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.y = 1.29;
  torso.castShadow = true;
  bodyTilt.add(torso);

  // Jersey chest/back number plate (flush slightly proud on back & chest)
  const chestPlateGeo = new THREE.BoxGeometry(0.58, 0.44, 0.48);
  const chestPlate = new THREE.Mesh(chestPlateGeo, [
    backBadgeMat, // +X front
    backBadgeMat, // -X back
    jerseyMat,
    jerseyMat,
    accentMat,
    accentMat,
  ]);
  chestPlate.position.y = 1.32;
  bodyTilt.add(chestPlate);

  // Shoulder collar trim
  const collarGeo = new THREE.TorusGeometry(0.16, 0.035, 8, 16);
  const collar = new THREE.Mesh(collarGeo, accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.64;
  bodyTilt.add(collar);

  // Captain's armband for #4 or #10
  if (number === 4 || number === 10) {
    const captainGeo = new THREE.CylinderGeometry(0.112, 0.105, 0.09, 8);
    const captainMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.22,
      roughness: 0.45,
    });
    const armband = new THREE.Mesh(captainGeo, captainMat);
    armband.position.set(0, 1.38, -0.43);
    bodyTilt.add(armband);
    disposables.push(captainGeo, captainMat);
  }

  // Articulated arms pivoted at shoulders (y = 1.54)
  const makeArm = (zOffset: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 1.54, zOffset);

    const sleeveGeo = new THREE.CylinderGeometry(0.11, 0.095, 0.24, 8);
    const sleeve = new THREE.Mesh(sleeveGeo, jerseyMat);
    sleeve.position.y = -0.10;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const forearmGeo = new THREE.CylinderGeometry(0.085, 0.07, 0.34, 8);
    const forearm = new THREE.Mesh(forearmGeo, isGK ? jerseyMat : skinMat);
    forearm.position.y = -0.36;
    forearm.castShadow = true;
    shoulder.add(forearm);

    const wristGeo = new THREE.CylinderGeometry(0.076, 0.074, 0.07, 8);
    const wrist = new THREE.Mesh(wristGeo, accentMat);
    wrist.position.y = -0.5;
    shoulder.add(wrist);

    const gloveMat = isGK ? accentMat : skinMat;
    const handGeo = new THREE.SphereGeometry(isGK ? 0.11 : 0.085, 8, 8);
    const hand = new THREE.Mesh(handGeo, gloveMat);
    hand.position.y = -0.56;
    shoulder.add(hand);

    disposables.push(sleeveGeo, forearmGeo, wristGeo, handGeo);
    return shoulder;
  };

  const leftArm = makeArm(-0.43);
  const rightArm = makeArm(0.43);
  bodyTilt.add(leftArm, rightArm);

  // Head group (neck + head + brow/nose + hair crown)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);

  const neckGeo = new THREE.CylinderGeometry(0.10, 0.11, 0.14, 10);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 0.06;
  headGroup.add(neck);

  const headGeo = new THREE.SphereGeometry(0.24, 14, 12);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.27;
  head.castShadow = true;
  headGroup.add(head);

  const noseGeo = new THREE.BoxGeometry(0.07, 0.08, 0.055);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0.22, 0.26, 0);
  headGroup.add(nose);

  const hairGeo = new THREE.SphereGeometry(0.252, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(-0.02, 0.29, 0);
  hair.rotation.z = 0.14;
  headGroup.add(hair);

  disposables.push(noseGeo);
  bodyTilt.add(headGroup);

  // Grounded contact shadow disc
  const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  root.add(shadow);

  // Active player indicator ring + aim arrow + shot charge arc
  const ringGeo = new THREE.RingGeometry(0.82, 1.04, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const activeRing = new THREE.Mesh(ringGeo, ringMat);
  activeRing.rotation.x = -Math.PI / 2;
  activeRing.position.y = 0.032;
  activeRing.visible = false;
  root.add(activeRing);

  // Aim direction triangle arrow
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0.45, 0);
  arrowShape.lineTo(-0.18, 0.26);
  arrowShape.lineTo(-0.06, 0);
  arrowShape.lineTo(-0.18, -0.26);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const aimArrow = new THREE.Mesh(arrowGeo, arrowMat);
  aimArrow.rotation.x = -Math.PI / 2;
  aimArrow.position.set(1.32, 0.036, 0);
  aimArrow.visible = false;
  root.add(aimArrow);

  // Shot charge ring arc
  const chargeGeo = new THREE.RingGeometry(1.08, 1.24, 32);
  const chargeMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const chargeArc = new THREE.Mesh(chargeGeo, chargeMat);
  chargeArc.rotation.x = -Math.PI / 2;
  chargeArc.position.y = 0.034;
  chargeArc.visible = false;
  root.add(chargeArc);

  // Floating Yellow Card indicator badge above head (visible when booked)
  const yellowBadgeGeo = new THREE.BoxGeometry(0.18, 0.25, 0.04);
  const yellowBadgeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const yellowMarker = new THREE.Mesh(yellowBadgeGeo, yellowBadgeMat);
  yellowMarker.position.set(-0.16, 2.4, 0);
  yellowMarker.visible = false;
  root.add(yellowMarker);

  // Floating Medical Cross indicator above head (visible when injured)
  const injuryMarker = new THREE.Group();
  injuryMarker.position.set(0.16, 2.42, 0);
  const crossMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const crossVGeo = new THREE.BoxGeometry(0.08, 0.24, 0.05);
  const crossHGeo = new THREE.BoxGeometry(0.24, 0.08, 0.05);
  const crossV = new THREE.Mesh(crossVGeo, crossMat);
  const crossH = new THREE.Mesh(crossHGeo, crossMat);
  injuryMarker.add(crossV, crossH);
  injuryMarker.visible = false;
  root.add(injuryMarker);

  // Floating overhead nameplate sprite (visible when active, carrying ball, or during celebrations)
  const nameTex = createPlayerNameTexture(number, name, team);
  const nameMat = new THREE.SpriteMaterial({
    map: nameTex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const nameSprite = new THREE.Sprite(nameMat);
  nameSprite.position.set(0, 2.74, 0);
  nameSprite.scale.set(2.35, 0.59, 1);
  nameSprite.visible = false;
  root.add(nameSprite);

  disposables.push(
    pelvisGeo,
    torsoGeo,
    chestPlateGeo,
    collarGeo,
    neckGeo,
    headGeo,
    hairGeo,
    shadowGeo,
    shadowMat,
    ringGeo,
    ringMat,
    arrowGeo,
    arrowMat,
    chargeGeo,
    chargeMat,
    yellowBadgeGeo,
    yellowBadgeMat,
    crossMat,
    crossVGeo,
    crossHGeo,
    nameTex,
    nameMat,
  );

  return {
    meshes: {
      root,
      bodyTilt,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      headGroup,
      activeRing,
      aimArrow,
      chargeArc,
      yellowMarker,
      injuryMarker,
      chestPlate,
      jerseyMat,
      accentMat,
      sockMat,
      nameSprite,
      shadow,
    },
    disposables,
  };
}

export function updatePlayerIdentityMeshes(
  meshes: PlayerMeshes,
  team: TeamId,
  role: PlayerRole,
  number: number,
  name: string,
  kitColors?: KitColors,
): void {
  const palette = team === 'HOME' ? HOME_COLORS : AWAY_COLORS;
  const resolvedKit = kitColors ?? getTeamKitColors(undefined, team);
  const isGK = role === 'GK';
  const jerseyColor: number | string = isGK ? palette.gkPrimary : resolvedKit.primary;
  const accentColor: number | string = isGK ? palette.gkSecondary : resolvedKit.secondary;
  const sockColor: number | string = isGK ? palette.gkSecondary : resolvedKit.primary;
  const numberTextColor = isGK ? '#0f172a' : getContrastTextColor(resolvedKit.primary);

  meshes.jerseyMat.color.set(jerseyColor);
  meshes.accentMat.color.set(accentColor);
  meshes.sockMat.color.set(sockColor);

  const mats = meshes.chestPlate.material as THREE.MeshStandardMaterial[];
  if (Array.isArray(mats) && mats[0]) {
    const oldJerseyTex = mats[0].map;
    const newJerseyTex = createJerseyNumberTexture(number, jerseyColor, numberTextColor, accentColor);
    mats[0].map = newJerseyTex;
    mats[0].needsUpdate = true;
    if (mats[1]) {
      mats[1].map = newJerseyTex;
      mats[1].needsUpdate = true;
    }
    oldJerseyTex?.dispose();
  }

  const spriteMat = meshes.nameSprite.material as THREE.SpriteMaterial;
  const oldNameTex = spriteMat.map;
  const newNameTex = createPlayerNameTexture(number, name, team);
  spriteMat.map = newNameTex;
  spriteMat.needsUpdate = true;
  oldNameTex?.dispose();
}

export function createRefereeModel(
  shadowTex: THREE.CanvasTexture,
): { meshes: RefereeMeshes; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];

  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xeab308, // Official high-visibility referee yellow
    roughness: 0.72,
    metalness: 0.05,
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.78,
    metalness: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe2b18c,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x292524,
    roughness: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.3,
    metalness: 0.25,
  });
  const yellowCardMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const redCardMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  disposables.push(shirtMat, blackMat, skinMat, hairMat, bootMat, yellowCardMat, redCardMat);

  const makeLeg = (zOffset: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(0, 0.82, zOffset);

    const thighGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.36, 10);
    const thigh = new THREE.Mesh(thighGeo, blackMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    hip.add(thigh);

    const shinGeo = new THREE.CylinderGeometry(0.105, 0.088, 0.34, 10);
    const shin = new THREE.Mesh(shinGeo, blackMat);
    shin.position.y = -0.52;
    shin.castShadow = true;
    hip.add(shin);

    const bootGeo = new THREE.BoxGeometry(0.35, 0.14, 0.18);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0.05, -0.75, 0);
    boot.castShadow = true;
    hip.add(boot);

    disposables.push(thighGeo, shinGeo, bootGeo);
    return hip;
  };

  const leftLeg = makeLeg(-0.17);
  const rightLeg = makeLeg(0.17);
  bodyTilt.add(leftLeg, rightLeg);

  const pelvisGeo = new THREE.CylinderGeometry(0.29, 0.27, 0.22, 12);
  const pelvis = new THREE.Mesh(pelvisGeo, blackMat);
  pelvis.position.y = 0.86;
  pelvis.castShadow = true;
  bodyTilt.add(pelvis);

  const torsoGeo = new THREE.CylinderGeometry(0.35, 0.28, 0.68, 12);
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 1.29;
  torso.castShadow = true;
  bodyTilt.add(torso);

  // Black collar & breast pockets
  const collarGeo = new THREE.TorusGeometry(0.16, 0.035, 8, 16);
  const collar = new THREE.Mesh(collarGeo, blackMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.64;
  bodyTilt.add(collar);

  const pocketGeo = new THREE.BoxGeometry(0.62, 0.18, 0.18);
  const pocket = new THREE.Mesh(pocketGeo, blackMat);
  pocket.position.set(0.05, 1.38, 0.16);
  bodyTilt.add(pocket);

  const makeArm = (zOffset: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 1.54, zOffset);

    const sleeveGeo = new THREE.CylinderGeometry(0.105, 0.09, 0.24, 8);
    const sleeve = new THREE.Mesh(sleeveGeo, shirtMat);
    sleeve.position.y = -0.10;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const forearmGeo = new THREE.CylinderGeometry(0.08, 0.068, 0.34, 8);
    const forearm = new THREE.Mesh(forearmGeo, skinMat);
    forearm.position.y = -0.36;
    forearm.castShadow = true;
    shoulder.add(forearm);

    const handGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.55;
    shoulder.add(hand);

    disposables.push(sleeveGeo, forearmGeo, handGeo);
    return shoulder;
  };

  const leftArm = makeArm(-0.42);
  const rightArm = makeArm(0.42);
  bodyTilt.add(leftArm, rightArm);

  // Cards attached to right hand (visible when arm raised)
  const cardGeo = new THREE.BoxGeometry(0.05, 0.38, 0.27);
  const yellowCard = new THREE.Mesh(cardGeo, yellowCardMat);
  yellowCard.position.set(0.06, -0.74, 0);
  yellowCard.visible = false;
  rightArm.add(yellowCard);

  const redCard = new THREE.Mesh(cardGeo, redCardMat);
  redCard.position.set(0.06, -0.74, 0);
  redCard.visible = false;
  rightArm.add(redCard);

  // Head
  const headGeo = new THREE.SphereGeometry(0.23, 14, 12);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 1.93, 0);
  head.castShadow = true;
  bodyTilt.add(head);

  const hairGeo = new THREE.SphereGeometry(0.242, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(-0.02, 1.95, 0);
  hair.rotation.z = 0.14;
  bodyTilt.add(hair);

  const shadowGeo = new THREE.PlaneGeometry(1.65, 1.65);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.68,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  root.add(shadow);

  disposables.push(
    pelvisGeo,
    torsoGeo,
    collarGeo,
    pocketGeo,
    cardGeo,
    headGeo,
    hairGeo,
    shadowGeo,
    shadowMat,
  );

  return {
    meshes: {
      root,
      bodyTilt,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      yellowCard,
      redCard,
      shadow,
    },
    disposables,
  };
}

export function createLinesmanModel(
  shadowTex: THREE.CanvasTexture,
): { meshes: LinesmanMeshes; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();

  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.75 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd99b72, roughness: 0.65 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.2,
    roughness: 0.6,
  });
  disposables.push(shirtMat, blackMat, skinMat, flagMat);

  const makeLeg = (zOffset: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(0, 0.8, zOffset);
    const legGeo = new THREE.CylinderGeometry(0.12, 0.09, 0.72, 8);
    const leg = new THREE.Mesh(legGeo, blackMat);
    leg.position.y = -0.36;
    leg.castShadow = true;
    hip.add(leg);
    disposables.push(legGeo);
    return hip;
  };
  const leftLeg = makeLeg(-0.16);
  const rightLeg = makeLeg(0.16);
  root.add(leftLeg, rightLeg);

  const torsoGeo = new THREE.CylinderGeometry(0.32, 0.27, 0.74, 10);
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 1.24;
  torso.castShadow = true;
  root.add(torso);

  const headGeo = new THREE.SphereGeometry(0.22, 12, 10);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.85;
  head.castShadow = true;
  root.add(head);

  const rightArm = new THREE.Group();
  rightArm.position.set(0, 1.5, 0.38);
  const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.5, 8);
  const arm = new THREE.Mesh(armGeo, shirtMat);
  arm.position.y = -0.24;
  rightArm.add(arm);

  const stickGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.58, 6);
  const stick = new THREE.Mesh(stickGeo, blackMat);
  stick.rotation.z = Math.PI / 2;
  stick.position.set(0.24, -0.46, 0);
  rightArm.add(stick);

  const clothGeo = new THREE.BoxGeometry(0.28, 0.22, 0.03);
  const cloth = new THREE.Mesh(clothGeo, flagMat);
  cloth.position.set(0.42, -0.36, 0);
  rightArm.add(cloth);
  root.add(rightArm);

  const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.022;
  root.add(shadow);

  disposables.push(torsoGeo, headGeo, armGeo, stickGeo, clothGeo, shadowGeo, shadowMat);

  return {
    meshes: { root, leftLeg, rightLeg, rightArm, shadow },
    disposables,
  };
}

export function createBallModel(
  maxAnisotropy: number,
  shadowTex: THREE.CanvasTexture,
): { mesh: THREE.Mesh; shadow: THREE.Mesh; disposables: Array<{ dispose: () => void }> } {
  const ballTex = createBallTexture(maxAnisotropy);
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 32, 24);
  const ballMat = new THREE.MeshPhysicalMaterial({
    map: ballTex,
    roughness: 0.3,
    metalness: 0.04,
    clearcoat: 0.38,
    clearcoatRoughness: 0.24,
  });
  const mesh = new THREE.Mesh(ballGeo, ballMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(0, BALL_RADIUS, 0);

  const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.025, 0);

  return {
    mesh,
    shadow,
    disposables: [ballTex, ballGeo, ballMat, shadowGeo, shadowMat],
  };
}

export function createStadiumEnvironment(scene: THREE.Scene, maxAnisotropy: number): StadiumAssets {
  const disposables: Array<{ dispose: () => void }> = [];
  const stadiumGroup = new THREE.Group();

  // 1. Extended outer stadium ground plane (no void edges)
  const outerGroundGeo = new THREE.PlaneGeometry(340, 340);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: 0x0d1b26,
    roughness: 0.94,
    metalness: 0.02,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  stadiumGroup.add(outerGround);
  disposables.push(outerGroundGeo, outerGroundMat);

  // 2. Main Pitch Turf with procedural chalk markings
  const pitchTex = createPitchTexture(maxAnisotropy);
  // Margin matches createPitchTexture (~140/2048 and 100/1024)
  const pitchTotalW = (PITCH_HALF_L * 2) / (1 - (280 / 2048));
  const pitchTotalD = (PITCH_HALF_W * 2) / (1 - (200 / 1024));
  const pitchGeo = new THREE.PlaneGeometry(pitchTotalW, pitchTotalD);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0;
  pitchMesh.receiveShadow = true;
  stadiumGroup.add(pitchMesh);
  disposables.push(pitchTex, pitchGeo, pitchMat);

  // 3. Rounded-Corner Stadium Perimeter LED Boards matching exact collision boundary
  const adTex = createAdBoardTexture(maxAnisotropy);
  const boardMat = new THREE.MeshStandardMaterial({
    map: adTex,
    roughness: 0.45,
    metalness: 0.15,
    emissive: 0x0f172a,
    emissiveIntensity: 0.25,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.7,
  });
  disposables.push(adTex, boardMat, darkMetalMat);

  const wallH = 1.05;
  const wallT = 0.45;
  const straightX = (PITCH_HALF_L - ARENA_CORNER_RADIUS) * 2;
  const straightZ = (PITCH_HALF_W - ARENA_CORNER_RADIUS) * 2;

  // North & South sideline boards
  [-1, 1].forEach((side) => {
    const geo = new THREE.BoxGeometry(straightX, wallH, wallT);
    const board = new THREE.Mesh(geo, boardMat);
    board.position.set(0, wallH / 2, side * (PITCH_HALF_W + wallT / 2));
    board.castShadow = true;
    board.receiveShadow = true;
    stadiumGroup.add(board);
    disposables.push(geo);
  });

  // Left & Right endline boards (split around goal mouth)
  const endSegLen = PITCH_HALF_W - ARENA_CORNER_RADIUS - GOAL_HALF_W;
  const endSegCenterZ = GOAL_HALF_W + endSegLen / 2;
  [-1, 1].forEach((sideX) => {
    [-1, 1].forEach((sideZ) => {
      const geo = new THREE.BoxGeometry(wallT, wallH, endSegLen);
      const board = new THREE.Mesh(geo, boardMat);
      board.position.set(sideX * (PITCH_HALF_L + wallT / 2), wallH / 2, sideZ * endSegCenterZ);
      board.castShadow = true;
      board.receiveShadow = true;
      stadiumGroup.add(board);
      disposables.push(geo);
    });
  });

  // 4 Rounded Corner Arcs for perimeter wall (matches ARENA_CORNER_RADIUS collision!)
  const cornerArcGeo = new THREE.CylinderGeometry(
    ARENA_CORNER_RADIUS + wallT,
    ARENA_CORNER_RADIUS + wallT,
    wallH,
    18,
    1,
    true,
    0,
    Math.PI / 2,
  );
  // Inner face needs DoubleSide so arc is visible from inside the pitch
  const cornerMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  disposables.push(cornerArcGeo, cornerMat);

  const cornerCenters = [
    { x: PITCH_HALF_L - ARENA_CORNER_RADIUS, z: PITCH_HALF_W - ARENA_CORNER_RADIUS, rotY: 0 },
    { x: PITCH_HALF_L - ARENA_CORNER_RADIUS, z: -(PITCH_HALF_W - ARENA_CORNER_RADIUS), rotY: Math.PI * 0.5 },
    { x: -(PITCH_HALF_L - ARENA_CORNER_RADIUS), z: -(PITCH_HALF_W - ARENA_CORNER_RADIUS), rotY: Math.PI },
    { x: -(PITCH_HALF_L - ARENA_CORNER_RADIUS), z: PITCH_HALF_W - ARENA_CORNER_RADIUS, rotY: Math.PI * 1.5 },
  ];
  cornerCenters.forEach((c) => {
    const arc = new THREE.Mesh(cornerArcGeo, cornerMat);
    arc.position.set(c.x, wallH / 2, c.z);
    arc.rotation.y = c.rotY;
    stadiumGroup.add(arc);
  });

  // 4. Goals (Left at -PITCH_HALF_L, Right at +PITCH_HALF_L)
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.65,
  });
  const netTex = createNetTexture();
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.9,
  });
  disposables.push(postMat, netTex, netMat);

  const buildGoal = (side: -1 | 1): THREE.Mesh[] => {
    const goalGroup = new THREE.Group();
    goalGroup.position.set(side * PITCH_HALF_L, 0, 0);
    if (side === -1) goalGroup.rotation.y = Math.PI; // local +X extends behind goal

    const postGeo = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS, GOAL_HEIGHT, 14);
    const crossbarGeo = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS, GOAL_HALF_W * 2, 14);
    const jointGeo = new THREE.SphereGeometry(POST_RADIUS * 1.05, 12, 10);
    const backFrameGeo = new THREE.CylinderGeometry(0.08, 0.08, GOAL_DEPTH, 10);
    const backBarGeo = new THREE.CylinderGeometry(0.08, 0.08, GOAL_HALF_W * 2, 10);
    const backPostGeo = new THREE.CylinderGeometry(0.08, 0.08, GOAL_HEIGHT, 10);

    // Front posts & crossbar
    [-1, 1].forEach((sz) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(0, GOAL_HEIGHT / 2, sz * GOAL_HALF_W);
      post.castShadow = true;
      goalGroup.add(post);

      const joint = new THREE.Mesh(jointGeo, postMat);
      joint.position.set(0, GOAL_HEIGHT, sz * GOAL_HALF_W);
      goalGroup.add(joint);

      // Ground & top side support bars
      const gBar = new THREE.Mesh(backFrameGeo, postMat);
      gBar.rotation.z = Math.PI / 2;
      gBar.position.set(GOAL_DEPTH / 2, 0.08, sz * GOAL_HALF_W);
      goalGroup.add(gBar);

      const tBar = new THREE.Mesh(backFrameGeo, postMat);
      tBar.rotation.z = Math.PI / 2;
      tBar.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT, sz * GOAL_HALF_W);
      goalGroup.add(tBar);

      const bPost = new THREE.Mesh(backPostGeo, postMat);
      bPost.position.set(GOAL_DEPTH, GOAL_HEIGHT / 2, sz * GOAL_HALF_W);
      goalGroup.add(bPost);
    });

    const crossbar = new THREE.Mesh(crossbarGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(0, GOAL_HEIGHT, 0);
    crossbar.castShadow = true;
    goalGroup.add(crossbar);

    const backGroundBar = new THREE.Mesh(backBarGeo, postMat);
    backGroundBar.rotation.x = Math.PI / 2;
    backGroundBar.position.set(GOAL_DEPTH, 0.08, 0);
    goalGroup.add(backGroundBar);

    const backTopBar = new THREE.Mesh(backBarGeo, postMat);
    backTopBar.rotation.x = Math.PI / 2;
    backTopBar.position.set(GOAL_DEPTH, GOAL_HEIGHT, 0);
    goalGroup.add(backTopBar);

    // Diagonal tension stanchions behind the goal for authentic stadium look
    const strutLen = Math.hypot(GOAL_DEPTH + 1.0, GOAL_HEIGHT);
    const strutGeo = new THREE.CylinderGeometry(0.055, 0.055, strutLen, 8);
    [-1, 1].forEach((sz) => {
      const strut = new THREE.Mesh(strutGeo, postMat);
      strut.position.set(GOAL_DEPTH * 0.68, GOAL_HEIGHT * 0.5, sz * (GOAL_HALF_W + 0.15));
      strut.rotation.z = Math.atan2(GOAL_DEPTH + 0.8, GOAL_HEIGHT);
      goalGroup.add(strut);
    });
    disposables.push(strutGeo);

    // Net panels (back, top, left side, right side)
    const backNetGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_HEIGHT);
    const backNet = new THREE.Mesh(backNetGeo, netMat);
    backNet.rotation.y = Math.PI / 2;
    backNet.position.set(GOAL_DEPTH, GOAL_HEIGHT / 2, 0);
    goalGroup.add(backNet);

    const topNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HALF_W * 2);
    const topNet = new THREE.Mesh(topNetGeo, netMat);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT, 0);
    goalGroup.add(topNet);

    const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT);
    const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
    sideNetL.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT / 2, -GOAL_HALF_W);
    goalGroup.add(sideNetL);

    const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
    sideNetR.position.set(GOAL_DEPTH / 2, GOAL_HEIGHT / 2, GOAL_HALF_W);
    goalGroup.add(sideNetR);

    disposables.push(
      postGeo,
      crossbarGeo,
      jointGeo,
      backFrameGeo,
      backBarGeo,
      backPostGeo,
      backNetGeo,
      topNetGeo,
      sideNetGeo,
    );

    stadiumGroup.add(goalGroup);
    return [backNet, topNet, sideNetL, sideNetR];
  };

  const leftNetMeshes = buildGoal(-1);
  const rightNetMeshes = buildGoal(1);

  // 5. Corner Flags
  const cornerFlags: THREE.Mesh[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.65, 8);
  const flagGeo = new THREE.ConeGeometry(0.28, 0.55, 3);
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });
  disposables.push(poleGeo, flagGeo, flagMat);

  [
    [-PITCH_HALF_L + 0.5, -PITCH_HALF_W + 0.5],
    [PITCH_HALF_L - 0.5, -PITCH_HALF_W + 0.5],
    [-PITCH_HALF_L + 0.5, PITCH_HALF_W - 0.5],
    [PITCH_HALF_L - 0.5, PITCH_HALF_W - 0.5],
  ].forEach(([fx, fz]) => {
    const pole = new THREE.Mesh(poleGeo, postMat);
    pole.position.set(fx, 0.825, fz);
    stadiumGroup.add(pole);

    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.rotation.z = -Math.PI / 2;
    flag.position.set(fx + 0.25, 1.48, fz);
    stadiumGroup.add(flag);
    cornerFlags.push(flag);
  });

  // 5b. Team Dugouts / Technical Benches & Center Tunnel (North Touchline)
  const benchFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.68 });
  const benchGlassMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0.2,
  });
  const dugoutBaseGeo = new THREE.BoxGeometry(7.2, 0.24, 2.0);
  const dugoutBackGeo = new THREE.BoxGeometry(7.2, 2.25, 0.12);
  const dugoutRoofGeo = new THREE.BoxGeometry(7.3, 0.1, 2.2);
  const seatGeo = new THREE.BoxGeometry(0.62, 0.45, 0.55);
  const homeSeatMat = new THREE.MeshStandardMaterial({ color: HOME_COLORS.primary, roughness: 0.6 });
  const awaySeatMat = new THREE.MeshStandardMaterial({ color: AWAY_COLORS.primary, roughness: 0.6 });
  disposables.push(
    benchFrameMat,
    benchGlassMat,
    dugoutBaseGeo,
    dugoutBackGeo,
    dugoutRoofGeo,
    seatGeo,
    homeSeatMat,
    awaySeatMat,
  );

  [-11.5, 11.5].forEach((dx, idx) => {
    const bench = new THREE.Group();
    bench.position.set(dx, 0, -(PITCH_HALF_W + 2.45));

    const base = new THREE.Mesh(dugoutBaseGeo, benchFrameMat);
    base.position.y = 0.12;
    bench.add(base);

    const back = new THREE.Mesh(dugoutBackGeo, benchGlassMat);
    back.position.set(0, 1.24, -0.92);
    bench.add(back);

    const roof = new THREE.Mesh(dugoutRoofGeo, benchGlassMat);
    roof.position.set(0, 2.38, 0.05);
    roof.rotation.x = 0.12;
    bench.add(roof);

    const seatMat = idx === 0 ? homeSeatMat : awaySeatMat;
    for (let s = -2.4; s <= 2.4; s += 1.2) {
      const seat = new THREE.Mesh(seatGeo, seatMat);
      seat.position.set(s, 0.45, -0.2);
      bench.add(seat);
    }
    stadiumGroup.add(bench);
  });

  // Tunnel entrance at midfield north sideline
  const tunnelGeo = new THREE.BoxGeometry(5.2, 3.1, 3.8);
  const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x090f19, roughness: 0.9 });
  const tunnel = new THREE.Mesh(tunnelGeo, tunnelMat);
  tunnel.position.set(0, 1.55, -(PITCH_HALF_W + 3.6));
  stadiumGroup.add(tunnel);
  disposables.push(tunnelGeo, tunnelMat);

  // 6. Tiered Stadium Grandstands, Structural Roof Trusses & Crowd (InstancedMesh)
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.12,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.55,
  });
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  disposables.push(standMat, roofMat, fasciaMat);

  const crowdPositions: Array<{ x: number; y: number; z: number; color: number }> = [];
  const crowdColors = [0x1d6ff2, 0xe11d48, 0xf8fafc, 0xfacc15, 0x38bdf8, 0x94a3b8];

  // North & South grandstands (North = -Z always fully visible; South = +Z low-profile behind broadcast camera so it never blocks camera!)
  const standNorthGeo = new THREE.BoxGeometry(PITCH_HALF_L * 2 + 18, 9, 14);
  const standNorth = new THREE.Mesh(standNorthGeo, standMat);
  standNorth.position.set(0, 4.5, -(PITCH_HALF_W + 13.5));
  standNorth.receiveShadow = true;
  stadiumGroup.add(standNorth);

  const roofNorthGeo = new THREE.BoxGeometry(PITCH_HALF_L * 2 + 20, 0.7, 15);
  const roofNorth = new THREE.Mesh(roofNorthGeo, roofMat);
  roofNorth.position.set(0, 12.2, -(PITCH_HALF_W + 14.2));
  roofNorth.rotation.x = 0.14;
  stadiumGroup.add(roofNorth);

  // Glowing stadium LED fascia strip along north stand front
  const fasciaGeo = new THREE.BoxGeometry(PITCH_HALF_L * 2 + 18, 0.42, 0.3);
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.set(0, 2.35, -(PITCH_HALF_W + 6.4));
  stadiumGroup.add(fascia);

  // Roof support steel trusses
  const trussGeo = new THREE.BoxGeometry(0.55, 4.2, 0.65);
  for (let tx = -PITCH_HALF_L - 4; tx <= PITCH_HALF_L + 4; tx += 14) {
    const truss = new THREE.Mesh(trussGeo, darkMetalMat);
    truss.position.set(tx, 10.2, -(PITCH_HALF_W + 19.6));
    stadiumGroup.add(truss);
  }
  disposables.push(fasciaGeo, trussGeo);

  // Low South terrace behind broadcast camera
  const standSouthGeo = new THREE.BoxGeometry(PITCH_HALF_L * 2 + 18, 3.2, 10);
  const standSouth = new THREE.Mesh(standSouthGeo, standMat);
  standSouth.position.set(0, 1.6, PITCH_HALF_W + 12);
  stadiumGroup.add(standSouth);

  // East & West stands behind goals
  const standEndGeo = new THREE.BoxGeometry(12, 7.5, PITCH_HALF_W * 2 + 8);
  [-1, 1].forEach((sideX) => {
    const endStand = new THREE.Mesh(standEndGeo, standMat);
    endStand.position.set(sideX * (PITCH_HALF_L + 13.5), 3.75, 0);
    endStand.receiveShadow = true;
    stadiumGroup.add(endStand);
  });

  disposables.push(standNorthGeo, roofNorthGeo, standSouthGeo, standEndGeo);

  // Populate instanced spectators along North, West, and East stands
  for (let row = 0; row < 4; row++) {
    const y = 3.2 + row * 1.85;
    const zNorth = -(PITCH_HALF_W + 8.5 + row * 2.2);
    for (let x = -PITCH_HALF_L - 4; x <= PITCH_HALF_L + 4; x += 2.3) {
      crowdPositions.push({
        x: x + (Math.random() - 0.5) * 0.4,
        y,
        z: zNorth,
        color: crowdColors[Math.floor(Math.random() * crowdColors.length)],
      });
    }
  }
  [-1, 1].forEach((sideX) => {
    for (let row = 0; row < 3; row++) {
      const y = 2.8 + row * 1.8;
      const x = sideX * (PITCH_HALF_L + 9.2 + row * 2.1);
      for (let z = -PITCH_HALF_W + 2; z <= PITCH_HALF_W - 2; z += 2.4) {
        crowdPositions.push({
          x,
          y,
          z: z + (Math.random() - 0.5) * 0.4,
          color: crowdColors[Math.floor(Math.random() * crowdColors.length)],
        });
      }
    }
  });

  const specGeo = new THREE.CylinderGeometry(0.28, 0.34, 1.1, 7);
  const specMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05 });
  const crowdMesh = new THREE.InstancedMesh(specGeo, specMat, crowdPositions.length);
  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();
  crowdPositions.forEach((p, idx) => {
    const s = 0.88 + Math.random() * 0.24;
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(idx, dummy.matrix);
    cColor.setHex(p.color);
    crowdMesh.setColorAt(idx, cColor);
  });
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  stadiumGroup.add(crowdMesh);
  disposables.push(specGeo, specMat);

  // 7. Four Corner Floodlight Towers
  const towerPoleGeo = new THREE.CylinderGeometry(0.45, 0.72, 26, 8);
  const lampHeadGeo = new THREE.BoxGeometry(4.4, 2.2, 0.8);
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  disposables.push(towerPoleGeo, lampHeadGeo, lampGlowMat);

  [
    [-PITCH_HALF_L - 12, -PITCH_HALF_W - 12],
    [PITCH_HALF_L + 12, -PITCH_HALF_W - 12],
    [-PITCH_HALF_L - 12, PITCH_HALF_W + 12],
    [PITCH_HALF_L + 12, PITCH_HALF_W + 12],
  ].forEach(([tx, tz]) => {
    const pole = new THREE.Mesh(towerPoleGeo, darkMetalMat);
    pole.position.set(tx, 13, tz);
    stadiumGroup.add(pole);

    const head = new THREE.Mesh(lampHeadGeo, lampGlowMat);
    head.position.set(tx, 26, tz);
    head.lookAt(0, 0, 0);
    stadiumGroup.add(head);
  });

  // Unused variable guard check: straightZ used conceptually
  void straightZ;

  scene.add(stadiumGroup);
  return {
    stadiumGroup,
    pitchMat,
    leftNetMeshes,
    rightNetMeshes,
    cornerFlags,
    crowdMesh,
    disposables,
  };
}
