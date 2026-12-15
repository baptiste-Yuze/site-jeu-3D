import * as THREE from 'three';

// ─── Le Wendigo ───────────────────────────────────────────────────────────────
// Une grande bête noire, maigre et voûtée, avec un crâne de cerf et des bois.
// Le modèle regarde vers +Z (comme le personnage) et ses pieds touchent y = 0
// dans son repère local : on le pose au sol avec groupe.position.y = -1.
//
// creerWendigo() renvoie :
//   groupe            → l'objet à ajouter dans la scène
//   animer(dt, vitesse, rage, attaque)
//       dt       : temps écoulé depuis la dernière image (secondes)
//       vitesse  : vitesse de course du joueur (la bête court au même rythme)
//       rage     : 0 (loin) → 1 (tout près) : la bête s'agite, les yeux brûlent
//       attaque  : true quand elle attrape le joueur (bond, gueule grande ouverte)
//   jouer(nom)        → lance une animation par-dessus la course :
//       'cri'    : se redresse, tête en arrière, gueule ouverte, et hurle
//       'griffe' : lève un bras et donne un grand coup de griffe
//       'charge' : se jette à quatre pattes et galope
//       'secoue' : secoue violemment la tête et les bois
//   occupe()          → le nom de l'animation en cours, ou null

