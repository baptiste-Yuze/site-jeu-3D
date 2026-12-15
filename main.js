import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { creerWendigo } from './wendigo.js';
import { creerMenu } from './menu.js';
import { meilleurScore } from './classement.js';
import { crierWendigo, reveillerSon } from './cri.js';

const canvas = document.querySelector('#scene');

// Lit une couleur définie dans style.css, par exemple couleur('--accent').
const couleur = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();

// Pour qui a demandé moins de mouvement : ni secousse, ni flottement, ni pulsation.
// La course et les infos (distance, lanterne) restent : on retire le superflu.
const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const scene = new THREE.Scene();
// Le fond est un dôme de ciel (plus bas) ; le brouillard a la couleur de l'horizon.
scene.fog = new THREE.Fog(0x1a2612, 9, 60);

// Taille initiale : on lit depuis le parent, pas le canvas (qui mesure 0×0 avant que
// Three.js n'écrive ses attributs width/height).
const conteneur = canvas.parentElement;
const W0 = conteneur.clientWidth  || 800;
const H0 = conteneur.clientHeight || 400;

const camera = new THREE.PerspectiveCamera(50, W0 / H0, 0.1, 300);
// Caméra reculée : le joueur et le Wendigo sont plus loin, à gauche de l'écran,
// et on voit bien ce qui arrive en face.
// DEZOOM recule la caméra tout droit dans l'axe où elle regarde : la vue s'élargit
// sans changer l'angle. 1 = vue serrée, plus grand = plus loin.
const DEZOOM = 1.2;
// Si l'écran est un peu étroit, on recule encore, dans le même axe, pour toujours
// voir le Wendigo derrière et les obstacles devant.
const LARGEUR_MIN = 15;   // largeur de piste visible au minimum, en unités
const PLACE_DERRIERE = 5; // dont cette place derrière le joueur, pour le Wendigo
let CAM_X, CAM_Y, CAM_Z;
let distanceJoueur;        // distance caméra ↔ joueur, pour régler le brouillard
let orientationCamera;     // pour revenir droit après un tremblement

// Téléphone tenu debout : de côté, tout serait minuscule. On passe derrière l'épaule
// du Wendigo, en trois quarts : la piste monte dans l'écran et on voit loin devant.
let enPortrait = false;
const PORTRAIT_TOUR     = THREE.MathUtils.degToRad(64);  // 0 = vue de côté, 90 = pile derrière
const PORTRAIT_PLONGEE  = THREE.MathUtils.degToRad(24);  // plus grand = vue de plus haut
const PORTRAIT_DISTANCE = 20;

function cadrer(largeur, hauteurEcran) {
  camera.aspect = largeur / hauteurEcran;
  camera.updateProjectionMatrix();
  enPortrait = camera.aspect < 0.85;
  // L'obscurité se referme autour du joueur, qui n'est pas au même endroit de l'écran
  conteneur.style.setProperty('--joueur', enPortrait ? '43% 63%' : '32% 62%');
  if (enPortrait) cadrerDebout();
  else            cadrerDeCote();
  orientationCamera = camera.quaternion.clone();
}

function cadrerDebout() {
  distanceJoueur = PORTRAIT_DISTANCE * Math.max(1, 0.46 / camera.aspect);  // écran très fin : on recule
  const auSol = Math.cos(PORTRAIT_PLONGEE) * distanceJoueur;
  CAM_X = -Math.cos(PORTRAIT_TOUR) * auSol;
  CAM_Y = 1.5 + Math.sin(PORTRAIT_PLONGEE) * distanceJoueur;
  CAM_Z = 1.5 - Math.sin(PORTRAIT_TOUR) * auSol;
  camera.position.set(CAM_X, CAM_Y, CAM_Z);
  camera.lookAt(0, 1.5, 1.5);
}

function cadrerDeCote() {
  // Moitié de la largeur visible au niveau du joueur, sans recul supplémentaire
  const demiVue = Math.hypot(10, 1.9) * DEZOOM * Math.tan(THREE.MathUtils.degToRad(25)) * camera.aspect;
  const recul = DEZOOM * Math.max(1, LARGEUR_MIN / 2 / demiVue);
  CAM_X = -10 * recul;
  CAM_Y = 1.4 + 1.9 * recul;
  CAM_Z = Math.min(4.6, Math.max(demiVue, LARGEUR_MIN / 2) - PLACE_DERRIERE);
  camera.position.set(CAM_X, CAM_Y, CAM_Z);
  camera.lookAt(0, 1.4, CAM_Z);
  distanceJoueur = -CAM_X;
}
cadrer(W0, H0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// Un téléphone a un écran très dense mais une petite carte graphique : on calcule
// un peu moins de pixels pour que le jeu reste fluide.
const TACTILE = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, TACTILE ? 1.5 : 2));
renderer.setSize(W0, H0, false);

// Redimensionnement quand la vitrine change de taille : fenêtre redimensionnée,
// téléphone tourné, passage en plein écran.
new ResizeObserver(() => {
  const w = conteneur.clientWidth, h = conteneur.clientHeight;
  if (!w || !h) return;
  cadrer(w, h);
  renderer.setSize(w, h, false);
  renderer.render(scene, camera);
}).observe(conteneur);

// ─── Lumières ────────────────────────────────────────────────────────────────
const ambiante = new THREE.AmbientLight(0xffffff, 0.8);
scene.add(ambiante);
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(-8, 6, 0);
scene.add(dirLight);

// ─── Ciel ─────────────────────────────────────────────────────────────────────
// Dôme de ciel en dégradé : brume verdâtre à l'horizon → nuit noire en haut,
// avec une lueur rouge autour de la lune.
const POS_LUNE = new THREE.Vector3(95, 21, 30);

