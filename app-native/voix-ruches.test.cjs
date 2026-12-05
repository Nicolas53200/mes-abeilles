/* Tests de la logique des commandes vocales (voix-ruches.js).
 * Lancement : node app-native/voix-ruches.test.cjs
 * Pur Node, sans navigateur : teste nombres, grammaire et interprétation. */
const V = require("./voix-ruches.js");

let ok = 0, ko = 0;
function t(label, cond, detail) {
  if (cond) { ok++; console.log("  ✅ " + label); }
  else { ko++; console.log("  ❌ " + label + (detail !== undefined ? "  → " + JSON.stringify(detail) : "")); }
}

console.log("Nombres en mots");
t("1 → un", V.nombreEnMots(1) === "un");
t("12 → douze", V.nombreEnMots(12) === "douze");
t("16 → seize", V.nombreEnMots(16) === "seize");
t("17 → dix sept", V.nombreEnMots(17) === "dix sept");
t("21 → vingt et un", V.nombreEnMots(21) === "vingt et un");
t("22 → vingt deux", V.nombreEnMots(22) === "vingt deux");
t("31 → trente et un", V.nombreEnMots(31) === "trente et un");
t("70 → soixante dix", V.nombreEnMots(70) === "soixante dix");
t("71 → soixante et onze", V.nombreEnMots(71) === "soixante et onze");
t("80 → quatre vingt", V.nombreEnMots(80) === "quatre vingt");
t("91 → quatre vingt onze", V.nombreEnMots(91) === "quatre vingt onze");
t("112 → cent douze", V.nombreEnMots(112) === "cent douze", V.nombreEnMots(112));

console.log("Numéro de ruche");
t("RUCHE-012 → 12", V.numeroDeRuche({ code: "RUCHE-012" }) === 12);
t("nom avec nombre → 7", V.numeroDeRuche({ name: "Essaim 7" }) === 7);

const ruches = [
  { code: "RUCHE-012", name: "Ruche 12" },
  { code: "CGM-01", name: "Ruche du Chêne" },
  { code: "RUCHE-112", name: "Ruche 112" }
];

console.log("Grammaire");
const g = V.construireGrammaire(ruches);
t("contient « ruche douze »", g.includes("ruche douze"), g.slice(0, 8));
t("contient « commence la ruche douze »", g.includes("commence la ruche douze"));
t("contient le nom « du chene »", g.includes("du chene") || g.some(p => p.indexOf("du chene") >= 0));
t("contient les commandes", g.includes("pause") && g.includes("terminer") && g.includes("reprendre"));
t("contient [unk]", g.includes("[unk]"));
t("pas de doublon", g.length === new Set(g).size);

