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

  rapport.verifier('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
});