const ciel = new THREE.Mesh(
  new THREE.SphereGeometry(130, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      eclat:    { value: 1 },
      horizon:  { value: new THREE.Color(0x1f2e16) },
      zenith:   { value: new THREE.Color(0x020503) },
      lueur:    { value: new THREE.Color(0x5a1406) },
      dirLune:  { value: POS_LUNE.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 horizon, zenith, lueur, dirLune;
      uniform float eclat;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 c = mix(horizon, zenith, pow(h, 0.45));
        float l = max(dot(vDir, dirLune), 0.0);
        c += lueur * pow(l, 12.0) * 0.9 + lueur * pow(l, 3.0) * 0.25;
        gl_FragColor = vec4(c * eclat, 1.0);
      }`,
  }),
);
ciel.renderOrder = -10;
scene.add(ciel);

// Petite fonction : fabrique une texture à partir d'un dessin sur <canvas>.
function textureCanvas(taille, dessin) {
  const c = document.createElement('canvas');
  c.width = c.height = taille;
  dessin(c.getContext('2d'), taille);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Lune de sang, avec ses cratères
const texLune = textureCanvas(256, (ctx, n) => {
  const g = ctx.createRadialGradient(n * 0.4, n * 0.38, n * 0.05, n / 2, n / 2, n / 2);
  g.addColorStop(0, '#e2734a');
  g.addColorStop(0.7, '#a8361a');
  g.addColorStop(1, '#5a1406');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i < 26; i++) {
    const r = 4 + Math.random() * 22;
    ctx.fillStyle = `rgba(70, 12, 4, ${0.15 + Math.random() * 0.25})`;
    ctx.beginPath();
    ctx.arc(Math.random() * n, Math.random() * n, r, 0, Math.PI * 2);
    ctx.fill();
  }
});
const lune = new THREE.Mesh(
  new THREE.CircleGeometry(7, 40),
  new THREE.MeshBasicMaterial({ map: texLune, fog: false }),
);
lune.position.copy(POS_LUNE);
lune.lookAt(0, 0, 0);
scene.add(lune);

// Halo diffus autour de la lune (un sprite qui fait toujours face à la caméra)
const texHalo = textureCanvas(128, (ctx, n) => {
  const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(255,90,40,0.55)');
  g.addColorStop(0.35, 'rgba(160,30,10,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
});
const haloLune = new THREE.Sprite(new THREE.SpriteMaterial({
  map: texHalo, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
}));
haloLune.scale.setScalar(48);
haloLune.position.copy(POS_LUNE).multiplyScalar(0.98);
scene.add(haloLune);

// Lueur rouge de la lune sur la scène
const lumLune = new THREE.DirectionalLight(0x8b2a10, 0.6);
lumLune.position.copy(POS_LUNE);
scene.add(lumLune);

// Étoiles (seulement dans le haut du ciel)
const geoEtoiles = new THREE.BufferGeometry();
const NB_ETOILES = 420;
const posEtoiles = new Float32Array(NB_ETOILES * 3);
for (let i = 0; i < NB_ETOILES; i++) {
  const theta = Math.random() * Math.PI * 2;
  const phi   = Math.random() * Math.PI * 0.42;
  const r     = 120;
  posEtoiles[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
  posEtoiles[i * 3 + 1] = r * Math.cos(phi);
  posEtoiles[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
}
geoEtoiles.setAttribute('position', new THREE.BufferAttribute(posEtoiles, 3));
scene.add(new THREE.Points(
  geoEtoiles,
  new THREE.PointsMaterial({ color: 0xc8ddb0, size: 1.5, sizeAttenuation: false, fog: false }),
));

// ─── Montagnes au loin ───────────────────────────────────────────────────────
// Une silhouette dentelée, posée face à la caméra, tout au fond.
function crete(distanceX, hauteurMax, couleurCrete, graine) {
  const forme = new THREE.Shape();
  forme.moveTo(-160, -10);
  for (let z = -160; z <= 160; z += 8) {
    const h = hauteurMax * (0.45 + 0.3 * Math.sin(z * 0.045 + graine) + 0.25 * Math.sin(z * 0.13 + graine * 2));
    forme.lineTo(z, h);
  }
  forme.lineTo(160, -10);
  const m = new THREE.Mesh(
    new THREE.ShapeGeometry(forme),
    new THREE.MeshBasicMaterial({ color: couleurCrete, fog: false }),
  );
  m.rotation.y = -Math.PI / 2;  // le plan XY devient le plan ZY, face à la caméra
  m.position.set(distanceX, -1, 0);
  scene.add(m);
}
crete(85, 16, 0x0d160b, 1.3);
crete(70, 10, 0x0a1209, 4.1);

// ─── Couloirs ─────────────────────────────────────────────────────────────────
// La position de chaque couloir sur l'axe X.
const COULOIRS = [-1.8, 0, 1.8];

// ─── Sol ─────────────────────────────────────────────────────────────────────
// De l'herbe partout, et un chemin de terre par couloir. Les dessins se répètent
// tous les MOTIF unités : il suffit de décaler la texture pour faire défiler le sol.
const MOTIF = 8;
const LARGEUR_CHEMIN = 1.45;   // les couloirs sont espacés de 1,8 : il reste de l'herbe entre eux
const LONGUEUR_SOL = 240;
const texturesSol = [];        // celles que la boucle fait défiler

function textureSol(dessin) {
  const t = textureCanvas(512, dessin);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();   // net même vu de très biais
  texturesSol.push(t);
  return t;
}

// Dessine une tache ; si elle dépasse en haut ou en bas, on la redessine de l'autre
// côté, pour que le motif se répète sans couture.
function tache(ctx, n, x, y, rx, ry, teinte) {
  ctx.fillStyle = teinte;
  for (const decalage of [-n, 0, n]) {
    ctx.beginPath();
    ctx.ellipse(x, y + decalage, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

const texHerbe = textureSol((ctx, n) => {
  ctx.fillStyle = '#e6e6e6';   // en gris : la couleur vient du matériau
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i < 1400; i++) {
    const clair = Math.random() < 0.5;
    tache(ctx, n, Math.random() * n, Math.random() * n, 1 + Math.random() * 2, 3 + Math.random() * 6,
      clair ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.25)');
  }
});
texHerbe.repeat.set(LONGUEUR_SOL / MOTIF, LONGUEUR_SOL / MOTIF);

const sol = new THREE.Mesh(
  new THREE.PlaneGeometry(LONGUEUR_SOL, LONGUEUR_SOL),
  new THREE.MeshStandardMaterial({ color: couleur('--decor'), map: texHerbe, roughness: 1 }),
);
sol.rotation.x = -Math.PI / 2;
sol.position.set(0, -1.01, 0);
scene.add(sol);

// La terre : bords irréguliers (le reste du dessin est transparent), ornières et cailloux
const texTerre = textureSol((ctx, n) => {
  const bord = (y, phase) => n * (0.06
    + 0.022 * Math.sin((y / n) * Math.PI * 2 * 3 + phase)
    + 0.014 * Math.sin((y / n) * Math.PI * 2 * 7 + phase * 2));
  ctx.beginPath();
  for (let y = 0; y <= n; y += 4) ctx.lineTo(bord(y, 0), y);
  for (let y = n; y >= 0; y -= 4) ctx.lineTo(n - bord(y, 2), y);
  ctx.closePath();
  ctx.fillStyle = '#6b4a2b';
  ctx.fill();
  ctx.globalCompositeOperation = 'source-atop';   // la suite ne déborde pas de la terre

  // Bords plus sombres : le chemin a l'air creusé
  const g = ctx.createLinearGradient(0, 0, n, 0);
  g.addColorStop(0, 'rgba(25,14,5,0.85)');
  g.addColorStop(0.22, 'rgba(25,14,5,0)');
  g.addColorStop(0.78, 'rgba(25,14,5,0)');
  g.addColorStop(1, 'rgba(25,14,5,0.85)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);

  for (let i = 0; i < 260; i++) {
    tache(ctx, n, Math.random() * n, Math.random() * n, 8 + Math.random() * 26, 4 + Math.random() * 9,
      Math.random() < 0.5 ? 'rgba(140,100,60,0.16)' : 'rgba(35,20,8,0.18)');
  }
  for (let i = 0; i < 70; i++) {                  // cailloux, avec leur ombre
    const x = n * (0.12 + Math.random() * 0.76), y = Math.random() * n, r = 3 + Math.random() * 6;
    tache(ctx, n, x + 2, y + 1, r, r * 0.4, 'rgba(20,12,5,0.6)');
    tache(ctx, n, x, y, r, r * 0.35, 'rgba(165,140,110,0.75)');
  }
});
texTerre.repeat.set(1, LONGUEUR_SOL / MOTIF);

const matTerre = new THREE.MeshStandardMaterial({
  map: texTerre, transparent: true, depthWrite: false, roughness: 1,
});
for (const x of COULOIRS) {
  const chemin = new THREE.Mesh(new THREE.PlaneGeometry(LARGEUR_CHEMIN, LONGUEUR_SOL), matTerre);
  chemin.rotation.x = -Math.PI / 2;
  chemin.position.set(x, -1, 0);
  chemin.renderOrder = -1;   // dessiné avant les ombres et la brume
  scene.add(chemin);
}

// ─── Forêt dense ──────────────────────────────────────────────────────────────
// Un vrai mur d'arbres derrière les chemins : des rangées serrées et décalées, des
// buissons au pied pour boucher le bas, et un fond noir derrière. On ne voit pas à travers.
// Chaque rangée est un motif de PERIODE unités répété : on peut la faire glisser
// en boucle sans que ça se voie. Tous les arbres d'une rangée sont dessinés d'un
// seul coup (InstancedMesh), donc ça reste léger.
const PERIODE = 30;
const rangees = [];

// Un sapin de hauteur 1 : un tronc et cinq étages de branches, soudés en une géométrie
const geoSapin = (() => {
  const morceaux = [new THREE.CylinderGeometry(0.02, 0.035, 0.4, 5).translate(0, 0.2, 0)];
  for (const [bas, haut, rayon] of [
    [0.07, 0.40, 0.25], [0.22, 0.55, 0.215], [0.38, 0.70, 0.175], [0.54, 0.85, 0.13], [0.70, 1, 0.085],
  ]) {
    const etage = new THREE.ConeGeometry(rayon, haut - bas, 8);
    etage.rotateY(bas * 9);
    etage.translate(0, (bas + haut) / 2, 0);
    morceaux.push(etage);
  }
  return mergeGeometries(morceaux);
})();
const geoBuisson = new THREE.IcosahedronGeometry(1, 1);

function rangeeForet(geo, x, couleurBase, nombre, taille, largeur) {
  const REPETITIONS = 5;
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshLambertMaterial({ flatShading: true }),
    nombre * REPETITIONS,
  );
  const m = new THREE.Matrix4();
  const axeY = new THREE.Vector3(0, 1, 0);
  const pas = PERIODE / nombre;
  for (let i = 0; i < nombre; i++) {
    // Espacement régulier + un peu de hasard : jamais de trou, jamais d'alignement
    const z = (i + (Math.random() - 0.5) * 0.7) * pas;
    const dx = (Math.random() - 0.5) * 0.8;
    const h = taille * (0.8 + Math.random() * 0.45);
    const rot = new THREE.Quaternion().setFromAxisAngle(axeY, Math.random() * 6);
    const teinte = new THREE.Color(couleurBase).multiplyScalar(0.75 + Math.random() * 0.5);
    for (let r = 0; r < REPETITIONS; r++) {
      const k = i * REPETITIONS + r;
      m.compose(
        new THREE.Vector3(x + dx, -1, z + (r - 1) * PERIODE),
        rot,
        new THREE.Vector3(h * largeur, h, h * largeur),
      );
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, teinte);
    }
  }
  scene.add(mesh);
  rangees.push(mesh);
}
//          forme       x     couleur   nombre taille largeur
rangeeForet(geoBuisson, 4.7,  0x14300f, 34,    0.55,  1.2);
rangeeForet(geoSapin,   5.6,  0x16351a, 20,    4.4,   1.05);
rangeeForet(geoBuisson, 6.4,  0x102a0d, 30,    0.9,   1.1);
rangeeForet(geoSapin,   7.0,  0x132e16, 24,    5.2,   1);
rangeeForet(geoSapin,   8.6,  0x102813, 26,    5.8,   1);
rangeeForet(geoSapin,   10.4, 0x0d2210, 26,    6.4,   1);
rangeeForet(geoSapin,   12.6, 0x0b1c0d, 26,    7,     1);

// Le fond noir : bouche les derniers interstices
const fondForet = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 5),
  new THREE.MeshBasicMaterial({ color: 0x040804, fog: false }),
);
fondForet.rotation.y = -Math.PI / 2;
fondForet.position.set(14, 1.4, 0);
scene.add(fondForet);

// ─── Brume ────────────────────────────────────────────────────────────────────
// De grandes nappes transparentes qui flottent entre les rangées d'arbres.
const texBrume = textureCanvas(256, (ctx, n) => {
  const g = ctx.createLinearGradient(0, 0, 0, n);
  g.addColorStop(0, 'rgba(150,180,140,0)');
  g.addColorStop(0.6, 'rgba(150,180,140,0.35)');
  g.addColorStop(1, 'rgba(150,180,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
});
const nappes = [];
for (const [x, y, h, op] of [[6.2, -0.5, 1.8, 0.22], [9.5, 0.2, 3, 0.25]]) {
  const nappe = new THREE.Mesh(
    new THREE.PlaneGeometry(160, h),
    new THREE.MeshBasicMaterial({ map: texBrume, transparent: true, opacity: op, depthWrite: false, fog: false }),
  );
  nappe.rotation.y = -Math.PI / 2;
  nappe.position.set(x, y, 0);
  nappe.userData.y = y;
  nappe.userData.opacite = op;
  scene.add(nappe);
  nappes.push(nappe);
}

// ─── Personnage : humain articulé ─────────────────────────────────────────────
const personnage = new THREE.Group();
scene.add(personnage);

const matPeau = new THREE.MeshStandardMaterial({ color: 0xc8956c });
const matVet  = new THREE.MeshStandardMaterial({ color: couleur('--accent') });
const matPant = new THREE.MeshStandardMaterial({ color: 0x1a2a10 });

const matCheveux = new THREE.MeshStandardMaterial({ color: 0x2a1608, roughness: 1 });
const matNoir    = new THREE.MeshBasicMaterial({ color: 0x0a0a0a });
const matCuir    = new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.8 });
const matEcharpe = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.9 });

// Tête
const tete = new THREE.Group();
tete.position.y = 0.6;
personnage.add(tete);
tete.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), matPeau));

// Cheveux : calotte un peu plus grosse que la tête, décalée vers l'arrière
const cheveux = new THREE.Mesh(
  new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  matCheveux,
);
cheveux.position.set(0, 0.015, -0.02);
cheveux.rotation.x = -0.35;
tete.add(cheveux);

// Yeux et nez (le personnage regarde vers +Z)
for (const x of [-0.055, 0.055]) {
  const oeil = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), matNoir);
  oeil.position.set(x, 0.02, 0.135);
  tete.add(oeil);
}
const nez = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), matPeau);
nez.position.set(0, -0.02, 0.15);
tete.add(nez);

// Cou
const cou = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 6), matPeau);
cou.position.y = 0.45;
personnage.add(cou);

// Torse
const torse = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.42, 8), matVet);
torse.position.y = 0.21;
personnage.add(torse);

// Ceinture
const ceinture = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.04, 8), matCuir);
ceinture.position.y = 0.02;
personnage.add(ceinture);

// Écharpe : un anneau autour du cou + un pan qui flotte derrière
const echarpe = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 6, 12), matEcharpe);
echarpe.rotation.x = Math.PI / 2;
echarpe.position.y = 0.42;
personnage.add(echarpe);
const panEcharpe = new THREE.Group();
panEcharpe.position.set(0.04, 0.42, -0.08);
const pan = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.3), matEcharpe);
pan.position.z = -0.15;
panEcharpe.add(pan);
personnage.add(panEcharpe);

// Sac à dos
const sac = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.1), matCuir);
sac.position.set(0, 0.24, -0.16);
personnage.add(sac);
const rabat = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.08, 0.11), matPant);
rabat.position.set(0, 0.34, -0.16);
personnage.add(rabat);

// Crée un membre articulé (deux segments : haut + bas séparé par un coude/genou).
// px,py : position du pivot supérieur (épaule ou hanche).
// l1 : longueur du segment supérieur.  l2 : longueur du segment inférieur.
// bout : 'main' ou 'botte' → ajoute une main ou une chaussure au bout du membre.
// Renvoie { haut, bas } pour animer chaque pivot indépendamment.
function membreArticule(px, py, l1, l2, mat1, mat2, bout) {
  const haut = new THREE.Group();
  haut.position.set(px, py, 0);

  const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, l1, 6), mat1);
  seg1.position.y = -l1 / 2;
  haut.add(seg1);

  const bas = new THREE.Group();
  bas.position.y = -l1;

  const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, l2, 6), mat2);
  seg2.position.y = -l2 / 2;
  bas.add(seg2);

  // Articulation (épaule / hanche) arrondie
  haut.add(new THREE.Mesh(new THREE.SphereGeometry(0.058, 6, 5), mat1));

  if (bout === 'main') {
    const main = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), matPeau);
    main.position.y = -l2;
    bas.add(main);
  } else if (bout === 'botte') {
    const botte = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.16), matCuir);
    botte.position.set(0, -l2 - 0.01, 0.035);
    bas.add(botte);
  }

  haut.add(bas);
  personnage.add(haut);
  return { haut, bas };
}

const brasG  = membreArticule(-0.18, 0.37, 0.22, 0.20, matVet, matPeau, 'main');
const brasD  = membreArticule( 0.18, 0.37, 0.22, 0.20, matVet, matPeau, 'main');
const jambeG = membreArticule(-0.09, 0.00, 0.22, 0.22, matPant, matPant, 'botte');
const jambeD = membreArticule( 0.09, 0.00, 0.22, 0.22, matPant, matPant, 'botte');

// Pose neutre : bras gauche légèrement fléchi, bras droit pendant (tient la lanterne)
brasG.bas.rotation.x  = -0.25;
brasD.haut.rotation.x = -1.5;
brasD.bas.rotation.x  = -0.5;

// ─── Lanterne ────────────────────────────────────────────────────────────────
// Principe : y=0 dans l'espace local de la lanterne = point de prise en main.
// L'anse a son apex en y=0. Tout le reste pend vers y négatif.
// La contre-rotation dans la boucle maintient la lanterne verticale (gravité simulée).
const lanterne = new THREE.Group();

const matCage   = new THREE.MeshStandardMaterial({ color: 0x2a2010, metalness: 0.85, roughness: 0.25 });
const matVitre  = new THREE.MeshStandardMaterial({ color: 0xbbee55, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
const matFlamme = new THREE.MeshStandardMaterial({ color: 0xeeff99, emissive: 0x88cc22, emissiveIntensity: 3 });

const lH = 0.28;    // hauteur du corps cylindrique
const lR = 0.10;    // rayon du corps
const anseR = 0.065; // rayon de l'anse

// Anse en demi-cercle (arc = π).
// Sans rotation : apex à y=+anseR, pieds à y=0 et x=±anseR.
// En plaçant à y=-anseR : apex à y=0 (point de grip), pieds à y=-anseR.
const anse = new THREE.Mesh(
  new THREE.TorusGeometry(anseR, 0.014, 6, 18, Math.PI),
  matCage
);
anse.position.y = -anseR;   // apex à y=0
lanterne.add(anse);

// Cône de transition anse → corps
const toit = new THREE.Mesh(
  new THREE.CylinderGeometry(0.015, lR + 0.015, 0.075, 6),
  matCage
);
toit.position.y = -anseR - 0.0375;   // ≈ -0.1025
lanterne.add(toit);

// Couronne haute (rebord du corps)
const rebordH = new THREE.Mesh(
  new THREE.CylinderGeometry(lR + 0.018, lR + 0.018, 0.018, 8),
  matCage
);
rebordH.position.y = -anseR - 0.075 - 0.009;  // ≈ -0.149
lanterne.add(rebordH);

const corpsY = -anseR - 0.075 - 0.018 - lH / 2;  // centre du corps ≈ -0.298

// 6 barreaux verticaux
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, lH, 5), matCage);
  bar.position.set(Math.cos(a) * lR, corpsY, Math.sin(a) * lR);
  lanterne.add(bar);
}

// Vitre cylindrique transparente
const vitre = new THREE.Mesh(new THREE.CylinderGeometry(lR, lR, lH, 8), matVitre);
vitre.position.y = corpsY;
lanterne.add(vitre);

// Luciole / flamme intérieure
const flamme = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), matFlamme);
flamme.position.y = corpsY;
lanterne.add(flamme);

// Lucioles prisonnières qui virevoltent dans la lanterne
const luciolesLanterne = [];
for (let i = 0; i < 10; i++) {
  // Chaque luciole a son propre matériau : elle peut clignoter quand elle s'éteint
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.013, 5, 4), matFlamme.clone());
  l.userData.decalage = i * 1.7;
  lanterne.add(l);
  luciolesLanterne.push(l);
}

// Halo lumineux autour du verre
const haloLanterne = new THREE.Mesh(
  new THREE.SphereGeometry(0.22, 12, 8),
  new THREE.MeshBasicMaterial({ color: 0xaadd44, transparent: true, opacity: 0.08, depthWrite: false }),
);
haloLanterne.position.y = corpsY;
lanterne.add(haloLanterne);

// Couronne basse
const rebordB = new THREE.Mesh(
  new THREE.CylinderGeometry(lR + 0.018, lR * 0.85, 0.022, 8),
  matCage
);
rebordB.position.y = corpsY - lH / 2 - 0.011;
lanterne.add(rebordB);

// Lumière ponctuelle
const lumLanterne = new THREE.PointLight(0x99dd33, 3, 5);
lumLanterne.position.y = corpsY;
lanterne.add(lumLanterne);

// y=0 de la lanterne = apex de l'anse = main du personnage (y=-0.20 dans brasD.bas)
lanterne.position.y = -0.20;
brasD.bas.add(lanterne);

// Le numéro du couloir visé : 0 à gauche, 1 au milieu, 2 à droite.
let couloir = 1;

// ─── Clavier ──────────────────────────────────────────────────────────────────
let dashTemp = -1;
let dashDir  =  1;
let hauteur          = 0;
let vitesseVerticale = 0;

function dasherGauche() {
  if (couloir > 0) { couloir--; dashTemp = 0; dashDir = -1; }
}
function dasherDroite() {
  if (couloir < COULOIRS.length - 1) { couloir++; dashTemp = 0; dashDir = 1; }
}

function sauter() {
  if (hauteur === 0) vitesseVerticale = 7;
}

// Gauche et droite telles qu'on les voit à l'écran. Téléphone debout, on regarde
// la piste presque de derrière : les couloirs sont dans l'autre sens.
function allerAGauche() {
  if (enPortrait) dasherDroite(); else dasherGauche();
}
function allerADroite() {
  if (enPortrait) dasherGauche(); else dasherDroite();
}

const TOUCHES_JEU = ['ArrowUp', 'ArrowDown', ' ', 'z', 's'];

window.addEventListener('keydown', (evenement) => {
  // Échap ou P : met en pause / reprend
  if ((evenement.key === 'Escape' || evenement.key === 'p') && etat !== 'fin' && visible) {
    if (etat === 'jeu')       mettreEnPause();
    else if (!menu.retour())  demarrer();   // d'abord quitter le sous-écran ouvert
    return;
  }
  if (!visible) return;
  // Hors partie, seule Entrée compte : elle lance la course. On ne bloque rien d'autre,
  // pour que le reste de la page (Tab, défilement…) continue de marcher.
  if (etat !== 'jeu') {
    // Sur un bouton, un lien ou un champ, Entrée garde son rôle habituel
    const surUnBouton = evenement.target.closest?.('button, a, input');
    if (evenement.key === 'Enter' && !evenement.repeat && !surUnBouton) demarrer();
    return;
  }
  if (!TOUCHES_JEU.includes(evenement.key)) return;
  evenement.preventDefault();
  if (evenement.repeat) return;
  // Haut : vers le couloir du fond. Bas : vers le couloir le plus proche de nous.
  if (evenement.key === 'ArrowUp'   || evenement.key === 'z') dasherDroite();
  if (evenement.key === 'ArrowDown' || evenement.key === 's') dasherGauche();
  if (evenement.key === ' ') sauter();
});

// ─── Souris et doigt ──────────────────────────────────────────────────────────
// À la souris : clic à gauche ou à droite pour changer de couloir.
// Au doigt : glisser pour changer de couloir, toucher pour sauter. Glisser vers le
// haut va toujours vers le couloir du fond, le plus loin de la caméra.
const GLISSE_MIN = 24;   // en pixels : en dessous, c'est un simple toucher
let doigt = null;        // le doigt posé : { id, x, y }

canvas.addEventListener('pointerdown', (evenement) => {
  if (etat !== 'jeu') return;
  if (evenement.pointerType === 'touch') {
    doigt = { id: evenement.pointerId, x: evenement.clientX, y: evenement.clientY };
    return;
  }
  const zone = canvas.getBoundingClientRect();
  const aGauche = evenement.clientX < zone.left + zone.width / 2;
  if (aGauche) allerAGauche();
  else          allerADroite();
});

canvas.addEventListener('pointermove', (evenement) => {
  if (etat !== 'jeu' || evenement.pointerId !== doigt?.id) return;
  const dx = evenement.clientX - doigt.x;
  const dy = evenement.clientY - doigt.y;
  if (Math.hypot(dx, dy) < GLISSE_MIN) return;
  doigt = null;          // un seul couloir par geste
  if (Math.abs(dx) > Math.abs(dy)) {
    if (dx < 0) allerAGauche(); else allerADroite();
  } else {
    if (dy < 0) dasherDroite(); else dasherGauche();
  }
});

canvas.addEventListener('pointerup', (evenement) => {
  if (evenement.pointerId !== doigt?.id) return;
  doigt = null;
  if (etat === 'jeu') sauter();   // le doigt n'a pas glissé : c'est un toucher
});
canvas.addEventListener('pointercancel', () => { doigt = null; });

// Les téléphones gardent le son coupé tant qu'on n'a pas touché la page
window.addEventListener('pointerup', reveillerSon);
window.addEventListener('keydown', reveillerSon);

// ─── Objets à ramasser ───────────────────────────────────────────────────────
const objets = [];

function snapZ(z) {
  const offset = distance % 1.8;
  return Math.round((z + offset - 0.9) / 1.8) * 1.8 + 0.9 - offset;
}

// Un emplacement convient si le joueur a toujours une solution :
//  - jamais plus de 2 obstacles dans 6 unités → il reste au moins un couloir libre ;
//  - 9 unités entre deux obstacles du même couloir → le temps de retomber d'un saut ;
//  - pas de luciole collée à un obstacle.
function placeLibre(objet, x, z) {
  let voisins = 0;
  for (const autre of objets) {
    if (autre === objet) continue;
    const dz = Math.abs(autre.position.z - z);
    const memeCouloir = autre.position.x === x;
    if (objet.userData.type === 'luciole' || autre.userData.type === 'luciole') {
      if (memeCouloir && dz < 2.2) return false;
    } else {
      if (memeCouloir && dz < 9) return false;
      if (dz < 6) voisins++;
    }
  }
  return voisins <= 1;
}

// Les lucioles se font plus rares quand la course accélère : on règle le temps
// (en secondes) entre deux lucioles. Une luciole éclaire DUREE_LUCIOLE secondes.
const PAUSE_LUCIOLE_DEBUT = 2;
const PAUSE_LUCIOLE_FIN   = 5;
const VITESSE_LUCIOLES_RARES = 25;   // vitesse où on atteint PAUSE_LUCIOLE_FIN (~2 min)

function ecartLucioles() {
  const k = Math.min(1, (vitesseBase - 7) / (VITESSE_LUCIOLES_RARES - 7));
  const pause = PAUSE_LUCIOLE_DEBUT + (PAUSE_LUCIOLE_FIN - PAUSE_LUCIOLE_DEBUT) * k;
  return pause * vitesseBase;        // temps × vitesse = distance
}

function replacer(objet, zMin = 60, zMax = 100) {
  // En course, une luciole se place toujours après la plus lointaine : elles sont
  // régulières, donc jamais un long trou sans lumière par malchance.
  if (objet.userData.type === 'luciole' && zMin === 60) {
    let derniere = 0;
    for (const o of objets) {
      if (o !== objet && o.userData.type === 'luciole') derniere = Math.max(derniere, o.position.z);
    }
    const ecartL = ecartLucioles();
    zMin = Math.max(60, derniere + ecartL * 0.75);
    zMax = Math.max(zMin + 2, derniere + ecartL * 1.25);
  }
  // On tire au hasard jusqu'à trouver une place ; si c'est plein, on cherche plus loin.
  let x, z;
  do {
    x = COULOIRS[Math.floor(Math.random() * COULOIRS.length)];
    z = snapZ(zMin + Math.random() * (zMax - zMin));
    zMax += 1;
  } while (!placeLibre(objet, x, z));
  objet.position.x = x;
  objet.position.z = z;
}

function creerObjet(type) {
  const matBois   = new THREE.MeshStandardMaterial({ color: 0x3d1a08, flatShading: true });
  const matPierre = new THREE.MeshStandardMaterial({ color: 0x4a4535, flatShading: true });
  const matMousseObj = new THREE.MeshStandardMaterial({ color: 0x2f5a1a, flatShading: true });

  let objet;

  if (type === 'luciole') {
    // Une luciole : petit corps sombre, abdomen lumineux, deux ailes qui battent
    objet = new THREE.Group();
    const corpsL = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 6, 5),
      new THREE.MeshStandardMaterial({ color: 0x1a1a10 }),
    );
    corpsL.scale.set(1, 1, 1.6);
    corpsL.position.z = 0.04;
    objet.add(corpsL);
    objet.add(new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xaadd44, emissive: 0xaadd44, emissiveIntensity: 6, fog: false }),
    ));
    objet.add(new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xaadd44, transparent: true, opacity: 0.12, depthWrite: false }),
    ));
    const matAile = new THREE.MeshBasicMaterial({
      color: 0xddeedd, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
    });
    const ailes = [];
    for (const cote of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(cote * 0.02, 0.03, 0.05);
      const aile = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), matAile);
      aile.rotation.x = -Math.PI / 2;
      aile.position.x = cote * 0.06;
      pivot.add(aile);
      pivot.userData.cote = cote;
      objet.add(pivot);
      ailes.push(pivot);
    }
    objet.userData.ailes = ailes;
    objet.userData.phase = Math.random() * 10;
    objet.add(new THREE.PointLight(0xaadd44, 2, 3));
    objet.position.y = 0.3;

  } else if (type === 'tronc') {
    // Tronc couché en travers du couloir : écorce, bouts sciés avec cernes, mousse, branches
    objet = new THREE.Group();
    const bois = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.6, 9), matBois);
    bois.rotation.z = Math.PI / 2;
    objet.add(bois);
    const matCoeur  = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, flatShading: true });
    const matCernes = new THREE.MeshStandardMaterial({ color: 0x5a3415, flatShading: true });
    for (const [x, r] of [[-0.801, 0.24], [0.801, 0.28]]) {
      const bout = new THREE.Mesh(new THREE.CircleGeometry(r * 0.92, 9), matCoeur);
      bout.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2;
      bout.position.x = x;
      objet.add(bout);
      for (const k of [0.35, 0.65]) {
        const cerne = new THREE.Mesh(new THREE.RingGeometry(r * k, r * k + 0.015, 12), matCernes);
        cerne.rotation.y = bout.rotation.y;
        cerne.position.x = x * 1.002;
        objet.add(cerne);
      }
    }
    // Plaques de mousse sur le dessus
    for (let i = 0; i < 3; i++) {
      const mousse = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), matMousseObj);
      mousse.scale.set(1.4, 0.35, 1);
      mousse.position.set(-0.5 + i * 0.45 + Math.random() * 0.1, 0.22, (Math.random() - 0.5) * 0.1);
      objet.add(mousse);
    }
    // Moignons de branches
    for (const [x, rz] of [[-0.3, 0.5], [0.35, -0.7]]) {
      const branche = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.35, 5), matBois);
      branche.position.set(x, 0.3, 0.05);
      branche.rotation.z = rz;
      objet.add(branche);
    }
    objet.position.y = -0.72;
    objet.userData.hauteur = 0.55;   // on peut sauter par-dessus

  } else if (type === 'rocher') {
    // Un gros rocher irrégulier, deux cailloux, de la mousse sur le dessus
    objet = new THREE.Group();
    const gros = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 1), matPierre);
    const pos = gros.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // Déforme chaque sommet pour casser la forme trop parfaite
      const k = 0.85 + Math.sin(pos.getX(i) * 9 + pos.getZ(i) * 5) * 0.12;
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.8, pos.getZ(i) * k);
    }
    gros.geometry.computeVertexNormals();
    gros.position.y = 0.15;
    objet.add(gros);
    for (const [x, z, s] of [[0.45, 0.2, 0.18], [-0.4, -0.15, 0.13]]) {
      const caillou = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), matPierre);
      caillou.position.set(x, s * 0.5, z);
      caillou.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      objet.add(caillou);
    }
    const mousse = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2.5), matMousseObj);
    mousse.position.y = 0.42;
    mousse.scale.y = 0.5;
    objet.add(mousse);
    objet.position.y = -1.0;
    objet.userData.hauteur = 0.5;    // on peut sauter par-dessus

  } else if (type === 'ronces') {
    // PETIT : un enchevêtrement de ronces pleines d'épines
    objet = new THREE.Group();
    const matRonce = new THREE.MeshStandardMaterial({ color: 0x9a4030, flatShading: true });
    const matEpine = new THREE.MeshStandardMaterial({ color: 0xe0bd85, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const r = 0.28 + Math.random() * 0.2;
      const arceau = new THREE.Group();
      arceau.position.set(-0.6 + i * 0.17, 0, (Math.random() - 0.5) * 0.3);
      arceau.rotation.y = Math.random() * Math.PI;
      arceau.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 5, 9, Math.PI), matRonce));
      for (let e = 1; e < 6; e++) {
        const a = (e / 6) * Math.PI;
        const epine = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.13, 4), matEpine);
        epine.position.set(Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0);
        epine.rotation.z = a - Math.PI / 2;
        arceau.add(epine);
      }
      objet.add(arceau);
    }
    objet.position.y = -1;
    objet.userData.hauteur = 0.48;

  } else if (type === 'os') {
    // PETIT : les restes d'un repas du Wendigo
    objet = new THREE.Group();
    const matOs = new THREE.MeshStandardMaterial({ color: 0xcfc4a8, flatShading: true });
    const matCreux = new THREE.MeshBasicMaterial({ color: 0x080604 });
    // Cage thoracique à moitié enterrée
    for (let i = 0; i < 5; i++) {
      const cote = new THREE.Mesh(new THREE.TorusGeometry(0.34 - Math.abs(i - 2) * 0.04, 0.025, 5, 12, Math.PI), matOs);
      cote.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 0.15;
      cote.position.x = -0.6 + i * 0.16;
      objet.add(cote);
    }
    // Os longs éparpillés
    for (const [x, z, a] of [[0.35, -0.25, 0.5], [0.2, 0.3, -0.7], [0.62, 0.12, 1.5]]) {
      const os = new THREE.Group();
      const fut = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 5), matOs);
      fut.rotation.z = Math.PI / 2;
      os.add(fut);
      for (const bx of [-0.2, 0.2]) {
        const bosse = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), matOs);
        bosse.position.x = bx;
        os.add(bosse);
      }
      os.position.set(x, 0.05, z);
      os.rotation.y = a;
      objet.add(os);
    }
    // Un crâne
    const crane = new THREE.Group();
    crane.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), matOs));
    const machoire = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.16), matOs);
    machoire.position.set(0, -0.12, -0.06);
    crane.add(machoire);
    for (const x of [-0.06, 0.06]) {
      const orbite = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), matCreux);
      orbite.position.set(x, 0, -0.135);
      crane.add(orbite);
    }
    crane.position.set(0.42, 0.17, 0);
    crane.rotation.y = 0.9;   // tourné vers la caméra
    objet.add(crane);
    objet.position.y = -1;
    objet.userData.hauteur = 0.42;

  } else if (type === 'souche') {
    // PETIT : une souche avec une hache plantée dedans
    objet = new THREE.Group();
    const matCoupe = new THREE.MeshStandardMaterial({ color: 0x9a6a38, flatShading: true });
    const matManche = new THREE.MeshStandardMaterial({ color: 0x7a5228, flatShading: true });
    const matFer = new THREE.MeshStandardMaterial({ color: 0x9aa0a0, metalness: 0.5, roughness: 0.4, flatShading: true });
    const corpsS = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.46, 9), matBois);
    corpsS.position.y = 0.23;
    objet.add(corpsS);
    const coupe = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 9), matCoupe);
    coupe.position.y = 0.465;
    objet.add(coupe);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const racine = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 5), matBois);
      racine.position.set(Math.cos(a) * 0.48, 0.07, Math.sin(a) * 0.48);
      racine.rotation.set(Math.sin(a) * 1.35, 0, -Math.cos(a) * 1.35);
      objet.add(racine);
    }
    const hache = new THREE.Group();
    const manche = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.62, 5), matManche);
    manche.position.y = 0.3;
    hache.add(manche);
    const fer = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.22, 4), matFer);
    fer.scale.x = 0.25;
    hache.add(fer);
    hache.position.set(0, 0.5, 0.05);
    hache.rotation.x = -0.6;
    objet.add(hache);
    objet.position.y = -1;
    objet.userData.hauteur = 0.48;

  } else if (type === 'arbre') {
    // GRAND : un énorme arbre mort au milieu du chemin, avec un visage creusé
    objet = new THREE.Group();
    const matEcorce = new THREE.MeshStandardMaterial({ color: 0x3a2414, flatShading: true });
    const matCreux = new THREE.MeshBasicMaterial({ color: 0x050302 });
    const bas = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.55, 1.7, 8), matEcorce);
    bas.position.y = 0.85;
    objet.add(bas);
    const haut = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.38, 1.8, 8), matEcorce);
    haut.position.set(0, 2.5, 0.12);
    haut.rotation.x = 0.14;
    objet.add(haut);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const racine = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.75, 5), matEcorce);
      racine.position.set(Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55);
      racine.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
      objet.add(racine);
    }
    // Branches tordues
    for (const [y, ry, rz, l] of [[2.2, 1.4, -1, 1.1], [2.7, -1.8, -0.8, 1], [3.1, 0.2, -0.7, 0.8], [3.2, 2.6, -0.6, 0.7]]) {
      const pivot = new THREE.Group();
      pivot.position.set(0, y, 0.12);
      pivot.rotation.set(0, ry, rz);
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, l, 5), matEcorce);
      b1.position.y = l / 2;
      pivot.add(b1);
      const suite = new THREE.Group();
      suite.position.y = l;
      suite.rotation.z = 0.7;
      const b2 = new THREE.Mesh(new THREE.ConeGeometry(0.05, l * 0.8, 5), matEcorce);
      b2.position.y = l * 0.4;
      suite.add(b2);
      pivot.add(suite);
      objet.add(pivot);
    }
    // Le visage, tourné entre le joueur et la caméra
    const visage = new THREE.Group();
    visage.rotation.y = 0.9;
    for (const x of [-0.16, 0.16]) {
      const oeil = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), matCreux);
      oeil.scale.set(0.8, 1.4, 0.6);
      oeil.position.set(x, 1.45, -0.39);
      oeil.rotation.z = x > 0 ? 0.35 : -0.35;
      visage.add(oeil);
    }
    const bouche = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 5), matCreux);
    bouche.scale.set(0.9, 1.9, 0.5);
    bouche.position.set(0, 0.97, -0.44);
    visage.add(bouche);
    objet.add(visage);
    objet.position.y = -1;
    objet.userData.hauteur = Infinity;

  } else if (type === 'menhir') {
    // GRAND : une pierre dressée, gravée de runes rouges qui luisent
    objet = new THREE.Group();
    const pierre = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.62, 2.3, 6, 3), matPierre);
    const pos = pierre.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = 1 + Math.sin(pos.getY(i) * 4 + pos.getX(i) * 3) * 0.06;
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k * 0.8);
    }
    pierre.geometry.computeVertexNormals();
    pierre.position.y = 1.12;
    pierre.rotation.z = 0.06;
    objet.add(pierre);
    const matRune = new THREE.MeshStandardMaterial({ color: 0xff3a1a, emissive: 0xff2a08, emissiveIntensity: 2.5 });
    // Chaque rune est faite de petits traits [x, y, longueur, angle], gravés sur 2 faces
    const traits = [
      [0, 1.75, 0.3, 0], [0.07, 1.82, 0.16, 0.8], [-0.07, 1.82, 0.16, -0.8],
      [-0.08, 1.25, 0.3, 0.5], [0.08, 1.25, 0.3, -0.5], [0, 1.2, 0.2, 1.57],
      [0, 0.72, 0.3, 0], [0.07, 0.65, 0.17, -0.8], [0.07, 0.8, 0.17, 0.8],
    ];
    for (const angle of [0, Math.PI / 2]) {
      const face = new THREE.Group();
      face.rotation.y = angle;
      for (const [x, y, l, a] of traits) {
        const trait = new THREE.Mesh(new THREE.BoxGeometry(0.035, l, 0.06), matRune);
        const rayon = 0.62 - (y / 2.3) * 0.26;
        trait.position.set(x, y, -rayon * (angle ? 0.95 : 0.8));
        trait.rotation.z = a;
        face.add(trait);
      }
      objet.add(face);
    }
    for (const [x, z, t] of [[0.6, -0.3, 0.17], [-0.6, 0.25, 0.2], [0.35, 0.5, 0.13]]) {
      const caillou = new THREE.Mesh(new THREE.DodecahedronGeometry(t, 0), matPierre);
      caillou.position.set(x, t * 0.5, z);
      objet.add(caillou);
    }
    objet.position.y = -1;
    objet.userData.hauteur = Infinity;

  } else if (type === 'totem') {
    // GRAND : deux pieux croisés, un crâne de cerf et des os suspendus
    objet = new THREE.Group();
    const matPieu  = new THREE.MeshStandardMaterial({ color: 0x4a2c12, flatShading: true });
    const matOs    = new THREE.MeshStandardMaterial({ color: 0xd8ceb4, flatShading: true });
    const matCorde = new THREE.MeshStandardMaterial({ color: 0x8a7550, flatShading: true });
    const matCreux = new THREE.MeshBasicMaterial({ color: 0x050302 });
    for (const sens of [-1, 1]) {
      const pieu = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 2.7, 6), matPieu);
      pieu.position.set(0, 1.25, sens * 0.05);
      pieu.rotation.z = sens * 0.5;
      objet.add(pieu);
    }
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.2, 6), matPieu);
    mat.position.y = 1.1;
    objet.add(mat);
    const traverse = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), matPieu);
    traverse.position.y = 0.7;
    traverse.rotation.z = Math.PI / 2;
    objet.add(traverse);
    const noeud = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 5, 9), matCorde);
    noeud.rotation.x = Math.PI / 2;
    noeud.position.y = 1.25;
    objet.add(noeud);

    const crane = new THREE.Group();
    const boite = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), matOs);
    crane.add(boite);
    const museau = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.06, 0.42, 6), matOs);
    museau.position.set(0, -0.24, -0.12);
    museau.rotation.x = 0.45;
    crane.add(museau);
    for (const x of [-1, 1]) {
      const orbite = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), matCreux);
      orbite.position.set(x * 0.1, -0.02, -0.16);
      crane.add(orbite);
      // Un bois : une perche et trois pointes
      const bois = new THREE.Group();
      bois.position.set(x * 0.12, 0.13, 0);
      bois.rotation.z = -x * 0.65;
      const perche = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.85, 5), matOs);
      perche.position.y = 0.42;
      bois.add(perche);
      for (const [y, l] of [[0.25, 0.28], [0.42, 0.24], [0.58, 0.18]]) {
        const pointe = new THREE.Mesh(new THREE.ConeGeometry(0.02, l, 4), matOs);
        pointe.position.set(x * l * 0.4, y + l * 0.3, 0);
        pointe.rotation.z = -x * 0.9 + x * 1.6;
        pointe.position.x = -x * l * 0.35;
        bois.add(pointe);
      }
      crane.add(bois);
    }
    crane.position.set(-0.05, 1.95, -0.12);
    crane.rotation.y = 0.8;
    crane.scale.setScalar(1.15);
    objet.add(crane);

    for (const x of [-0.55, -0.3, 0.35, 0.6]) {
      const fil = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 3), matCorde);
      fil.position.set(x, 0.58, 0);
      objet.add(fil);
      const os = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.2, 5), matOs);
      os.position.set(x, 0.4, 0);
      os.rotation.z = x * 0.4;
      objet.add(os);
    }
    objet.position.y = -1;
    objet.userData.hauteur = Infinity;

  } else { // barriere : clôture rustique face au personnage (plan XY)
    objet = new THREE.Group();
    const matPoteau = new THREE.MeshStandardMaterial({ color: 0x3d2008, flatShading: true });
    const matRail   = new THREE.MeshStandardMaterial({ color: 0x52320e, flatShading: true });
    const matCorde  = new THREE.MeshStandardMaterial({ color: 0x8a7550, flatShading: true });
    const matOsB    = new THREE.MeshStandardMaterial({ color: 0xd8ceb4, flatShading: true });

    // Rail entre deux points du plan XY : de (x1,y1) à (x2,y2)
    function rail(x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const r = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, Math.hypot(dx, dy), 5),
        matRail,
      );
      r.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
      r.rotation.z = -Math.atan2(dx, dy);
      objet.add(r);
    }

    // 3 poteaux taillés en pointe sur l'axe X (bloque la largeur du couloir)
    for (const px of [-0.9, 0, 0.9]) {
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.09, 1.6, 6),
        matPoteau,
      );
      p.position.set(px, 0.8, 0);
      p.rotation.z = (Math.random() - 0.5) * 0.08;
      objet.add(p);
      const pointe = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 6), matPoteau);
      pointe.position.set(px, 1.69, 0);
      objet.add(pointe);
      // Ligature de corde en haut du poteau
      const corde = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 4, 10), matCorde);
      corde.rotation.x = Math.PI / 2;
      corde.position.set(px, 1.15, 0);
      objet.add(corde);
    }

    // Une diagonale montante par baie + une lisse horizontale en haut
    rail(-0.9, 0.4,  0.0, 1.1);
    rail( 0.0, 0.4,  0.9, 1.1);
    rail(-0.95, 1.2, 0.95, 1.2);

    // Os suspendus à la lisse : un avertissement…
    for (const px of [-0.45, 0.5]) {
      const fil = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.2, 3), matCorde);
      fil.position.set(px, 1.08, 0.05);
      objet.add(fil);
      const os = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 5), matOsB);
      os.position.set(px, 0.92, 0.05);
      os.rotation.z = 0.3;
      objet.add(os);
    }
    objet.position.y = -1;
    objet.userData.hauteur = Infinity; // trop haute : il faut changer de couloir
  }

  objet.userData.type = type === 'luciole' ? 'luciole' : 'obstacle';
  replacer(objet, 20, 100);   // au départ : dispersés sur toute la piste
  scene.add(objet);
  objets.push(objet);
}

// ─── Boucle ───────────────────────────────────────────────────────────────────
let vitesseBase = 7;  // vitesse « normale » du joueur, qui augmente avec le temps
let vitesse   = 7;    // vitesse réelle (baisse après un choc, puis revient à vitesseBase)
let distance  = 0;
let depart    = null; // valeur de distance au début de la course (null : pas encore partie)
let dernierTemps = 0;

for (let i = 0; i < 6; i++) creerObjet('luciole');
// Petits obstacles : on saute par-dessus (ou on change de couloir)
for (const type of ['tronc', 'rocher', 'ronces', 'os', 'souche']) creerObjet(type);
// Grands obstacles : impossible de sauter, il faut changer de couloir
for (const type of ['barriere', 'arbre', 'menhir', 'totem']) creerObjet(type);

// ─── Décors de forêt ─────────────────────────────────────────────────────────
const decors = [];
const arbresDevant = [];

const matTronc    = new THREE.MeshStandardMaterial({ color: 0x1e0e04, flatShading: true });
const matFeuilles = new THREE.MeshStandardMaterial({ color: 0x0a1f06, flatShading: true });
const matMort     = new THREE.MeshStandardMaterial({ color: 0x150c04, flatShading: true });
const matMousse   = new THREE.MeshStandardMaterial({ color: 0x1a3010, flatShading: true });
const matPiedChamp = new THREE.MeshStandardMaterial({ color: 0x9aa58a });
const matChapeau   = new THREE.MeshStandardMaterial({ color: 0x3fd6c0, emissive: 0x2ab5a0, emissiveIntensity: 1.4 });

function replacerDecor(decor) {
  const cote = decor.userData.cote;
  if (cote === 'gauche')     decor.position.x = -(2.8 + Math.random() * 1.5);
  else                     decor.position.x =   2.8 + Math.random() * 1.5;
  decor.position.z = 55 + Math.random() * 60;
}

function creerDecor(cote, typeImpose) {
  // Côté caméra (gauche) : seulement des éléments bas, pour ne pas cacher les chemins.
  const rand = cote === 'gauche' ? 0.68 + Math.random() * 0.32 : Math.random();
  const type = typeImpose ? typeImpose
             : rand < 0.45 ? 'arbre'
             : rand < 0.68 ? 'mort'
             : rand < 0.80 ? 'souche'
             : rand < 0.93 ? 'buisson'
             :               'champignons';
  let decor;

  if (type === 'arbre') {
    decor = new THREE.Group();
    const tronc = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 1.6, 6), matTronc);
    tronc.position.y = 0.8;
    decor.add(tronc);
    const niveaux = [[0.72, 1.1, 7, 1.5], [0.52, 0.9, 6, 2.2], [0.30, 0.75, 6, 2.8]];
    for (const [rayon, hauteur, seg, posY] of niveaux) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rayon, hauteur, seg), matFeuilles);
      cone.position.y = posY;
      decor.add(cone);
    }
    decor.position.y = -1.0;
    decor.scale.setScalar(0.65 + Math.random() * 0.9);

  } else if (type === 'mort') {
    decor = new THREE.Group();
    const tronc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 2.8, 6), matMort);
    tronc.position.y = 1.4;
    decor.add(tronc);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.04, 0.45 + Math.random() * 0.5, 5),
        matMort,
      );
      b.position.set((Math.random() - 0.5) * 0.25, 0.9 + i * 0.55, 0);
      b.rotation.z = (i % 2 === 0 ? 1 : -1) * (0.65 + Math.random() * 0.4);
      b.rotation.x = (Math.random() - 0.5) * 0.4;
      // Brindille au bout de la branche
      const brindille = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.25, 4), matMort);
      brindille.position.y = 0.2;
      brindille.rotation.z = (i % 2 === 0 ? -1 : 1) * 0.8;
      b.add(brindille);
      decor.add(b);
    }
    decor.position.y = -1.0;
    decor.scale.setScalar(0.7 + Math.random() * 0.7);

  } else if (type === 'buisson') {
    decor = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const touffe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25 + Math.random() * 0.15, 0), matFeuilles);
      touffe.position.set((Math.random() - 0.5) * 0.5, 0.18 + Math.random() * 0.15, (Math.random() - 0.5) * 0.5);
      decor.add(touffe);
    }
    decor.position.y = -1.0;
    decor.scale.setScalar(0.8 + Math.random() * 0.7);

  } else if (type === 'champignons') {
    // Petit groupe de champignons phosphorescents
    decor = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const h = 0.08 + Math.random() * 0.12;
      const pied = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, h, 5), matPiedChamp);
      pied.position.set((Math.random() - 0.5) * 0.35, h / 2, (Math.random() - 0.5) * 0.35);
      decor.add(pied);
      const chapeau = new THREE.Mesh(
        new THREE.SphereGeometry(0.045 + Math.random() * 0.04, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2),
        matChapeau,
      );
      chapeau.position.set(pied.position.x, h, pied.position.z);
      decor.add(chapeau);
    }
    decor.position.y = -1.0;

  } else {
    decor = new THREE.Group();
    const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 7), matTronc);
    corps.position.y = 0.25;
    decor.add(corps);
    const dessus = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 7), matMousse);
    dessus.position.y = 0.52;
    decor.add(dessus);
    decor.position.y = -1.0;
    decor.scale.setScalar(0.8 + Math.random() * 0.6);
  }

  decor.rotation.y = Math.random() * Math.PI * 2;
  decor.userData.cote = cote;
  if (cote === 'devant') {          // géré à part, voir majArbresDevant
    decor.visible = false;
    scene.add(decor);
    arbresDevant.push(decor);
    return;
  }
  replacerDecor(decor);
  decor.position.z = Math.random() * 110;  // dispersion initiale sur toute la piste
  scene.add(decor);
  decors.push(decor);
}

for (let i = 0; i < 18; i++) creerDecor('gauche');
for (let i = 0; i < 26; i++) creerDecor('droite');

// ─── Arbres au premier plan ───────────────────────────────────────────────────
// De grands arbres passent entre la caméra et les chemins. Très rares au départ,
// ils se rapprochent les uns des autres plus la course est longue.
const ESPACE_DEBUT = 45;      // distance entre deux arbres au début de la course
const ESPACE_FIN   = 12;      // distance minimale, pour toujours voir où on court
const DISTANCE_MAX_ARBRES = 1000;  // distance parcourue où on atteint ESPACE_FIN
let prochainArbre = 10;       // distance à parcourir avant le prochain arbre

for (let i = 0; i < 8; i++) creerDecor('devant', i % 2 ? 'mort' : 'arbre');

function majArbresDevant(avance) {
  for (const arbre of arbresDevant) {
    if (!arbre.visible) continue;
    arbre.position.z -= avance;
    if (arbre.position.z < -16) arbre.visible = false;   // sorti de l'écran : réutilisable
  }
  prochainArbre -= avance;
  if (prochainArbre > 0) return;

  const libres = arbresDevant.filter((a) => !a.visible);
  if (libres.length === 0) return;
  const arbre = libres[Math.floor(Math.random() * libres.length)];
  arbre.position.x = -(3.8 + Math.random() * 1.4);
  arbre.position.z = enPortrait ? 60 : 26;               // hors de l'écran, ou loin dans la brume
  arbre.rotation.y = Math.random() * Math.PI * 2;
  arbre.scale.setScalar(1.25 + Math.random() * 0.4);
  arbre.visible = true;

  const k = Math.min(1, (distance - (depart ?? distance)) / DISTANCE_MAX_ARBRES); // 0 au départ → 1 en fin de course
  const espace = ESPACE_DEBUT + (ESPACE_FIN - ESPACE_DEBUT) * k;
  prochainArbre = espace * (1 + Math.random() * 0.4);
}

// ─── HUD et état du jeu ───────────────────────────────────────────────────────
let score = 0;        // = la distance parcourue, en mètres (voir majScore)
// Le jeu est toujours dans un de ces trois états : 'menu', 'jeu' ou 'fin'.
// La pause, c'est l'état 'menu' : la course est arrêtée et on peut la reprendre.
let etat = 'menu';
let secousse = 0;   // tremblement de caméra : 0 (rien) → 1 (gros choc)

const vitrine = canvas.parentElement;

const hudScore = document.createElement('div');
hudScore.className = 'hud-distance';
hudScore.innerHTML = '<strong>0 m</strong><span></span>';
vitrine.appendChild(hudScore);
const hudMetres = hudScore.querySelector('strong');
const hudRecord = hudScore.querySelector('span');
const record = meilleurScore();
if (record) hudRecord.textContent = `Record : ${record} m`;

// Le score, c'est la distance : plus on va loin, plus on gagne de points.
function majScore() {
  const metres = Math.floor(distance - depart);
  if (metres === score) return;
  score = metres;
  hudMetres.textContent = `${score} m`;
  if (record && score > record) hudRecord.textContent = 'Nouveau record !';
}

// ─── Menu (départ, pause, classement, fin) ────────────────────────────────────
// Derrière le menu de départ, seul le décor défile doucement. En pause, la boucle
// est complètement arrêtée pour retrouver la course exactement où on l'a laissée. Les écrans sont dans index.html, pilotés par menu.js.
const menu = creerMenu({
  jouer: () => demarrer(),
  // Recharger la page remet tout à zéro ; le drapeau relance la course directement
  rejouer: () => {
    sessionStorage.setItem('deadwood-rejouer', '1');
    location.reload();
  },
  quitter: () => location.reload(),
});

// Sur un écran tactile, la vitrine prend tout l'écran pendant la course : on voit mieux,
// et un doigt qui glisse ne fait pas défiler la page. Le style est dans style.css.
function pleinEcran() {
  if (!TACTILE) return;
  vitrine.classList.add('vitrine--plein');
  document.documentElement.classList.add('sans-defilement');
}

const boutonPause = document.querySelector('#pause-btn');
boutonPause.addEventListener('click', () => mettreEnPause());

function demarrer() {
  if (etat === 'fin') {          // après un game over, on repart de zéro
    menu.rejouer();
    return;
  }
  if (depart === null) depart = distance;    // nouvelle course : le score part de 0
  etat = 'jeu';
  menu.cacher();
  pleinEcran();
  doigt = null;
  boutonPause.hidden = false;
  dernierTemps = performance.now();          // pas de grand saut de temps à la reprise
  renderer.setAnimationLoop(boucle);
}

function mettreEnPause() {
  if (etat !== 'jeu') return;
  etat = 'menu';
  boutonPause.hidden = true;
  menu.pause(score);
  renderer.setAnimationLoop(null);           // la boucle s'arrête vraiment
  renderer.render(scene, camera);
}

// Changer d'onglet met aussi le jeu en pause
document.addEventListener('visibilitychange', () => {
  if (document.hidden) mettreEnPause();
});

// ─── Le Wendigo ────────────────────────────────────────────────────────────────
// ecart = distance entre le bout de ses griffes et le joueur.
// Trop lent → il se rapproche. Assez rapide → il recule un peu. À 0 → il t'attrape.
const wendigo = creerWendigo();
scene.add(wendigo.groupe);
wendigo.groupe.position.y = -1;
const TAILLE_WENDIGO = 1.5;   // 1 = taille d'origine du modèle
wendigo.groupe.scale.setScalar(TAILLE_WENDIGO);

// Le joueur court un peu plus vite que la bête : sans faute, l'écart grandit
// jusqu'à ECART_MAX (assez loin pour voir la distance, assez près pour qu'il reste
// à l'écran). Chaque choc te ralentit quelques secondes : c'est là qu'il rattrape.
const AVANCE_JOUEUR = 0.9;   // de combien le joueur est plus rapide que le Wendigo
const RECUPERATION  = 1.2;   // vitesse à laquelle on retrouve son rythme après un choc
const PERTE_CHOC    = 2;     // vitesse perdue en percutant un obstacle
const ECART_MAX     = 2.3;   // distance max entre ses griffes et le joueur
const ALLONGE       = 1.45 * TAILLE_WENDIGO;  // distance entre l'origine du modèle et ses griffes

let ecart = 1.2;             // il démarre assez près : on le voit se faire distancer

function majEcart(delta) {
  const vitesseWendigo = vitesseBase - AVANCE_JOUEUR;
  ecart = Math.min(ECART_MAX, ecart + (vitesse - vitesseWendigo) * delta);
  if (ecart <= 0) {
    ecart = 0;
    finDePartie();
  }
}

// Vignette rouge qui pulse quand la bête est tout près
const vignette = document.createElement('div');
vignette.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 min(120px,18vw) min(40px,6vw) rgba(139,26,0,.85);transition:opacity .15s';
vitrine.appendChild(vignette);

// Le jeu ne tourne que quand la vitrine est à l'écran : pas de game over pendant
// qu'on lit le haut de la page.
let visible = false;
new IntersectionObserver(([entree]) => {
  visible = entree.intersectionRatio > 0.5;
  if (!visible) mettreEnPause();
  // Derrière le menu de départ, le décor ne défile que si on le voit
  if (etat === 'menu' && depart === null) {
    dernierTemps = performance.now();
    renderer.setAnimationLoop(visible && !calme ? boucle : null);
  }
}, { threshold: [0, 0.5, 1] }).observe(vitrine);

// ─── La lanterne : système de lumière ─────────────────────────────────────────
// Chaque luciole ramassée vit DUREE_LUCIOLE secondes dans la lanterne.
// Plus il y en a, plus on voit loin (brouillard repoussé, scène plus éclairée).
// Plus aucune luciole → le Wendigo surgit (screamer) et la partie est perdue.
const DUREE_LUCIOLE   = 12;  // secondes de vie d'une luciole dans la lanterne
const MAX_LUCIOLES    = 10;  // capacité de la lanterne
const LUCIOLES_PLEINE = 6;   // à partir de ce nombre, on voit au maximum

// On démarre avec 5 lucioles d'âges différents : il faut vite en ramasser.
let lucioles = [7, 9, 11, 13, 15];
let lumiere = 1;             // 0 (noir total) → 1 (pleine lumière), lissé

function ajouterLuciole() {
  if (lucioles.length >= MAX_LUCIOLES) {
    // Lanterne pleine : la nouvelle remplace la plus faible
    lucioles.sort((a, b) => a - b);
    lucioles.shift();
  }
  lucioles.push(DUREE_LUCIOLE);
}

// Un choc secoue la lanterne : chaque luciole perd un peu de vie, et la lumière
// vacille un instant. Un choc n'éteint jamais la dernière luciole d'un coup : il lui
// reste toujours au moins 1,5 s (si elle les avait) pour en attraper une autre.
const PERTE_LUMIERE_CHOC = 1.5;  // secondes perdues par luciole à chaque obstacle

function secouerLanterne() {
  const meilleure = Math.max(...lucioles);
  lucioles = lucioles.map((v) => v - PERTE_LUMIERE_CHOC).filter((v) => v > 0);
  if (Math.max(0, ...lucioles) < 1.5) lucioles = [Math.min(meilleure, 1.5)];
  lumiere *= 0.55;
}

const couleurBrume = new THREE.Color(0x1a2612);
const noir = new THREE.Color(0x000000);

function majLumiere(delta, temps) {
  lucioles = lucioles.map((v) => v - delta).filter((v) => v > 0);
  if (lucioles.length === 0) {
    screamer();
    return;
  }

  const cible = Math.min(1, lucioles.length / LUCIOLES_PLEINE);
  lumiere += (cible - lumiere) * Math.min(1, delta * 2.5);
  const l = lumiere;

  // Portée de vision : le brouillard se resserre autour du joueur.
  // (Il démarre à la distance du joueur : plus près, on ne verrait plus rien.)
  scene.fog.near = distanceJoueur - 1 + l * 4;
  // Debout, la piste s'éloigne de nous : on repousse le noir pour voir venir les obstacles
  scene.fog.far  = distanceJoueur + (enPortrait ? 12.5 : 2.5) + l * 50;
  scene.fog.color.copy(noir).lerp(couleurBrume, 0.25 + l * 0.75);
  ciel.material.uniforms.eclat.value = 0.25 + l * 0.75;
  for (const n of nappes) n.material.opacity = n.userData.opacite * (0.15 + l * 0.85);
  lune.material.color.setScalar(0.35 + l * 0.65);
  ambiante.intensity = 0.12 + l * 0.68;
  dirLight.intensity = 0.2 + l * 1.8;

  // La lanterne elle-même : plus forte avec plus de lucioles
  const scint = calme ? 1 : 1 + Math.sin(temps / 120) * 0.12;
  lumLanterne.intensity = (2 + lucioles.length * 0.7) * scint;
  lumLanterne.distance = 3 + lucioles.length * 0.9;
  haloLanterne.scale.setScalar(0.6 + lucioles.length * 0.12);

  // Une petite luciole visible dans la lanterne par luciole possédée ;
  // celles qui vont s'éteindre (moins de 2,5 s) clignotent.
  const triees = [...lucioles].sort((a, b) => b - a);
  luciolesLanterne.forEach((m, i) => {
    m.visible = i < triees.length;
    if (!m.visible) return;
    const reste = triees[i];
    m.material.emissiveIntensity = reste < 2.5
      ? (calme || Math.sin(temps / 45) > 0 ? 3 : 0.3) * (reste / 2.5)
      : 3;
  });

  // HUD : un point par luciole, qui pâlit en vieillissant
  pointsLanterne.forEach((pt, i) => {
    if (i < triees.length) {
      const f = triees[i] / DUREE_LUCIOLE;
      pt.style.opacity = String(0.25 + f * 0.75);
      pt.style.background = triees[i] < 2.5 ? '#ff6a3d' : '#aadd44';
      pt.style.boxShadow = '0 0 8px rgba(170,221,68,.9)';
    } else {
      pt.style.opacity = '0.15';
      pt.style.background = '#556';
      pt.style.boxShadow = 'none';
    }
  });

  // Bords de l'écran qui s'assombrissent quand la lumière baisse
  obscurite.style.opacity = String((1 - l) * 0.95);
}

// HUD de la lanterne (en haut à gauche)
const hudLanterne = document.createElement('div');
hudLanterne.className = 'hud-lanterne';
hudLanterne.innerHTML = '<span class="hud-lanterne__nom">LANTERNE</span>';
const pointsLanterne = [];
for (let i = 0; i < MAX_LUCIOLES; i++) {
  const pt = document.createElement('span');
  pt.className = 'hud-lanterne__point';
  hudLanterne.appendChild(pt);
  pointsLanterne.push(pt);
}
vitrine.appendChild(hudLanterne);

// Obscurité qui ronge les bords
const obscurite = document.createElement('div');
obscurite.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at var(--joueur,32% 62%),transparent 18%,rgba(0,0,0,.97) 62%)';
vitrine.insertBefore(obscurite, vignette);

// ─── Screamer ─────────────────────────────────────────────────────────────────
// La lanterne s'éteint : noir complet, et le crâne du Wendigo jaillit vers l'écran.
let screamerEnCours = false;
let tScreamer = 0;
const lumiereScreamer = new THREE.PointLight(0xff3010, 0, 6);
scene.add(lumiereScreamer);
const teteMonde = new THREE.Vector3();
const cibleTete = new THREE.Vector3();

const flash = document.createElement('div');
flash.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:#fff;mix-blend-mode:overlay;z-index:1';
vitrine.appendChild(flash);

function screamer() {
  if (etat !== 'jeu') return;
  etat = 'fin';
  boutonPause.hidden = true;
  screamerEnCours = true;
  tScreamer = 0;
  crierWendigo();

  // Tout s'éteint
  scene.fog.color.set(0x000000);
  scene.fog.near = 0.1;
  scene.fog.far = 7;
  // Noir total : on cache tout sauf le Wendigo (et les lumières)
  for (const objet of scene.children) {
    if (objet !== wendigo.groupe && !objet.isLight) objet.visible = false;
  }
  scene.background = new THREE.Color(0x000000);
  ambiante.intensity = 0.05;
  dirLight.intensity = 0;
  lumLanterne.intensity = 0;
  personnage.visible = false;
  obscurite.style.opacity = '0';
  vignette.style.opacity = '1';
  hudLanterne.style.opacity = '0.3';

  // Le Wendigo se tourne vers la caméra
  wendigo.groupe.rotation.y = -Math.PI / 2;
  lumiereScreamer.position.set(camera.position.x + 0.8, camera.position.y + 0.6, camera.position.z);
  lumiereScreamer.intensity = 2.2;

}

function animerScreamer(delta) {
  tScreamer += delta;

  // La suite est calée sur le temps de l'animation (pas sur l'horloge) :
  // même sur un PC lent, on voit tout le screamer avant l'écran de fin.
  if (tScreamer > 1.5) menu.fin("Ta lanterne s'est éteinte", score);
  if (tScreamer > 2.2) renderer.setAnimationLoop(null);
  wendigo.animer(delta, 4, 1, true);

  // Le crâne fonce vers la caméra en 0,25 s, puis tremble devant l'écran
  const k = calme ? 1 : Math.min(1, tScreamer / 0.25);   // version calme : il est déjà là
  const recul = 5 - k * k * 2.9;               // distance crâne ↔ caméra
  const tremble = k >= 1 && !calme ? 0.04 : 0;
  cibleTete.set(
    camera.position.x + recul,
    camera.position.y - 0.15 + (Math.random() - 0.5) * tremble,
    camera.position.z + (Math.random() - 0.5) * tremble,
  );
  wendigo.groupe.updateMatrixWorld(true);
  wendigo.tete.getWorldPosition(teteMonde);
  wendigo.groupe.position.add(cibleTete.sub(teteMonde));
  camera.lookAt(camera.position.x + 1, camera.position.y - 0.15, camera.position.z);

  if (calme) return;
  // Flash blanc à l'impact
  flash.style.opacity = String(tScreamer < 0.25 ? 0 : Math.max(0, 0.9 - (tScreamer - 0.25) * 2.5));
}

// ─── Humeurs du Wendigo ───────────────────────────────────────────────────────
// De temps en temps, il fait autre chose que courir.
let prochainGeste = 1.2;   // secondes avant le prochain geste (le 1er : un cri d'entrée)
let premierCri = true;

function majHumeur(delta) {
  // L'image vibre tant qu'il hurle
  if (wendigo.occupe() === 'cri') secousse = Math.max(secousse, 0.4);

  prochainGeste -= delta;
  if (prochainGeste > 0 || wendigo.occupe()) return;
  prochainGeste = 5 + Math.random() * 4;

  if (calme) {                               // on l'entend, mais il ne s'agite pas
    crierWendigo(0.3, 0.6);
    return;
  }
  const hasard = Math.random();
  if (premierCri || hasard < 0.45) {
    premierCri = false;
    wendigo.jouer('cri');
    crierWendigo(0.3, 0.6);                  // plus grave et moins fort que le screamer
  } else if (hasard < 0.75) {
    wendigo.jouer('secoue');
  } else {
    wendigo.jouer('griffe');
  }
}

// ─── Tremblement de la caméra ─────────────────────────────────────────────────
// Le carré rend le choc violent au début puis très doux à la fin.
// Coupé en version calme.

function majSecousse(delta, temps) {
  secousse = Math.max(0, secousse - delta * 1.6);
  const f = calme ? 0 : secousse * secousse;
  const t = temps / 1000;
  camera.position.y = CAM_Y + (Math.sin(t * 71) + Math.sin(t * 113)) * 0.14 * f;
  camera.position.z = CAM_Z + (Math.sin(t * 83) + Math.sin(t * 127)) * 0.14 * f;
  camera.quaternion.copy(orientationCamera);
  camera.rotateZ(Math.sin(t * 61) * 0.045 * f);   // l'image penche un peu
}

function finDePartie() {
  etat = 'fin';
  boutonPause.hidden = true;
  setTimeout(() => menu.fin("Le Wendigo t'a eu", score), 700);
  setTimeout(() => renderer.setAnimationLoop(null), 1500);
}


const DASH_DUREE  = 0.32;
const PEAK_HEIGHT = (7 * 7) / (2 * 25);  // ≈ 0.98 u — hauteur max du saut

function boucle(temps) {
  const delta = Math.min(Math.max((temps - dernierTemps) / 1000, 0), 0.1);
  dernierTemps = temps;

  // Hors partie, le décor défile doucement derrière les écrans.
  const v = etat === 'jeu' ? vitesse : 3;

  if (screamerEnCours) {
    animerScreamer(delta);
    renderer.render(scene, camera);
    return;
  }

  if (etat === 'fin') {
    // Game over : la bête bondit sur le joueur
    wendigo.animer(delta, vitesse, 1, true);
    majSecousse(delta, temps);
    renderer.render(scene, camera);
    return;
  }

  if (etat === 'jeu') {
    vitesseBase += delta * 0.15;
    // Après un choc, on retrouve progressivement son rythme
    vitesse += (vitesseBase - vitesse) * Math.min(1, delta * RECUPERATION);
  }

  // Objets : avancent vers le joueur
  for (const objet of objets) {
    objet.position.z -= v * delta;
    if (objet.position.z < (enPortrait ? -14 : -8)) replacer(objet);   // sorti de l'écran
    // Au menu, personne ne pilote : on dégage le couloir du joueur avant que l'objet
    // entre à l'écran. Comme ça, la course démarre aussi avec la voie libre.
    if (etat === 'menu' && objet.position.z < (enPortrait ? 55 : 25) && objet.position.x === COULOIRS[couloir]) {
      objet.position.x = COULOIRS[Math.random() < 0.5 ? 0 : 2];
    }
  }

  // Décors de forêt
  for (const decor of decors) {
    decor.position.z -= v * delta;
    if (decor.position.z < -15) replacerDecor(decor);
  }
  majArbresDevant(v * delta);

  // Défilement du décor
  distance += v * delta;
  if (etat === 'jeu') majScore();
  for (const t of texturesSol) t.offset.y = -(distance % MOTIF) / MOTIF;

  // ── Collisions ────────────────────────────────────────────────────
  if (etat === 'jeu') {
    for (const objet of objets) {
      if (Math.abs(objet.position.x - personnage.position.x) > 0.9) continue;
      if (objet.userData.type === 'luciole') {
        if (Math.abs(objet.position.z) > 1.4) continue;
        ajouterLuciole();
      } else {
        if (Math.abs(objet.position.z) > 0.6) continue;
        // Assez haut dans le saut : on passe par-dessus
        if (hauteur > objet.userData.hauteur) continue;
        vitesse = Math.max(1, vitesse - PERTE_CHOC);
        ecart -= 0.35;          // la bête en profite pour bondir
        secousse = 1;
        secouerLanterne();      // et on perd un peu de lumière
        // Il réagit au choc : coup de griffe s'il est tout près, sinon il charge
        wendigo.jouer(ecart < 1.2 ? 'griffe' : 'charge');
        prochainGeste = 4 + Math.random() * 3;
      }
      replacer(objet);
    }

    majEcart(delta);
  }

  // Glissement vers le couloir cible
  const cible = COULOIRS[couloir];
  personnage.position.x += (cible - personnage.position.x) * Math.min(1, delta * 20);

  // Saut : gravité et hauteur
  vitesseVerticale -= 25 * delta;
  hauteur += vitesseVerticale * delta;
  if (hauteur <= 0) {
    hauteur = 0;
    vitesseVerticale = 0;
  }
  personnage.position.y = -0.56 + hauteur;

  // ── Animation du dash ──────────────────────────────────────────────────────
  if (dashTemp >= 0) {
    dashTemp = Math.min(dashTemp + delta, DASH_DUREE);
    // Cloche 0→1→0 sur toute la durée du dash
    const w = Math.sin((dashTemp / DASH_DUREE) * Math.PI);

    // Torse : lean gauche/droite visible depuis la caméra côté (axe X = vue)
    personnage.rotation.x = dashDir * w * 0.3;

    // Bras gauche : grande oscillation vers l'avant
    brasG.haut.rotation.x = -w * 1.1;
    brasG.bas.rotation.x  = -w * 0.5 - 0.25;

    // Bras droit (lanterne) : recul naturel
    brasD.haut.rotation.x = -1.5 + w * 0.5;

    // Jambe gauche : pousse arrière avec genou fléchi
    jambeG.haut.rotation.x =  w * 0.85;
    jambeG.bas.rotation.x  =  w * 1.3;

    // Jambe droite : enjambée vers l'avant, genou droit
    jambeD.haut.rotation.x = -w * 0.75;
    jambeD.bas.rotation.x  =  0;

    // Fin du dash : retour aux poses neutres
    if (dashTemp >= DASH_DUREE) {
      dashTemp = -1;
      personnage.rotation.x  = 0;
      brasG.haut.rotation.x  = 0;
      brasG.bas.rotation.x   = -0.25;
      brasD.haut.rotation.x  = -1.5;
      brasD.bas.rotation.x   = -0.5;
      jambeG.haut.rotation.x = 0;
      jambeG.bas.rotation.x  = 0;
      jambeD.haut.rotation.x = 0;
      jambeD.bas.rotation.x  = 0;
    }

  } else if (hauteur > 0) {
    // ── Animation du saut ─────────────────────────────────────────────────────
    const h = Math.min(hauteur / PEAK_HEIGHT, 1);  // 0 (sol) → 1 (apogée)

    if (vitesseVerticale >= 0) {
      // Montée : corps légèrement en arrière, bras remontent, jambes repliées
      personnage.rotation.x  = -h * 0.22;
      brasG.haut.rotation.x  =  h * 1.1;
      brasG.bas.rotation.x   =  h * 0.4 - 0.25;
      brasD.haut.rotation.x  = -1.5 + h * 0.9;
      brasD.bas.rotation.x   = -0.5 - h * 0.25;
      jambeG.haut.rotation.x = -h * 0.55;
      jambeG.bas.rotation.x  =  h * 1.5;
      jambeD.haut.rotation.x = -h * 0.45;
      jambeD.bas.rotation.x  =  h * 1.3;
    } else {
      // Descente : corps légèrement en avant, bras tendus, jambes étendues vers le bas
      personnage.rotation.x  =  h * 0.14;
      brasG.haut.rotation.x  = -h * 0.7;
      brasG.bas.rotation.x   = -h * 0.35 - 0.25;
      brasD.haut.rotation.x  = -1.5 - h * 0.2;
      brasD.bas.rotation.x   = -0.5;
      jambeG.haut.rotation.x =  h * 0.3;
      jambeG.bas.rotation.x  =  h * 0.6;
      jambeD.haut.rotation.x =  h * 0.2;
      jambeD.bas.rotation.x  =  h * 0.45;
    }

  } else {
    // ── Animation de course ───────────────────────────────────────────────────
    const phase = distance * 0.52;

    personnage.rotation.x  = Math.sin(phase * 2) * 0.04;

    // Bras gauche : grande oscillation libre
    brasG.haut.rotation.x  =  Math.sin(phase) * 0.8;
    brasG.bas.rotation.x   =  Math.max(0, Math.sin(phase + 0.6)) * 0.5 - 0.25;

    // Bras droit (lanterne) : oscillation plus douce
    brasD.haut.rotation.x  = -1.5 + Math.sin(phase + Math.PI) * 0.45;
    brasD.bas.rotation.x   = -0.5 + Math.sin(phase + Math.PI + 0.5) * 0.15;

    // Jambes : en opposition de phase avec les bras
    jambeG.haut.rotation.x =  Math.sin(phase + Math.PI) * 0.95;
    jambeG.bas.rotation.x  =  Math.max(0, Math.sin(phase + Math.PI + 0.5)) * 1.2;
    jambeD.haut.rotation.x =  Math.sin(phase) * 0.95;
    jambeD.bas.rotation.x  =  Math.max(0, Math.sin(phase + 0.5)) * 1.2;
  }

  // ── Wendigo : suit le couloir du joueur avec un temps de retard ─────────────
  const proximite = 1 - Math.min(1, ecart / ECART_MAX);  // 0 loin → 1 au contact
  // Il ne vient jamais complètement dans le couloir le plus proche de la caméra :
  // sinon il sortirait de l'écran par la gauche.
  const xCible = Math.max(personnage.position.x, 0);
  wendigo.groupe.position.x += (xCible - wendigo.groupe.position.x) * Math.min(1, delta * 3);
  wendigo.groupe.position.z = -ecart - ALLONGE;
  if (etat === 'jeu') majHumeur(delta);      // au menu, il ne crie pas
  wendigo.animer(delta, v, proximite);
  vignette.style.opacity = proximite > 0.45
    ? ((proximite - 0.45) / 0.55) * (calme ? 0.75 : 0.75 + Math.sin(temps / 90) * 0.25)
    : 0;

  // Choc : la caméra tremble et le perso trébuche vers l'avant
  majSecousse(delta, temps);
  if (!calme) personnage.rotation.x += secousse * secousse * 0.45;

  // La forêt défile avec le sol (la perspective fait l'effet de profondeur)
  for (const r of rangees) r.position.z = -(distance % PERIODE);
  // Brume qui ondule doucement
  if (!calme) for (const n of nappes) n.position.y = n.userData.y + Math.sin(temps / 2500 + n.position.x) * 0.25;

  // Lucioles : vol bourdonnant et battement d'ailes
  for (const objet of objets) {
    if (objet.userData.type !== 'luciole') continue;
    const p = temps / 1000 + objet.userData.phase;
    if (calme) continue;
    objet.position.y = 0.3 + Math.sin(p * 2.3) * 0.12;
    for (const aile of objet.userData.ailes) {
      aile.rotation.z = aile.userData.cote * Math.sin(temps / 18) * 0.7;
    }
  }

  // Écharpe qui flotte au vent
  panEcharpe.rotation.x = 0.35 + (calme ? 0 : Math.sin(temps / 70) * 0.15);
  panEcharpe.rotation.y = calme ? 0 : Math.sin(temps / 110) * 0.2;

  // Lucioles prisonnières de la lanterne
  for (const l of luciolesLanterne) {
    const a = (calme ? 0 : temps / 400) + l.userData.decalage;
    l.position.set(Math.cos(a) * 0.055, corpsY + Math.sin(a * 1.7) * 0.08, Math.sin(a) * 0.055);
  }
  majLumiere(etat === 'menu' ? 0 : delta, temps);   // au menu, les lucioles ne s'usent pas
  if (screamerEnCours) { renderer.render(scene, camera); return; }

  // Lanterne soumise à la gravité
  lanterne.rotation.x = -(brasD.haut.rotation.x + brasD.bas.rotation.x);
  lanterne.rotation.z = calme ? 0 : Math.sin(temps / 800) * 0.08;

  renderer.render(scene, camera);
}

// Première image (le menu s'affiche par-dessus), puis on attend Jouer ou Entrée.
majLumiere(0, 0);
renderer.render(scene, camera);
if (sessionStorage.getItem('deadwood-rejouer')) {
  sessionStorage.removeItem('deadwood-rejouer');
  demarrer();
}