export function creerWendigo() {
  const groupe = new THREE.Group();

  // ── Matériaux ──
  const matPeau = new THREE.MeshStandardMaterial({ color: 0x0c0b0b, roughness: 0.95, flatShading: true });
  const matOs = new THREE.MeshStandardMaterial({ color: 0xd8ceb4, roughness: 0.75, flatShading: true });
  const matOsSombre = new THREE.MeshStandardMaterial({ color: 0x8f8066, roughness: 0.9, flatShading: true });
  const matCote = new THREE.MeshStandardMaterial({ color: 0x2c2723, roughness: 0.9, flatShading: true });
  const matTrou = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const matGriffe = new THREE.MeshStandardMaterial({ color: 0x5e5243, roughness: 0.6, flatShading: true });
  const matOeil = new THREE.MeshStandardMaterial({ color: 0xff3300, emissive: 0xff2200, emissiveIntensity: 4 });

  // Petit raccourci : un maillon de membre (cylindre qui pend depuis son pivot).
  // Renvoie le pivot (Group) ; le maillon suivant s'accroche en pivot.userData.bout.
  function maillon(longueur, rHaut, rBas, mat, parent) {
    const pivot = new THREE.Group();
    const os = new THREE.Mesh(new THREE.CylinderGeometry(rHaut, rBas, longueur, 7), mat);
    os.position.y = -longueur / 2;
    pivot.add(os);
    // Articulation arrondie pour éviter les « trous » quand le membre plie.
    const rotule = new THREE.Mesh(new THREE.SphereGeometry(rHaut * 1.15, 7, 5), mat);
    pivot.add(rotule);
    const bout = new THREE.Group();
    bout.position.y = -longueur;
    pivot.add(bout);
    pivot.userData.bout = bout;
    if (parent) parent.add(pivot);
    return pivot;
  }

  // Une griffe : un cône allongé, légèrement recourbé vers l'avant.
  function griffe(longueur, rayon, parent, x, z, angle) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.x = angle;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rayon, longueur, 5), matGriffe);
    cone.position.y = -longueur / 2;
    cone.rotation.x = Math.PI; // pointe vers le bas
    g.add(cone);
    parent.add(g);
    return g;
  }

  // ── Bassin (le centre du corps) ──
  const corps = new THREE.Group();     // bouge de haut en bas pendant la course
  groupe.add(corps);

  const bassin = new THREE.Group();
  bassin.position.y = 1.42;
  corps.add(bassin);
  const hanches = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), matPeau);
  hanches.scale.set(1.15, 0.85, 1);
  bassin.add(hanches);

  // ── Jambes digitigrades (comme celles d'un cerf : genou vers l'avant, talon haut vers l'arrière) ──
  function jambe(cote) {
    const cuisse = maillon(0.6, 0.15, 0.09, matPeau, bassin);
    cuisse.position.set(cote * 0.2, 0, 0);
    // Gros muscle de cuisse
    const muscle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), matPeau);
    muscle.scale.set(0.9, 1.7, 1.1);
    muscle.position.y = -0.22;
    cuisse.add(muscle);

    const tibia = maillon(0.55, 0.08, 0.055, matPeau, cuisse.userData.bout);
    const canon = maillon(0.46, 0.055, 0.04, matPeau, tibia.userData.bout);

    // Pied : sabot fendu + griffes
    const pied = canon.userData.bout;
    const sabot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.2), matPeau);
    sabot.position.set(0, -0.02, 0.06);
    pied.add(sabot);
    for (const x of [-0.04, 0.04]) griffe(0.14, 0.025, pied, x, 0.14, -1.9);

    return { cuisse, tibia, canon, pied };
  }
  const jambeG = jambe(-1);
  const jambeD = jambe(1);

  // ── Buste voûté ──
  const buste = new THREE.Group();
  buste.rotation.x = 0.9; // penché vers l'avant
  bassin.add(buste);

  const cage = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), matPeau);
  cage.scale.set(1, 1.65, 0.85);
  cage.position.y = 0.58;
  buste.add(cage);

  // Ventre creusé (plus étroit, sous la cage)
  const ventre = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.3, 8), matPeau);
  ventre.position.y = 0.12;
  buste.add(ventre);

  // Côtes saillantes : anneaux qui épousent la cage thoracique
  for (let i = 0; i < 6; i++) {
    const h = 0.3 + i * 0.1;                       // hauteur le long du buste
    const t = (h - 0.58) / (0.35 * 1.65);          // position dans l'ellipsoïde (-1 → 1)
    const r = Math.sqrt(Math.max(0, 1 - t * t));
    const cote = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 4, 20, Math.PI * 1.5), matCote);
    cote.rotation.x = Math.PI / 2;
    cote.rotation.z = -Math.PI * 0.25;             // ouverture côté dos (là où passe la colonne)
    cote.scale.set(0.355 * r + 0.012, 0.3 * r + 0.012, 0.6);
    cote.position.y = h;
    buste.add(cote);
  }

  // Colonne vertébrale : pointes osseuses le long du dos
  for (let i = 0; i < 8; i++) {
    const v = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12 - i * 0.006, 4), matOsSombre);
    const y = -0.05 + i * 0.15;
    const t = (y - 0.58) / (0.35 * 1.65);
    const prof = 0.3 * Math.sqrt(Math.max(0, 1 - t * t)) + 0.02;
    v.position.set(0, y, -Math.max(prof, 0.2));
    v.rotation.x = -Math.PI / 2;
    buste.add(v);
  }

  // Lambeaux de peau qui pendent sous le ventre
  for (let i = 0; i < 7; i++) {
    const lambeau = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.25 + Math.random() * 0.2, 3), matPeau);
    lambeau.position.set((Math.random() - 0.5) * 0.4, 0.1 + i * 0.13, 0.2);
    lambeau.rotation.x = Math.PI - 0.9; // pend vers le sol malgré l'inclinaison du buste
    lambeau.rotation.z = (Math.random() - 0.5) * 0.4;
    buste.add(lambeau);
  }

  // ── Bras démesurés ──
  function bras(cote) {
    const epaule = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 5), matPeau);
    epaule.position.set(cote * 0.34, 0.98, 0.02);
    buste.add(epaule);

    const haut = maillon(0.7, 0.09, 0.06, matPeau, buste);
    haut.position.set(cote * 0.38, 0.98, 0.02);
    const avant = maillon(0.72, 0.06, 0.045, matPeau, haut.userData.bout);

    // Main : poignet noueux, paume osseuse, 4 doigts à deux phalanges + un pouce,
    // et de longues griffes recourbées. Les paumes se font face, donc on voit
    // les doigts s'écarter depuis le côté.
    const main = new THREE.Group();
    main.rotation.y = cote * 0.95;
    main.scale.setScalar(1.15);
    avant.userData.bout.add(main);

    const poignet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), matPeau);
    main.add(poignet);
    const paume = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 0.15, 6), matPeau);
    paume.scale.z = 0.55;
    paume.position.y = -0.08;
    main.add(paume);

    const doigts = [];
    function doigt(x, y, ecartement, l1, l2, lGriffe) {
      const base = new THREE.Group();               // pivot de la première phalange
      base.position.set(x, y, 0);
      base.rotation.z = ecartement;
      main.add(base);

      const jointure = new THREE.Mesh(new THREE.IcosahedronGeometry(0.026, 0), matCote);
      jointure.position.z = 0.012;                  // dépasse sur le dos de la main
      base.add(jointure);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, l1, 5), matPeau);
      p1.position.y = -l1 / 2;
      base.add(p1);

      const milieu = new THREE.Group();             // pivot de la deuxième phalange
      milieu.position.y = -l1;
      base.add(milieu);
      milieu.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.021, 0), matCote));
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, l2, 5), matPeau);
      p2.position.y = -l2 / 2;
      milieu.add(p2);

      // Griffe en deux morceaux, pour qu'elle soit courbe
      const racine = new THREE.Group();
      racine.position.y = -l2;
      racine.rotation.x = 0.35;
      milieu.add(racine);
      const g1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, lGriffe * 0.5, 5), matOsSombre);
      g1.position.y = -lGriffe * 0.25;
      racine.add(g1);
      const pointe = new THREE.Group();
      pointe.position.y = -lGriffe * 0.48;
      pointe.rotation.x = 0.4;
      racine.add(pointe);
      const g2 = new THREE.Mesh(new THREE.ConeGeometry(0.012, lGriffe * 0.6, 5), matOsSombre);
      g2.rotation.x = Math.PI;
      g2.position.y = -lGriffe * 0.3;
      pointe.add(g2);

      base.userData.milieu = milieu;
      doigts.push(base);
    }
    //     x       y      écart   phalanges    griffe
    doigt(-0.06,  -0.14, -0.30,  0.13, 0.10,  0.17);
    doigt(-0.02,  -0.15, -0.10,  0.15, 0.12,  0.20);
    doigt( 0.02,  -0.15,  0.10,  0.15, 0.11,  0.19);
    doigt( 0.06,  -0.14,  0.30,  0.12, 0.09,  0.16);
    doigt(-cote * 0.065, -0.05, -cote * 0.95, 0.09, 0.07, 0.14);   // le pouce

    return { haut, avant, doigts };
  }
  const brasG = bras(-1);
  const brasD = bras(1);

  // ── Cou ──
  const cou = new THREE.Group();
  cou.position.set(0, 1.08, 0.02);
  cou.rotation.x = 0.35;
  buste.add(cou);
  for (let i = 0; i < 4; i++) {
    const vert = new THREE.Mesh(new THREE.SphereGeometry(0.1 - i * 0.008, 7, 5), matPeau);
    vert.position.y = i * 0.11;
    cou.add(vert);
  }

  // ── Crâne de cerf ──
  const tete = new THREE.Group();
  tete.position.y = 0.42;
  tete.rotation.x = -1.05; // remet le museau vers l'avant, un peu baissé
  cou.add(tete);

  const crane = new THREE.Mesh(new THREE.SphereGeometry(0.2, 9, 7), matOs);
  crane.scale.set(1, 0.85, 1.15);
  tete.add(crane);

  // Museau effilé
  const museau = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.5, 6), matOs);
  museau.rotation.x = Math.PI / 2;
  museau.scale.set(0.9, 1, 0.6);
  museau.position.set(0, -0.06, 0.36);
  tete.add(museau);

  // Narines (deux fentes sombres au bout du museau)
  for (const x of [-0.025, 0.025]) {
    const narine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), matTrou);
    narine.scale.set(0.7, 0.6, 1.8);
    narine.position.set(x, -0.03, 0.6);
    tete.add(narine);
  }

  // Arcades et orbites creuses avec une braise rouge au fond
  const yeux = [];
  for (const x of [-1, 1]) {
    const arcade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.1), matOs);
    arcade.position.set(x * 0.12, 0.08, 0.13);
    arcade.rotation.z = x * -0.35;
    tete.add(arcade);

    const orbite = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), matTrou);
    orbite.position.set(x * 0.13, 0.02, 0.14);
    orbite.scale.set(0.8, 1, 1);
    tete.add(orbite);

    const oeil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), matOeil);
    oeil.position.set(x * 0.15, 0.02, 0.17);
    tete.add(oeil);
    yeux.push(oeil);
  }

  // Lueur des yeux : éclaire le crâne et le sol en rouge
  const lueurYeux = new THREE.PointLight(0xff2200, 1.5, 3.5);
  lueurYeux.position.set(0, 0.05, 0.35);
  tete.add(lueurYeux);

  // Dents du haut
  for (let i = 0; i < 6; i++) {
    for (const x of [-1, 1]) {
      const dent = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.06 + (i === 1 ? 0.05 : 0), 4), matOs);
      dent.position.set(x * (0.075 - i * 0.008), -0.12, 0.2 + i * 0.065);
      dent.rotation.x = Math.PI;
      tete.add(dent);
    }
  }

  // Mâchoire (s'ouvre et se ferme)
  const machoire = new THREE.Group();
  machoire.position.set(0, -0.1, 0.05);
  tete.add(machoire);
  const mandibule = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.11, 0.5, 6), matOs);
  mandibule.rotation.x = Math.PI / 2;
  mandibule.scale.set(0.85, 1, 0.35);
  mandibule.position.set(0, -0.04, 0.27);
  machoire.add(mandibule);
  for (let i = 0; i < 5; i++) {
    for (const x of [-1, 1]) {
      const dent = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05, 4), matOs);
      dent.position.set(x * (0.06 - i * 0.007), 0.0, 0.18 + i * 0.065);
      machoire.add(dent);
    }
  }

  // ── Bois de cerf ──
  // Une perche principale faite de segments qui s'incurvent, avec des andouillers
  // (pointes secondaires) qui partent vers le haut et l'avant.
  function bois(cote) {
    const racine = new THREE.Group();
    racine.position.set(cote * 0.11, 0.14, -0.04);
    tete.add(racine);

    // Petite couronne à la base (la « meule »)
    const meule = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.04, 7), matOsSombre);
    racine.add(meule);

    let parent = racine;
    const NB = 7;
    for (let i = 0; i < NB; i++) {
      const seg = new THREE.Group();
      const L = 0.22 - i * 0.012;
      const r = 0.036 - i * 0.004;
      seg.position.y = i === 0 ? 0 : parent.userData.L;
      if (i === 0) {
        seg.rotation.z = -cote * 0.95; // part vers l'extérieur
        seg.rotation.x = -0.65;        // et vers l'arrière
      } else {
        seg.rotation.z = cote * 0.16;  // se redresse
        seg.rotation.x = 0.13;         // revient vers l'avant
      }
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, L, 6), matOsSombre);
      m.position.y = L / 2;
      seg.add(m);
      seg.userData.L = L;
      parent.add(seg);

      // Andouillers
      if (i >= 1 && i <= 5 && i !== 3) {
        const a = new THREE.Group();
        a.position.y = L;
        a.rotation.z = cote * (0.55 + (i % 2) * 0.25);
        a.rotation.x = 0.85 - i * 0.05;
        const lg = 0.34 - i * 0.03;
        const pointe = new THREE.Mesh(new THREE.ConeGeometry(r * 0.75, lg, 5), matOsSombre);
        pointe.position.y = lg / 2;
        a.add(pointe);
        // Petite fourche au bout des deux premiers andouillers
        if (i <= 2) {
          const f = new THREE.Group();
          f.position.y = lg * 0.6;
          f.rotation.z = -cote * 0.7;
          const fp = new THREE.Mesh(new THREE.ConeGeometry(r * 0.45, 0.15, 4), matOsSombre);
          fp.position.y = 0.075;
          f.add(fp);
          a.add(f);
        }
        seg.add(a);
      }
      parent = seg;
    }
    // Pointe terminale
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.16, 5), matOsSombre);
    fin.position.y = parent.userData.L + 0.08;
    parent.add(fin);
  }
  bois(-1);
  bois(1);

  // ── Ombre au sol ──
  const ombre = new THREE.Mesh(
    new THREE.CircleGeometry(0.9, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  ombre.rotation.x = -Math.PI / 2;
  ombre.scale.set(0.7, 1.6, 1);
  ombre.position.set(0, 0.02, 0.4);
  groupe.add(ombre);

  // Lumière rouge diffuse qui découpe sa silhouette dans le noir
  const aura = new THREE.PointLight(0x8b1a00, 4, 5);
  aura.position.set(-1.6, 2.4, 0.4);
  groupe.add(aura);

  // ─── Animation ──────────────────────────────────────────────────────────────
  let phase = 0;
  let temps = 0;
  let bond = 0; // 0 → 1 pendant l'attaque

  // ── Foulée ──
  // On décide d'abord où va le pied, puis on calcule les angles pour l'atteindre.
  //   appui (35 % du cycle) : pied à plat au sol, il recule → il pousse le corps
  //   envol (65 %)          : le pied se lève, se replie et revient vers l'avant
  const L1 = 0.6, L2 = 0.55, L3 = 0.46;   // cuisse, tibia, canon
  const APPUI = 0.35;
  const FOULEE = 0.68;                    // distance du pied devant / derrière le bassin

  function poserJambe(j, p) {
    const u = ((p / (Math.PI * 2)) % 1 + 1) % 1;   // avancement du cycle, 0 → 1
    let z, y, inclCanon, inclPied;                 // inclinaisons : négatif = vers l'avant
    if (u < APPUI) {
      const k = u / APPUI;
      z = FOULEE * (1 - 2 * k);
      y = 0.06;
      inclCanon = -0.45 + k * 0.95;
      inclPied = Math.max(0, k - 0.7) * 1.5;       // décolle le talon en fin d'appui
    } else {
      const k = (u - APPUI) / (1 - APPUI);
      const doux = k * k * (3 - 2 * k);
      const haut = Math.sin(k * Math.PI);
      z = FOULEE * (2 * doux - 1);
      y = 0.06 + haut * 0.42;
      inclCanon = 0.5 - doux * 0.95 + haut * 0.7;
      inclPied = 0.45 * (1 - doux) + haut * 0.6;
    }
    // Position du pied par rapport à la hanche ; pendant le bond, les jambes traînent
    y -= bassin.position.y + corps.position.y;
    z = z * (1 - bond) - 0.45 * bond;
    y = y * (1 - bond) - 1.2 * bond;
    inclCanon = inclCanon * (1 - bond) + 0.6 * bond;
    inclPied = inclPied * (1 - bond) + 0.9 * bond;

    // Talon = pied moins le canon, puis triangle cuisse / tibia (loi des cosinus)
    const tz = z + Math.sin(inclCanon) * L3;
    const ty = y + Math.cos(inclCanon) * L3;
    const D = Math.min(L1 + L2 - 0.01, Math.max(0.15, Math.hypot(tz, ty)));
    const direction = Math.atan2(-tz, -ty);
    const a = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    const b = Math.acos(Math.min(1, Math.max(-1, (L2 * L2 + D * D - L1 * L1) / (2 * L2 * D))));
    const inclCuisse = direction - a;              // genou vers l'avant
    const inclTibia = direction + b;
    j.cuisse.rotation.x = inclCuisse;
    j.tibia.rotation.x = inclTibia - inclCuisse;
    j.canon.rotation.x = inclCanon - inclTibia;
    j.pied.rotation.x = inclPied - inclCanon;
  }

  // Animations ponctuelles : durée de chacune, en secondes
  const DUREES = { cri: 1.6, griffe: 0.75, charge: 1.5, secoue: 0.9 };
  let geste = null;   // nom de l'animation en cours, ou null
  let tGeste = 0;
  let brasActif = brasG;

  function jouer(nom) {
    geste = nom;
    tGeste = 0;
    // Le coup de griffe change de bras à chaque fois
    if (nom === 'griffe') brasActif = brasActif === brasG ? brasD : brasG;
  }

  const melange = (a, b, k) => a + (b - a) * k;

  // Déforme la pose de course vers celle du geste. k : 0 (course) → 1 (geste complet).
  function appliquerGeste(k, avancement) {
    if (geste === 'cri') {
      const vibre = Math.sin(temps * 55) * 0.035 * k;
      buste.rotation.x = melange(buste.rotation.x, 0.3, k) + vibre;
      cou.rotation.x = melange(cou.rotation.x, 0.05, k);
      tete.rotation.x = melange(tete.rotation.x, -0.95, k) + vibre;
      tete.rotation.z += Math.sin(temps * 38) * 0.06 * k;
      machoire.rotation.x = melange(machoire.rotation.x, 0.85, k) + vibre * 2;
      for (const [b, cote] of [[brasG, -1], [brasD, 1]]) {
        b.haut.rotation.x = melange(b.haut.rotation.x, 0.25, k);
        b.haut.rotation.z = cote * 0.8 * k;
        b.avant.rotation.x = melange(b.avant.rotation.x, -1.3, k);
        for (const d of b.doigts) d.rotation.x = melange(d.rotation.x, -0.6, k);   // mains grandes ouvertes
      }

    } else if (geste === 'griffe') {
      // Le bras monte (0 → 35 %), s'abat (35 → 55 %), puis revient
      const frappe = Math.min(1, Math.max(0, (avancement - 0.35) / 0.2));
      buste.rotation.x += (-0.25 + frappe * 0.5) * k;
      brasActif.haut.rotation.x = melange(brasActif.haut.rotation.x, melange(-3.6, -1.5, frappe), k);
      brasActif.avant.rotation.x = melange(brasActif.avant.rotation.x, melange(-0.9, -0.1, frappe), k);
      for (const d of brasActif.doigts) d.rotation.x = melange(d.rotation.x, melange(-0.6, 0.25, frappe), k);
      machoire.rotation.x = melange(machoire.rotation.x, 0.5, k);

    } else if (geste === 'charge') {
      // Galop : les deux bras frappent le sol presque ensemble
      corps.position.y -= 0.1 * k;
      buste.rotation.x = melange(buste.rotation.x, 1.3 + Math.sin(phase) * 0.12, k);
      tete.rotation.x -= 0.4 * k;
      machoire.rotation.x = melange(machoire.rotation.x, 0.4, k);
      for (const [b, decalage] of [[brasG, 0], [brasD, 0.5]]) {
        b.haut.rotation.x = melange(b.haut.rotation.x, -1.4 + Math.sin(phase + decalage) * 0.85, k);
        b.avant.rotation.x = melange(b.avant.rotation.x, -0.2, k);
      }

    } else if (geste === 'secoue') {
      tete.rotation.z += Math.sin(temps * 24) * 0.45 * k;
      tete.rotation.y = Math.sin(temps * 19) * 0.4 * k;
      tete.rotation.x += 0.2 * k;
      machoire.rotation.x = melange(machoire.rotation.x, 0.35, k);
    }
  }

  function animer(dt, vitesse, rage = 0, attaque = false) {
    temps += dt;
    // Les grandes foulées : la cadence suit la vitesse du joueur
    const cadence = attaque ? 0.4 : geste === 'charge' ? 1.3 : 1;
    phase += dt * Math.min(11, 2 + vitesse * 0.75) * cadence;
    bond += ((attaque ? 1 : 0) - bond) * Math.min(1, dt * 6);

    const c = Math.cos(phase);

    // Corps : rebond à chaque appui, tangage
    corps.position.y = 0.05 - Math.cos(phase * 2 - 0.7 * Math.PI) * 0.05 + bond * 0.35;
    corps.position.z = bond * 0.6;
    buste.rotation.x = 0.9 + Math.sin(phase * 2) * 0.06 + rage * 0.1 - bond * 0.25;

    // Bras qui balaient vers l'avant, griffes ouvertes ; en attaque ils se lèvent
    function balancier(b, p) {
      const avance = -1.5 + Math.sin(p) * 0.6;
      b.haut.rotation.x = avance * (1 - bond) + -2.4 * bond;
      b.haut.rotation.z = 0;
      b.avant.rotation.x = -0.35 - Math.max(0, Math.sin(p + 0.8)) * 0.5 + bond * 0.2;
      // Les doigts s'ouvrent quand le bras part devant, se referment en revenant
      // (négatif = ouvert, positif = replié vers la paume)
      const prise = -0.15 + Math.sin(p) * 0.3;
      for (const d of b.doigts) d.rotation.x = prise * (1 - bond) - 0.55 * bond;
    }
    // Chaque bras part à l'opposé de la jambe du même côté
    balancier(brasG, phase + Math.PI / 2);
    balancier(brasD, phase - Math.PI / 2);

    // Tête : compense le rebond, se secoue quand la rage monte
    cou.rotation.x = 0.35 - Math.abs(c) * 0.08 + bond * 0.2;
    tete.rotation.x = -1.05 + Math.sin(phase * 2 + 0.6) * 0.05 - bond * 0.15;
    tete.rotation.y = 0;
    tete.rotation.z = Math.sin(temps * 13) * 0.04 * rage;

    // Mâchoire : claque doucement, s'ouvre en grand pour mordre
    const claque = 0.12 + Math.max(0, Math.sin(temps * (2.5 + rage * 6))) * (0.1 + rage * 0.25);
    machoire.rotation.x = claque * (1 - bond) + 0.75 * bond;

    // Geste en cours : monte vite, se tient, puis redescend vers la course.
    // L'attaque finale est prioritaire sur tout le reste.
    let eclat = rage;
    if (geste) {
      tGeste += dt;
      const avancement = tGeste / DUREES[geste];
      if (avancement >= 1 || attaque) {
        geste = null;
      } else {
        const k = Math.min(1, avancement / 0.18, (1 - avancement) / 0.25);
        appliquerGeste(k * k * (3 - 2 * k), avancement);
        eclat = Math.max(rage, k);
      }
    }

    // Le bout des doigts suit la base : plus la main se ferme, plus il se replie
    for (const b of [brasG, brasD]) {
      b.doigts.forEach((d, i) => {
        d.userData.milieu.rotation.x = 0.55 + d.rotation.x * 0.6 + Math.sin(temps * 5 + i) * 0.08;
      });
    }

    // Jambes en opposition. En dernier : elles s'adaptent à la hauteur du bassin
    // pour que les pieds touchent toujours le sol.
    poserJambe(jambeG, phase);
    poserJambe(jambeD, phase + Math.PI);

    // Yeux : vacillent, brûlent plus fort quand il est près ou qu'il hurle
    const flamme = 0.75 + Math.sin(temps * 17) * 0.15 + Math.sin(temps * 7.3) * 0.1;
    matOeil.emissiveIntensity = (3 + eclat * 6) * flamme;
    lueurYeux.intensity = (1.2 + eclat * 3) * flamme;
    for (const o of yeux) o.scale.setScalar(1 + eclat * 0.4);

    ombre.material.opacity = 0.45 - corps.position.y * 0.5;
  }

  animer(0, 7); // pose de départ (sinon il resterait raide jusqu'à la première image)

  return { groupe, animer, tete, jouer, occupe: () => geste };
}