console.log("Interprétation (on parle naturellement)");
function a(txt) { return V.analyser(txt, ruches); }
t("« commence la ruche douze » → RUCHE 12", (() => { const r = a("commence la ruche douze"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-012"; })());
t("« ruche douze » → RUCHE 12", a("ruche douze").ruche && a("ruche douze").ruche.code === "RUCHE-012");
t("« passe a la ruche du chene » → CGM-01", (() => { const r = a("passe a la ruche du chene"); return r.intent === "RUCHE" && r.ruche.code === "CGM-01"; })());
t("« ruche cent douze » → RUCHE 112 (pas 12)", (() => { const r = a("ruche cent douze"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-112"; })(), a("ruche cent douze").ruche && a("ruche cent douze").ruche.code);
t("« mettre en pause » → PAUSE", a("mettre en pause").intent === "PAUSE");
t("« pause » → PAUSE", a("pause").intent === "PAUSE");
t("« terminer » → PAUSE (synonyme)", a("terminer").intent === "PAUSE", a("terminer").intent);
t("« terminé » → PAUSE (accent)", a("terminé").intent === "PAUSE", a("terminé").intent);
t("« stop » → PAUSE", a("stop").intent === "PAUSE");
t("« attends » → PAUSE", a("attends").intent === "PAUSE");
t("« une minute » → PAUSE", a("une minute").intent === "PAUSE");
t("« reprendre » → REPRENDRE", a("reprendre").intent === "REPRENDRE");
t("« on reprend » → REPRENDRE", a("on reprend").intent === "REPRENDRE");
t("« vas-y » → REPRENDRE", a("vas-y").intent === "REPRENDRE", a("vas-y").intent);
t("« continue » → REPRENDRE", a("continue").intent === "REPRENDRE");
t("« ruche suivante » → SUIVANTE", a("ruche suivante").intent === "SUIVANTE");
t("« la prochaine » → SUIVANTE", a("la prochaine").intent === "SUIVANTE");
t("« annuler » → ANNULER", a("annuler").intent === "ANNULER");
t("« il fait beau aujourd'hui » → INCONNU", a("il fait beau aujourd'hui").intent === "INCONNU");
t("texte vide → INCONNU", a("").intent === "INCONNU");

console.log("Reconnaissance d'un nom propre (tolérante à la transcription Vosk)");
const ruchesNom = [
  { code: "RUCHE-021", name: "Coline" },
  { code: "RUCHE-022", name: "Louise" },
  { code: "RUCHE-023", name: "Ruche du Chêne" }
];
function an(txt) { return V.analyser(txt, ruchesNom); }
t("« coline » (exact) → RUCHE Coline", (() => { const r = an("coline"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-021"; })(), an("coline"));
t("« colline » (mal transcrit) → RUCHE Coline", (() => { const r = an("colline"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-021"; })(), an("colline"));
t("« câline » (mal transcrit) → RUCHE Coline", (() => { const r = an("câline"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-021"; })(), an("câline"));
t("« ruche coline » → RUCHE Coline", (() => { const r = an("ruche coline"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-021"; })());
t("« commence la ruche louise » → RUCHE Louise", (() => { const r = an("commence la ruche louise"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-022"; })());
t("« ruchette louise » → RUCHE Louise", (() => { const r = an("ruchette louise"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-022"; })(), an("ruchette louise"));
// Non-confusion : en pleine dictée (phrase longue sans « ruche »), on NE change
// PAS de ruche même si un mot ressemble à un nom.
t("« la colonie est forte et belle » (dictée) → PAS de changement de ruche", an("la colonie est forte et belle").intent === "INCONNU", an("la colonie est forte et belle"));
t("« beaucoup de couvain normal » (dictée) → INCONNU", an("beaucoup de couvain normal").intent === "INCONNU", an("beaucoup de couvain normal"));
t("« la colonie » (court, sans ruche) → PAS Coline (flou strict)", an("la colonie").intent === "INCONNU", an("la colonie"));
// Mais avec le mot « ruche », on accepte le rapprochement même imparfait.
t("« ruche colonie » (avec marqueur) → RUCHE Coline", (() => { const r = an("ruche colonie"); return r.intent === "RUCHE" && r.ruche.code === "RUCHE-021"; })(), an("ruche colonie"));

console.log("Lecture d'une visite (étape C2, tolérante aux fautes)");
function av(txt) { return V.analyserVisite(txt); }
function champ(txt, cle, val) {
  var r = av(txt);
  t("« " + txt + " » → " + cle + "=" + val, r[cle] === val, JSON.stringify(r));
}
champ("la reine est vue", "reineVue", "Oui");
champ("la reine est vue", "reine", "Oui");
champ("pas vu la reine", "reineVue", "Non");
champ("ruche orpheline", "reine", "Non");
champ("belle ponte", "ponte", "Normale");
champ("ponte faible", "ponte", "Faible");
champ("pas de ponte", "ponte", "Absente");
champ("beaucoup de couvain", "couvain", "Abondant");
champ("beaucoup de cousin", "couvain", "Abondant");         // faute de transcription
champ("peu de couvain", "couvain", "Faible");
champ("pas de couvain", "couvain", "Absent");
champ("colonie forte", "force", "Forte");
champ("population faible", "force", "Faible");
champ("bonnes réserves", "reserves", "Bonnes");
champ("peu de miel", "reserves", "Faibles");
champ("beaucoup de pollen", "pollen", "Abondant");
champ("cellules royales à surveiller", "cellules", "À surveiller");
champ("il faut traiter le varroa", "varroa", "Traitement à prévoir");
champ("présence de frelons", "frelons", "Quelques-uns");

console.log("  (combinaison et non-confusion)");
var c1 = av("reine vue, belle ponte, beaucoup de couvain, colonie forte, bonnes réserves");
t("phrase complète : 5 cases",
  c1.reineVue === "Oui" && c1.ponte === "Normale" && c1.couvain === "Abondant" && c1.force === "Forte" && c1.reserves === "Bonnes",
  JSON.stringify(c1));
t("« ponte faible » ne touche PAS la force", av("ponte faible").force === undefined, JSON.stringify(av("ponte faible")));
t("« il fait beau » → aucune case", Object.keys(av("il fait beau")).length === 0, JSON.stringify(av("il fait beau")));

console.log("\n" + (ko === 0 ? "✅ " + ok + " contrôles passés." : "❌ " + ko + " échec(s) sur " + (ok + ko)));
process.exit(ko === 0 ? 0 : 1);
