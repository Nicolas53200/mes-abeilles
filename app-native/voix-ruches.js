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

  // Distance d'édition (Levenshtein) entre deux mots normalisés.
  function distanceMots(a, b) {
    a = a || ""; b = b || "";
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (!la) return lb; if (!lb) return la;
    var ligne = [], i, j;
    for (j = 0; j <= lb; j++) ligne[j] = j;
    for (i = 1; i <= la; i++) {
      var prec = ligne[0]; ligne[0] = i;
      for (j = 1; j <= lb; j++) {
        var tmp = ligne[j];
        ligne[j] = Math.min(
          ligne[j] + 1,            // suppression
          ligne[j - 1] + 1,        // insertion
          prec + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1) // substitution
        );
        prec = tmp;
      }
    }
    return ligne[lb];
  }

  // Tolérance d'erreur selon la longueur du mot (Vosk peut mal transcrire un
  // nom propre : « coline » entendu « colline », « câline »…).
  function toleranceMot(mot) {
    var L = mot.length;
    if (L <= 3) return 0;   // trop court : exact seulement (évite les faux positifs)
    if (L <= 5) return 1;
    if (L <= 8) return 2;
    return 3;
  }

  // Rapproche une clé de ruche (éventuellement en plusieurs mots) des mots
  // réellement entendus. Renvoie la distance totale si TOUS les mots de la clé
  // trouvent un mot proche, sinon null (pas de correspondance).
  // capTol borne la tolérance par mot. Sans marqueur « ruche », on reste strict
  // (capTol = 1 : homophones très proches seulement, pour éviter « la colonie »
  // ≈ « coline »). Avec marqueur, pleine tolérance.
  function distanceCle(cle, motsEntendus, capTol) {
    var motsCle = String(cle || "").split(" ").filter(Boolean);
    if (!motsCle.length || !motsEntendus.length) return null;
    if (capTol == null) capTol = Infinity;
    var total = 0;
    for (var i = 0; i < motsCle.length; i++) {
      var cw = motsCle[i], tol = Math.min(toleranceMot(cw), capTol), meilleur = Infinity;
      for (var j = 0; j < motsEntendus.length; j++) {
        var d = distanceMots(cw, motsEntendus[j]);
        if (d < meilleur) meilleur = d;
      }
      if (meilleur > tol) return null;
      total += meilleur;
    }
    return total;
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

    // La phrase ADRESSE-t-elle une ruche ? (sinon, pendant la dictée d'une
    // observation, on ne doit pas changer de ruche par erreur : « la colonie »
    // ne doit pas rouvrir la ruche « Coline »). Vrai si elle contient « ruche »,
    // un verbe d'ouverture, « numéro », OU si elle est très courte (le nom seul).
    var motsEntendus = n.split(" ").filter(Boolean);
    var marqueurAdresse = /(^|\s)(ruche|ruchette|commence|commencer|commencez|ouvre|ouvrir|ouvrez|passe|passer|passez|va|aller|numero)(\s|$)/.test(n);
    var estAdresse = marqueurAdresse || motsEntendus.length <= 2;
    if (!estAdresse) return { intent: "INCONNU", texte: n };

    // 1) Correspondance EXACTE (mot entier contenu dans la phrase) — prioritaire.
    var cand = null, bestLen = 0;
    (ruches || []).forEach(function (h) {
      clesRuche(h).forEach(function (cle) {
        var motif = cle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (contient(n, motif) && cle.length > bestLen) { bestLen = cle.length; cand = h; }
      });
    });
    if (cand) return { intent: "RUCHE", ruche: cand, texte: n };

    // 2) Correspondance APPROCHÉE : Vosk (dictée libre) peut mal transcrire un
    //    nom (« coline » → « colline », « câline »…). On rapproche par distance
    //    d'édition. On retient la ruche la plus proche (puis la clé la plus longue).
    var capTol = marqueurAdresse ? Infinity : 1;
    var best = null, bestDist = Infinity, bestCleLen = 0;
    (ruches || []).forEach(function (h) {
      clesRuche(h).forEach(function (cle) {
        var d = distanceCle(cle, motsEntendus, capTol);
        if (d == null) return;
        if (d < bestDist || (d === bestDist && cle.length > bestCleLen)) {
          bestDist = d; best = h; bestCleLen = cle.length;
        }
      });
    });
    if (best) return { intent: "RUCHE", ruche: best, texte: n, approx: true };
    return { intent: "INCONNU", texte: n };
  }

  // --- Lecture d'une visite à partir de la dictée (étape C2) ---
  // Tolérant aux fautes de transcription (ex. « couvain » entendu « cousin »).
  // Ne renvoie QUE les cases reconnues, avec les valeurs EXACTES des menus.
  function analyserVisite(texte) {
    var n = normaliser(texte);
    var out = {};
    var a = function (re) { return re.test(n); };
    var present = function (re) { return re.test(n); };

    // Reine (présence) et Reine vue
    var reineLa = /\breine\b/.test(n);
    var absente = a(/(pas de reine|absence de reine|reine absente|orpheline)/);
    if (absente) out.reine = "Non";
    if (reineLa) {
      var vuNeg = a(/(pas vu|pas vue|pas apercu|pas apercue|non vue|non vu|pas trouve|pas trouvee|pas pu voir|jamais vu)/);
      // on tolère des mots intercalés : « reine est vue », « j'ai vu la reine »…
      var vuPos = a(/reine[a-z ]{0,12}(vue|vu|apercue|apercu|trouvee|trouve)/) || a(/(vu|vue|apercu|apercue|trouve|trouvee)[a-z ]{0,12}reine/);
      if (vuNeg) out.reineVue = "Non";
      else if (vuPos) { out.reineVue = "Oui"; if (!absente) out.reine = "Oui"; }
      if (!absente && a(/reine[a-z ]{0,12}(marquee|presente)/)) out.reine = "Oui";
    }

    // Ponte
    if (present(/\b(ponte|pond|oeufs)\b/)) {
      if (a(/(pas de ponte|aucune ponte|ponte absente|absence de ponte|ne pond pas|pas d oeufs)/)) out.ponte = "Absente";
      else if (a(/(faible ponte|ponte faible|peu de ponte|petite ponte|ponte reduite|ponte en baisse)/)) out.ponte = "Faible";
      else if (a(/(ponte a verifier|a verifier)/)) out.ponte = "À vérifier";
      else if (a(/(bonne ponte|belle ponte|ponte normale|ponte reguliere|bien pondu|beaucoup d oeufs|grosse ponte|ponte)/)) out.ponte = "Normale";
    }

    // Couvain (tolère « cousin », « couvin »)
    if (present(/\b(couvain|cousin|couvin)\b/)) {
      if (a(/(pas de (couvain|cousin|couvin)|(couvain|cousin|couvin) absent|absence de (couvain|cousin|couvin))/)) out.couvain = "Absent";
      else if (a(/(beaucoup de (couvain|cousin|couvin)|(couvain|cousin|couvin) abondant|abondant)/)) out.couvain = "Abondant";
      else if (a(/(peu de (couvain|cousin|couvin)|(couvain|cousin|couvin) faible|faible (couvain|cousin|couvin))/)) out.couvain = "Faible";
      else out.couvain = "Normal";
    }

    // Cellules royales
    if (a(/(cellule royale|cellules royales|cellule de reine|cellules de reine|cellule royale)/)) {
      out.cellules = a(/(a surveiller|surveiller)/) ? "À surveiller" : "Oui";
    }

    // Population / force
    if (present(/\b(population|colonie|force|abeilles|essaim)\b/)) {
      if (a(/(forte|belle|nombreuse|populeuse|beaucoup d abeilles|pleine d abeilles)/)) out.force = "Forte";
      else if (a(/(moyenne|correcte|moyen|normale)/)) out.force = "Moyenne";
      else if (a(/(faible|petite|peu d abeilles|faiblarde|clairsemee|clairseme)/)) out.force = "Faible";
    }

    // Réserves de miel
    if (present(/\b(reserve|reserves|miel|provisions)\b/)) {
      if (a(/(pas de reserve|peu de reserve|faible reserve|reserves faibles|faibles reserves|peu de miel|pas beaucoup de miel|pas de miel|manque de miel)/)) out.reserves = "Faibles";
      else if (a(/(reserves moyennes|moyennes reserves|reserve moyenne|moyen)/)) out.reserves = "Moyennes";
      else if (a(/(bonnes reserves|reserves bonnes|beaucoup de miel|bien de miel|reserves correctes|plein de miel|bonne reserve|pleine de miel)/)) out.reserves = "Bonnes";
    }

    // Pollen
    if (present(/\bpollen\b/)) {
      if (a(/(pas de pollen|peu de pollen|faible pollen|pollen faible)/)) out.pollen = "Faible";
      else if (a(/(beaucoup de pollen|pollen abondant|abondant)/)) out.pollen = "Abondant";
      else out.pollen = "Normal";
    }

    // Varroa
    if (present(/\b(varroa|varroas|varoa)\b/)) {
      if (a(/(traitement|traiter)/)) out.varroa = "Traitement à prévoir";
      else if (a(/(beaucoup de varroa|forte|infestation|presence forte|infeste)/)) out.varroa = "Présence forte";
      else if (a(/(un peu|quelques|faible|presence faible)/)) out.varroa = "Présence faible";
      else if (a(/(pas de varroa|comptage|propre|rien|ok)/)) out.varroa = "Comptage OK";
    }

    // Frelons
    if (present(/\b(frelon|frelons|vespa|asiatique)\b/)) {
      if (a(/(piege pose)/)) out.frelons = "Piège posé";
      else if (a(/(piege a poser|poser un piege|mettre un piege)/)) out.frelons = "Piège à poser";
      else if (a(/(beaucoup|forte pression|nombreux|invasion|pression)/)) out.frelons = "Forte pression";
      else out.frelons = "Quelques-uns";
    }

    return out;
  }

  // Petit correcteur de fautes de transcription fréquentes et spécifiques à
  // l'apiculture (mots quasi jamais employés autrement dans ce contexte).
  // Conserve la casse d'origine simple ; ne touche qu'à des mots ciblés.
  var CORRECTIONS = {
    "cousin": "couvain", "cousins": "couvain", "couvin": "couvain", "couvint": "couvain",
    "varroas": "varroa", "varoa": "varroa", "varoas": "varroa",
    "aces": "acariens"
  };
  function corrigerApiculture(texte) {
    return String(texte == null ? "" : texte).replace(/[A-Za-zàâäéèêëîïôöùûüç]+/g, function (m) {
      var c = CORRECTIONS[m.toLowerCase()];
      return c ? c : m;
    });
  }

  return {
    nombreEnMots: nombreEnMots,
    normaliser: normaliser,
    numeroDeRuche: numeroDeRuche,
    clesRuche: clesRuche,
    construireGrammaire: construireGrammaire,
    analyser: analyser,
    analyserVisite: analyserVisite,
    corrigerApiculture: corrigerApiculture
  };
});
