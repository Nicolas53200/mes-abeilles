/* Bloc-notes vocal (étape C1 du mode vocal). On vérifie l'écriture sur la ruche
   (demarrerNoteVocale / ajouterNoteVocale), l'affichage (renderNotesVocales) et
   la persistance. Les fonctions vivent dans index.html ; l'addon vocal natif
   les appelle. La version web ne les déclenche jamais (bloc vide = invisible). */

import { executerSuite, amorcer, RUCHER_TYPE } from '../lib/harness.mjs';

export default () => executerSuite('Bloc-notes vocal', async ({ page, origine, rapport, erreurs }) => {
  await amorcer(page, RUCHER_TYPE);
  await page.goto(origine);
  await page.waitForTimeout(800);

  rapport.section('Les fonctions existent');
  rapport.verifier('demarrerNoteVocale', await page.evaluate(() => typeof demarrerNoteVocale === 'function'));
  rapport.verifier('ajouterNoteVocale', await page.evaluate(() => typeof ajouterNoteVocale === 'function'));
  rapport.verifier('renderNotesVocales', await page.evaluate(() => typeof renderNotesVocales === 'function'));

  rapport.section('Bloc vide = invisible (rien en web tant qu\'aucune note)');
  rapport.verifier('ruche sans note → chaîne vide',
    await page.evaluate(() => renderNotesVocales({ code: 'X', name: 'X' }) === ''));

  rapport.section('Démarrer une entrée datée puis dicter');
  const ent = await page.evaluate(() => {
    demarrerNoteVocale('RUCHE-001');
    const h = trouverRucheParCode('RUCHE-001');
    const s = h.notesVocales[h.notesVocales.length - 1];
    return { nb: h.notesVocales.length, date: s.date, texte: s.texte };
  });
  rapport.verifier('une entrée créée', ent.nb === 1, String(ent.nb));
  rapport.verifier('entrée horodatée (AAAA-MM-JJTHH:MM)', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(ent.date || ''), ent.date);
  rapport.verifier('texte vide au départ', ent.texte === '');

  const apres = await page.evaluate(() => {
    ajouterNoteVocale('RUCHE-001', 'reine vue');
    ajouterNoteVocale('RUCHE-001', 'ponte normale');
    const h = trouverRucheParCode('RUCHE-001');
    return h.notesVocales[h.notesVocales.length - 1].texte;
  });
  rapport.verifier('les paroles s\'accumulent', apres === 'reine vue ponte normale', apres);

  rapport.section('Affichage du bloc');
  const html = await page.evaluate(() => renderNotesVocales(trouverRucheParCode('RUCHE-001')));
  rapport.verifier('contient le titre « Notes vocales »', /Notes vocales/.test(html));
  rapport.verifier('affiche les paroles dictées', /reine vue ponte normale/.test(html));

  rapport.section('Persistance (saveState)');
  const persiste = await page.evaluate(() => {
    try {
      const brut = localStorage.getItem('mesAbeilles_data_v1');
      if (!brut) return false;
      const d = JSON.parse(brut);
      const h = (d.hives || []).find(x => x.code === 'RUCHE-001');
      return !!(h && Array.isArray(h.notesVocales) && h.notesVocales.some(s => /reine vue/.test(s.texte || '')));
    } catch (e) { return false; }
  });
  rapport.verifier('les notes sont bien sauvegardées', persiste);

  rapport.section('Nouvelle entrée = nouvelle session datée');
  const deux = await page.evaluate(() => {
    demarrerNoteVocale('RUCHE-001');
    return trouverRucheParCode('RUCHE-001').notesVocales.length;
  });
  rapport.verifier('seconde entrée créée', deux === 2, String(deux));

  rapport.section('Remplissage de la visite à la voix (étape C2)');
  rapport.verifier('majVisiteVocale existe', await page.evaluate(() => typeof majVisiteVocale === 'function'));

  const vis = await page.evaluate(() => {
    const faits = majVisiteVocale('RUCHE-002', { reineVue: 'Oui', ponte: 'Faible', couvain: 'Abondant' });
    const h = trouverRucheParCode('RUCHE-002');
    const v = h.visites.find(x => x.vocale);
    return { faits, reineVue: v && v.reineVue, ponte: v && v.ponte, couvain: v && v.couvain, aScore: !!(v && v.score !== undefined), vocale: v && v.vocale };
  });
  rapport.verifier('une visite vocale est créée', vis.vocale === true);
  rapport.verifier('cases appliquées (reineVue/ponte/couvain)', vis.reineVue === 'Oui' && vis.ponte === 'Faible' && vis.couvain === 'Abondant', JSON.stringify(vis));
  rapport.verifier('les cases NON dictées restent « Non renseigné » (rien d\'inventé)',
    await page.evaluate(() => { const v = trouverRucheParCode('RUCHE-002').visites.find(x => x.vocale); return v.force === 'Non renseigné' && v.reserves === 'Non renseigné' && v.varroa === 'Non renseigné'; }));
  rapport.verifier('un score est calculé', vis.aScore === true);
  rapport.verifier('cases remplies renvoyées', Array.isArray(vis.faits) && vis.faits.length === 3, JSON.stringify(vis.faits));

  const memeVisite = await page.evaluate(() => {
    const avant = trouverRucheParCode('RUCHE-002').visites.filter(x => x.vocale).length;
    majVisiteVocale('RUCHE-002', { force: 'Faible' });
    const h = trouverRucheParCode('RUCHE-002');
    return { nb: h.visites.filter(x => x.vocale).length, force: h.visites.find(x => x.vocale).force, avant };
  });
  rapport.verifier('la même visite du jour est complétée (pas de doublon)', memeVisite.nb === 1 && memeVisite.force === 'Faible', JSON.stringify(memeVisite));

  rapport.section('Affichage de la visite dictée sur la fiche');
  rapport.verifier('renderVisiteVocale existe', await page.evaluate(() => typeof renderVisiteVocale === 'function'));
  rapport.verifier('sans visite vocale → vide',
    await page.evaluate(() => renderVisiteVocale({ code: 'ZZ', visites: [] }) === ''));
  const htmlVis = await page.evaluate(() => renderVisiteVocale(trouverRucheParCode('RUCHE-002')));
  rapport.verifier('affiche le titre et une valeur dictée', /Visite dictée/.test(htmlVis) && /Abondant/.test(htmlVis), htmlVis.slice(0, 60));
  rapport.verifier('les lignes non dictées affichent « Non renseigné ce jour »', /Non renseigné ce jour/.test(htmlVis));

  rapport.section('Renommer une ruche');
  rapport.verifier('renommerRuche existe', await page.evaluate(() => typeof renommerRuche === 'function'));
  const nouveauNom = await page.evaluate(() => {
    window.prompt = () => 'Ruche des Tilleuls';
    renommerRuche('RUCHE-001');
    return trouverRucheParCode('RUCHE-001').name;
  });
  rapport.verifier('le nom est bien changé', nouveauNom === 'Ruche des Tilleuls', nouveauNom);
  const nomVide = await page.evaluate(() => {
    window.prompt = () => '   ';
    window.alert = () => {};
    renommerRuche('RUCHE-001');
    return trouverRucheParCode('RUCHE-001').name;
  });
  rapport.verifier('un nom vide est refusé (inchangé)', nomVide === 'Ruche des Tilleuls', nomVide);
  const nomAnnule = await page.evaluate(() => {
    window.prompt = () => null;
    renommerRuche('RUCHE-001');
    return trouverRucheParCode('RUCHE-001').name;
  });
  rapport.verifier('annuler ne change rien', nomAnnule === 'Ruche des Tilleuls', nomAnnule);

  rapport.verifier('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
});
