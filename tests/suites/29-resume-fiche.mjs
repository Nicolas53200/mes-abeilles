/* Fiabilité du résumé de la fiche ruche : la Reine, la Force et le score
   doivent refléter la DERNIÈRE VISITE réelle, et non des valeurs figées
   (avant : « Reine » était codée en dur « Présente · Marquée », et une ruche
   sans visite affichait un faux 90/100). */

import { executerSuite, amorcer, RUCHER_TYPE } from '../lib/harness.mjs';

export default () => executerSuite('Résumé fiche — valeurs réelles', async ({ page, origine, rapport, erreurs }) => {
  await amorcer(page, RUCHER_TYPE);
  await page.goto(origine);
  await page.waitForTimeout(800);

  rapport.section('Reine — reflète la dernière visite');
  rapport.verifier('sans visite → « Non renseignée »',
    await page.evaluate(() => reineResume(trouverRucheParCode('RUCHE-001')) === 'Non renseignée'));

  const reineCas = await page.evaluate(() => {
    const h = trouverRucheParCode('RUCHE-001');
    const pose = (reine, reineVue) => { h.visites.unshift({ id: 'v' + Math.random(), date: todayISO(), reine, reineVue, vocale: true }); return reineResume(h); };
    const incertain = pose('Incertain', 'Non');
    const absente = pose('Non', 'Non');
    const vue = pose('Oui', 'Oui');
    const presente = pose('Oui', 'Non');
    return { incertain, absente, vue, presente };
  });
  rapport.verifier('reine Incertain → « Incertaine »', reineCas.incertain === 'Incertaine', reineCas.incertain);
  rapport.verifier('reine Non → « Absente »', reineCas.absente === 'Absente', reineCas.absente);
  rapport.verifier('reine Oui + vue → « Présente · Vue »', reineCas.vue === 'Présente · Vue', reineCas.vue);
  rapport.verifier('reine Oui non vue → « Présente »', reineCas.presente === 'Présente', reineCas.presente);

  rapport.section('Force — reflète la dernière visite');
  rapport.verifier('ruchette sans visite → « En développement »',
    await page.evaluate(() => forceResume(trouverRucheParCode('RUCHE-002')) === 'En développement'));
  rapport.verifier('visite force Moyenne → « Moyenne »',
    await page.evaluate(() => {
      const h = trouverRucheParCode('RUCHE-002');
      h.visites.unshift({ id: 'vf', date: todayISO(), force: 'Moyenne', vocale: true });
      return forceResume(h) === 'Moyenne';
    }));

  rapport.section('Score — pas de faux score sans visite');
  rapport.verifier('ruche sans visite → statut « À évaluer » (pas 90/100)',
    await page.evaluate(() => {
      const html = statusScoreHTML({ code: 'RUCHE-ZZZ', type: 'ruche', visites: [] });
      return /À évaluer/.test(html) && !/90 \/ 100/.test(html);
    }));
  rapport.verifier('ruche avec visite → affiche un score /100',
    await page.evaluate(() => {
      const h = trouverRucheParCode('RUCHE-001');
      return /\/ 100/.test(statusScoreHTML(h));
    }));

  rapport.section('Score saisonnier (les mêmes observations pèsent différemment)');
  rapport.verifier('saison correcte selon le mois', await page.evaluate(() =>
    saisonDe('2026-04-10') === 'printemps' && saisonDe('2026-07-10') === 'ete' &&
    saisonDe('2026-10-10') === 'automne' && saisonDe('2026-01-10') === 'hiver'));

  const ponteAbsente = await page.evaluate(() => ({
    hiver: calculateVisitScore({ date: '2026-01-15', ponte: 'Absente' }).parts.find(p => p.name.includes('Ponte')).points,
    ete: calculateVisitScore({ date: '2026-07-15', ponte: 'Absente' }).parts.find(p => p.name.includes('Ponte')).points
  }));
  rapport.verifier('ponte absente : pénalisée en été, pas en hiver',
    ponteAbsente.ete === 0 && ponteAbsente.hiver >= 15, JSON.stringify(ponteAbsente));

  const reservesMoy = await page.evaluate(() => ({
    automne: calculateVisitScore({ date: '2026-10-15', reserves: 'Moyennes' }).parts.find(p => p.name.includes('Réserves')).points,
    ete: calculateVisitScore({ date: '2026-07-15', reserves: 'Moyennes' }).parts.find(p => p.name.includes('Réserves')).points
  }));
  rapport.verifier('réserves moyennes : plus pénalisées en automne qu\'en été',
    reservesMoy.automne < reservesMoy.ete, JSON.stringify(reservesMoy));

  rapport.verifier('score total reste dans 0..100', await page.evaluate(() => {
    const parfait = calculateVisitScore({ date: '2026-07-15', reine: 'Oui', ponte: 'Normale', couvain: 'Abondant', reserves: 'Bonnes', varroa: 'Comptage OK', frelons: 'Non', force: 'Forte' });
    return parfait.score === 100;
  }));

  rapport.section('Saison décalée par la zone apicole du profil');
  const parZone = await page.evaluate(() => {
    const avant = state.profil && state.profil.zone;
    const set = z => { if (!state.profil) state.profil = {}; state.profil.zone = z; };
    set('centre'); const centreFev = saisonDe('2026-02-25'); const centreMars = saisonDe('2026-03-25');
    set('sud'); const sudFev = saisonDe('2026-02-25');
    set('montagne'); const montMars = saisonDe('2026-03-25');
    if (avant === undefined) delete state.profil.zone; else state.profil.zone = avant;
    return { centreFev, centreMars, sudFev, montMars };
  });
  rapport.verifier('Centre : 25 février = hiver', parZone.centreFev === 'hiver', parZone.centreFev);
  rapport.verifier('Sud : 25 février = déjà printemps (plus tôt)', parZone.sudFev === 'printemps', parZone.sudFev);
  rapport.verifier('Centre : 25 mars = printemps', parZone.centreMars === 'printemps', parZone.centreMars);
  rapport.verifier('Montagne : 25 mars = encore hiver (plus tard)', parZone.montMars === 'hiver', parZone.montMars);

  rapport.section('Zone apicole déduite du GPS (latitude)');
  rapport.verifier('latitude du Sud → « sud »', await page.evaluate(() =>
    zoneDepuisLatitude(43.3) === 'sud'));
  rapport.verifier('latitude du Centre → « centre »', await page.evaluate(() =>
    zoneDepuisLatitude(45.8) === 'centre'));
  rapport.verifier('latitude du Nord → « nord »', await page.evaluate(() =>
    zoneDepuisLatitude(49.5) === 'nord'));
  rapport.verifier('latitude invalide → null', await page.evaluate(() =>
    zoneDepuisLatitude('abc') === null));

  const auto = await page.evaluate(() => {
    const avant = state.profil ? { zone: state.profil.zone, zoneAuto: state.profil.zoneAuto } : null;
    if (!state.profil) state.profil = {};
    delete state.profil.zone; delete state.profil.zoneAuto;
    majZoneDepuisGPS(43.3);                 // première géoloc → sud auto
    const apresSud = { zone: state.profil.zone, auto: state.profil.zoneAuto };
    majZoneDepuisGPS(49.5);                 // nouvelle géoloc → nord (était auto)
    const apresNord = { zone: state.profil.zone, auto: state.profil.zoneAuto };
    state.profil.zone = 'montagne'; state.profil.zoneAuto = false; // choix manuel
    majZoneDepuisGPS(43.3);                 // le GPS ne doit PAS écraser un choix manuel
    const apresManuel = { zone: state.profil.zone, auto: state.profil.zoneAuto };
    if (avant) { state.profil.zone = avant.zone; state.profil.zoneAuto = avant.zoneAuto; }
    else { delete state.profil.zone; delete state.profil.zoneAuto; }
    return { apresSud, apresNord, apresManuel };
  });
  rapport.verifier('1re géoloc règle la zone (sud, auto)', auto.apresSud.zone === 'sud' && auto.apresSud.auto === true, JSON.stringify(auto.apresSud));
  rapport.verifier('une zone auto peut être réactualisée (→ nord)', auto.apresNord.zone === 'nord' && auto.apresNord.auto === true, JSON.stringify(auto.apresNord));
  rapport.verifier('un choix manuel n\'est jamais écrasé par le GPS', auto.apresManuel.zone === 'montagne' && auto.apresManuel.auto === false, JSON.stringify(auto.apresManuel));

  rapport.section('Reine renseignée dès la création');
  rapport.verifier('code couleur international par année',
    await page.evaluate(() => couleurAnneeReine(2026) === 'Blanc' && couleurAnneeReine(2024) === 'Vert' &&
      couleurAnneeReine(2025) === 'Bleu' && couleurAnneeReine(2027) === 'Jaune' && couleurAnneeReine(2023) === 'Rouge'));

  const fiche = await page.evaluate(() => {
    const h = trouverRucheParCode('RUCHE-001');
    h.reines = [{ date: todayISO(), annee: '2026', couleur: 'Vert', race: 'Buckfast', origine: '—', marquee: 'Oui', statut: 'En ponte', vue: 'Oui — vue' }];
    return queenCurrentHTML(h);
  });
  rapport.verifier('la fiche montre « Vue »', /Vue/.test(fiche));
  rapport.verifier('la fiche montre l\'année', /2026/.test(fiche));
  rapport.verifier('la fiche montre la couleur', /Vert/.test(fiche));
  rapport.verifier('la fiche montre la date (« Depuis »)', /Depuis/.test(fiche));

  rapport.section('Statut jamais inventé (pas de « Bonne activité » ni 90 sans visite)');
  rapport.verifier('latestVisitScore sans visite → score null', await page.evaluate(() =>
    latestVisitScore({ code:'ZZ', type:'ruche', visites:[] }).score === null));
  rapport.verifier('latestVisitScore sans visite → statut « À évaluer »', await page.evaluate(() =>
    latestVisitScore({ code:'ZZ', type:'ruche', visites:[] }).status.label === 'À évaluer'));

  const carte = await page.evaluate(() =>
    hiveCard({ code:'RUCHE-NEUVE', name:'Neuve', type:'ruche', alerts:0, visites:[], date:'01/01/2026' }));
  rapport.verifier('carte ruche neuve → « À évaluer »', /À évaluer/.test(carte), carte.slice(0,0));
  rapport.verifier('carte ruche neuve → PAS « Bonne activité »', !/Bonne activité/.test(carte));
  rapport.verifier('carte ruche neuve → PAS de « 90 »', !/\b90\b/.test(carte));
  rapport.verifier('carte ruche neuve → « Créée le » (pas « Dernière visite »)',
    /Créée le/.test(carte) && !/Dernière visite/.test(carte));
  const carteVisitee = await page.evaluate(() =>
    hiveCard({ code:'RUCHE-V', name:'V', type:'ruche', alerts:0, date:'01/01/2026',
      visites:[{ id:'v', date:'2026-05-20', reine:'Oui', score:80, scoreDetails:[] }] }));
  rapport.verifier('carte ruche visitée → « Dernière visite » avec la vraie date',
    /Dernière visite/.test(carteVisitee) && /20\/05\/2026/.test(carteVisitee), carteVisitee.match(/📅[^<]*/)?.[0] || '');

  const modal = await page.evaluate(() => {
    openScoreModal('RUCHE-NOWHERE'); // code inconnu → retombe sur une ruche existante
    // Force le cas « sans visite » sur une ruche vierge créée à la volée :
    state.hives.push({ code:'RUCHE-VIERGE', name:'Vierge', type:'ruche', alerts:0, visites:[] });
    openScoreModal('RUCHE-VIERGE');
    const c = document.getElementById('scoreModalContent');
    return c ? c.innerHTML : '';
  });
  rapport.verifier('modale score sans visite → message « pas encore de visite »', /[Pp]as encore de visite/.test(modal));
  rapport.verifier('modale score sans visite → aucun score chiffré /100', !/\d+\s*\/\s*100/.test(modal), modal.slice(0,40));

  rapport.section('Garde anti-régression : chargement avec visites mais sans statut');
  // Reproduit le cas où normalizeHives (au chargement) rencontrait une ruche
  // avec visites mais sans champ status : il ne doit JAMAIS appeler le calcul de
  // score à ce moment (constantes de saison pas encore initialisées → TDZ).
  await amorcer(page, { ...RUCHER_TYPE, hives:[
    { code:'RUCHE-001', name:'Lavande', type:'ruche',
      visites:[{ id:'v', date:'2026-05-10', reine:'Oui', ponte:'Normale', couvain:'Normal', reserves:'Bonnes', varroa:'Comptage OK', frelons:'Non', force:'Forte' }] }
  ] });
  const erreursAvant = erreurs.length;
  await page.goto(origine);
  await page.waitForTimeout(700);
  rapport.verifier('aucune erreur « before initialization » au chargement',
    !erreurs.slice(erreursAvant).some(e => /before initialization/.test(e)),
    erreurs.slice(erreursAvant)[0] || '');
  rapport.verifier('constantes de saison bien initialisées',
    await page.evaluate(() => typeof SAISON_REGLES !== 'undefined' && typeof ZONES_APICOLES !== 'undefined'));
  rapport.verifier('statut affiché honnête (pas « 90/100 » figé)',
    await page.evaluate(() => { const c = hiveCard(trouverRucheParCode('RUCHE-001')); return !/90\s*\/\s*100/.test(c); }));

  rapport.verifier('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
});
