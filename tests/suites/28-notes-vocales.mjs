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

  rapport.verifier('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
});
