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

console.log("\n" + (ko === 0 ? "✅ " + ok + " contrôles passés." : "❌ " + ko + " échec(s) sur " + (ok + ko)));
process.exit(ko === 0 ? 0 : 1);
