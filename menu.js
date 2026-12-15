// ─── Les écrans du jeu : menu, pause, commandes, classement, fin ──────────────
// Le HTML est dans index.html et le style dans style.css.
// Ici, on choisit quel écran montrer et on remplit les textes.
import {
  lireClassement, meilleurScore, estClasse, ajouterScore, dernierNom,
} from './classement.js';

const $ = (id) => document.getElementById(id);

const ecranMenu = document.querySelector('#ecran-menu');
const ecranFin = document.querySelector('#ecran-fin');
const scoreFinal = document.querySelector('#score-final');
const recordAffiche = document.querySelector('#record');

// actions = { jouer, rejouer, quitter } : ce que font les boutons, fourni par main.js
export function creerMenu(actions) {
  const ecrans = document.querySelectorAll('.ecran');
  let partieFinie = false;
  let scoreAEnregistrer = null;   // score classé, pas encore enregistré

  // Montre un seul écran (ou aucun avec null)
  function montrer(choisi) {
    for (const ecran of ecrans) ecran.hidden = ecran !== choisi;
  }

  function montrerClassement(placeJoueur = -1) {
    const lignes = lireClassement();
    $('classement-vide').hidden = lignes.length > 0;
    $('classement-liste').replaceChildren(...lignes.map((ligne, i) => {
      const li = document.createElement('li');
      if (i === placeJoueur) li.className = 'classement__moi';
      // textContent et pas innerHTML : un nom ne peut pas injecter de code dans la page
      for (const texte of [`${i + 1}`, ligne.nom, `${ligne.score} m`]) {
        const span = document.createElement('span');
        span.textContent = texte;
        li.appendChild(span);
      }
      return li;
    }));
    $('classement-rejouer').hidden = !partieFinie;
    $('classement-retour').textContent = partieFinie ? 'Menu' : 'Retour';
    montrer($('ecran-classement'));
  }

  function enregistrer() {
    if (scoreAEnregistrer === null) return -1;
    const place = ajouterScore($('nom-champ').value, scoreAEnregistrer);
    scoreAEnregistrer = null;
    return place;
  }

  // Si on part sans valider son nom, un score classé est gardé quand même
  function rejouer() {
    if (!partieFinie) return;      // l'écran de fin n'est pas encore affiché
    enregistrer();
    actions.rejouer();
  }

  $('jouer-btn').addEventListener('click', () => actions.jouer());

  $('nom-form').addEventListener('submit', (evenement) => {
    evenement.preventDefault();   // sinon le formulaire recharge la page
    montrerClassement(enregistrer());
  });

  // Les autres boutons disent ce qu'ils font avec data-action
  const clics = {
    commandes:  () => montrer($('ecran-commandes')),
    classement: () => montrerClassement(),
    retour:     () => (partieFinie ? actions.quitter() : montrer(ecranMenu)),
    rejouer,
    quitter:    () => { enregistrer(); actions.quitter(); },
  };
  for (const bouton of document.querySelectorAll('.ecran [data-action]')) {
    bouton.addEventListener('click', clics[bouton.dataset.action]);
  }

  const record = meilleurScore();
  if (record) $('menu-info').textContent = `Record à battre : ${record} m`;

  return {
    cacher() { montrer(null); },
    rejouer,

    pause(score) {
      $('menu-alerte').textContent = 'Il attend…';
      $('menu-titre').textContent = 'Pause';
      $('menu-info').textContent = `Distance : ${score} m`;
      $('jouer-btn').textContent = 'Reprendre';
      $('abandonner-btn').hidden = false;
      montrer(ecranMenu);
    },

    // Échap dans un sous-écran : revient au menu. Renvoie false si on y est déjà.
    retour() {
      if (!ecranMenu.hidden) return false;
      montrer(ecranMenu);
      return true;
    },

    fin(cause, score) {
      if (partieFinie) return;
      partieFinie = true;
      const ancienRecord = meilleurScore();
      const classe = estClasse(score);
      $('fin-cause').textContent = cause;
      scoreFinal.textContent = score;
      recordAffiche.textContent = Math.max(score, ancienRecord);
      $('fin-bilan').textContent = score > ancienRecord ? 'Nouveau record !'
        : classe ? 'Tu entres dans le top 10.' : '';
      $('fin-bilan').hidden = !classe;
      $('nom-form').hidden = !classe;
      scoreAEnregistrer = classe ? score : null;
      $('nom-champ').value = dernierNom();
      montrer(ecranFin);
    },
  };
}
