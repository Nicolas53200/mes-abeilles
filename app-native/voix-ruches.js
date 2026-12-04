/* Mes Abeilles — Mode Rucher · logique des commandes vocales (étape B)
 *
 * Logique PURE (aucun accès au micro, au DOM ou à Capacitor) : construction de
 * la grammaire restreinte à partir des ruches, et interprétation de ce que
 * Vosk renvoie. Écrit en UMD pour être à la fois :
 *   - chargé comme script classique dans la WebView (expose window.VoixRuches),
 *   - requis dans Node pour les tests (module.exports).
 *
 * Principe : on parle naturellement ; Vosk, limité à la grammaire, rapproche
 * la parole des phrases attendues ; on retrouve ensuite la ruche ou la commande.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.VoixRuches = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var UNITES = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
    "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix sept", "dix huit", "dix neuf"];

  // Nombre -> mots français (0 à 999), en minuscules sans trait d'union
  // (Vosk renvoie les mots séparés par des espaces).
  function nombreEnMots(n) {
    n = parseInt(n, 10);
    if (!isFinite(n) || n < 0) return "";
    if (n === 0) return "zero";
    function sousCent(x) {
      if (x < 20) return UNITES[x];
      if (x < 70) {
        var d = Math.floor(x / 10), r = x % 10;
        var base = { 2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante" }[d];
        if (r === 0) return base;
        if (r === 1) return base + " et un";
        return base + " " + UNITES[r];
      }
      if (x < 80) { // 70..79
        if (x === 71) return "soixante et onze";
        return "soixante " + UNITES[x - 60];
      }
      if (x < 90) { // 80..89
        return x === 80 ? "quatre vingt" : "quatre vingt " + UNITES[x - 80];
      }
      return "quatre vingt " + UNITES[x - 80]; // 90..99
    }
    if (n < 100) return sousCent(n);
    var c = Math.floor(n / 100), rem = n % 100;
    var centaine = c === 1 ? "cent" : UNITES[c] + " cent";
    return rem === 0 ? centaine : centaine + " " + sousCent(rem);
  }

  // Minuscules, sans accents, sans ponctuation, espaces compactés.
  function normaliser(t) {
    return String(t == null ? "" : t)
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Numéro d'une ruche : 1er nombre trouvé dans le code puis dans le nom.
  function numeroDeRuche(h) {
    if (!h) return null;
    var m = String(h.code || "").match(/(\d+)/) || String(h.name || "").match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }

  // Clés distinctives d'une ruche pour la reconnaissance (mots du numéro + nom).
  function clesRuche(h) {
    var cles = [];
    var num = numeroDeRuche(h);
    if (num != null) cles.push(normaliser(nombreEnMots(num)));
    var nom = normaliser(h && h.name).replace(/^ruche(tte)?\s+/, "");
    if (nom) cles.push(nom);
    return cles.filter(Boolean);
  }

  var PREFIXES = ["ruche", "la ruche", "commence la ruche", "commencer la ruche",
    "passe a la ruche", "passer a la ruche", "ouvre la ruche", "va a la ruche", "ruche numero"];

  var COMMANDES = ["pause", "mettre en pause", "en pause", "reprendre", "reprends", "continuer",
    "arreter", "arrete", "stop", "terminer", "termine", "terminer la ruche", "fermer",
    "ruche suivante", "suivante", "annuler", "retour", "accueil"];

  // Grammaire restreinte transmise à Vosk (start({ grammar })).
  function construireGrammaire(ruches) {
    var phrases = [];
    (ruches || []).forEach(function (h) {
      var num = numeroDeRuche(h);
      var parts = [];
      if (num != null) parts.push(normaliser(nombreEnMots(num)));
      var nom = normaliser(h && h.name).replace(/^ruche(tte)?\s+/, "");
      if (nom) parts.push(nom);
      parts.forEach(function (p) {
        if (!p) return;
        phrases.push(p);
        phrases.push("ruche " + p);
        PREFIXES.forEach(function (pre) { phrases.push(pre + " " + p); });
      });
    });
    phrases = phrases.concat(COMMANDES);
    phrases.push("[unk]"); // laisse Vosk répondre [unk] hors grammaire
    var vus = {}, out = [];
    phrases.forEach(function (p) {
      p = (p || "").trim();
      if (p && !vus[p]) { vus[p] = 1; out.push(p); }
    });
    return out;
  }

  function contient(n, motif) {
    return new RegExp("(^|\\s)(" + motif + ")($|\\s)").test(n);
  }

  // Interprète le texte reconnu -> intention + éventuelle ruche.
  function analyser(texte, ruches) {
    var n = normaliser(texte);
    if (!n) return { intent: "INCONNU", texte: n };
    // Synonymes volontairement larges : chaque apiculteur parle à sa façon.
    // L'ordre compte : on teste « reprendre » et « suivante » avant « pause ».
    if (contient(n, "reprendre|reprends|reprend|on reprend|on continue|continuer|continue|c est reparti|vas y|allez y")) return { intent: "REPRENDRE", texte: n };
    if (contient(n, "ruche suivante|la suivante|passe a la suivante|prochaine ruche|la prochaine|ruche d apres|suivante")) return { intent: "SUIVANTE", texte: n };
    // « terminer », « stop », « attends »… = mettre en pause (le micro ne se
    // coupe jamais ; seul le bouton Arrêter stoppe vraiment).
    if (contient(n, "mettre en pause|en pause|pause|attends|attendez|une minute|une seconde|stop|arrete|arreter|terminer|termine|j ai fini|c est termine")) return { intent: "PAUSE", texte: n };
    if (contient(n, "annuler")) return { intent: "ANNULER", texte: n };

    var cand = null, bestLen = 0;
    (ruches || []).forEach(function (h) {
      clesRuche(h).forEach(function (cle) {
        var motif = cle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (contient(n, motif) && cle.length > bestLen) { bestLen = cle.length; cand = h; }
      });
    });
    if (cand) return { intent: "RUCHE", ruche: cand, texte: n };
    return { intent: "INCONNU", texte: n };
  }

  return {
    nombreEnMots: nombreEnMots,
    normaliser: normaliser,
    numeroDeRuche: numeroDeRuche,
    clesRuche: clesRuche,
    construireGrammaire: construireGrammaire,
    analyser: analyser
  };
});
