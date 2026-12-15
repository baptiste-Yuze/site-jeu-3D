// ─── Le cri du Wendigo ────────────────────────────────────────────────────────
// Un hurlement fabriqué de toutes pièces avec la Web Audio API (aucun fichier son) :
// des oscillateurs « en dents de scie » désaccordés qui glissent vers le grave,
// un vibrato rapide, un souffle de bruit, le tout saturé.

// volume : 1 = screamer, plus petit = cri lointain pendant la course.
// hauteur : 1 = aigu (screamer), 0.5 = plus grave.

let ac = null;   // un seul contexte audio, réutilisé à chaque cri

// À appeler quand le joueur touche l'écran ou une touche : les navigateurs bloquent
// le son tant qu'il n'y a pas eu un vrai geste.
export function reveillerSon() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  ac ??= new Ctx();
  if (ac.state !== 'running') ac.resume();
}

export function crierWendigo(volume = 1, hauteur = 1) {
  reveillerSon();
  if (!ac) return;
  const t = ac.currentTime;
  const duree = 1.7;
  const gain = 0.55 * volume;

  // Volume général : attaque brutale, puis s'éteint
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  master.gain.setValueAtTime(gain, t + 0.5);
  master.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  master.connect(ac.destination);

  // Saturation : rend le cri rauque
  const saturation = ac.createWaveShaper();
  const courbe = new Float32Array(1024);
  for (let i = 0; i < courbe.length; i++) {
    const x = (i / courbe.length) * 2 - 1;
    courbe[i] = Math.tanh(x * 6);
  }
  saturation.curve = courbe;
  saturation.connect(master);

  // Voix : trois oscillateurs désaccordés qui descendent
  for (const base of [640, 690, 1020]) {
    const f = base * hauteur;
    const osc = ac.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f * 1.25, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    osc.frequency.exponentialRampToValueAtTime(f * 0.3, t + duree);

    // Vibrato nerveux
    const lfo = ac.createOscillator();
    lfo.frequency.value = 26 + Math.random() * 8;
    const profondeur = ac.createGain();
    profondeur.gain.value = f * 0.06;
    lfo.connect(profondeur).connect(osc.frequency);

    const g = ac.createGain();
    g.gain.value = 0.18;
    osc.connect(g).connect(saturation);
    osc.start(t); lfo.start(t);
    osc.stop(t + duree); lfo.stop(t + duree);
  }

  // Souffle : bruit blanc filtré
  const buffer = ac.createBuffer(1, ac.sampleRate * duree, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const bruit = ac.createBufferSource();
  bruit.buffer = buffer;
  const filtre = ac.createBiquadFilter();
  filtre.type = 'bandpass';
  filtre.frequency.setValueAtTime(2400, t);
  filtre.frequency.exponentialRampToValueAtTime(700, t + duree);
  filtre.Q.value = 0.9;
  const gBruit = ac.createGain();
  gBruit.gain.value = 0.5;
  bruit.connect(filtre).connect(gBruit).connect(saturation);
  bruit.start(t);
}
