/* Mes Abeilles — Mode Rucher · vocal (étapes A + B + C1)
 *
 * Addon NATIF UNIQUEMENT (injecté dans la COPIE www/index.html au build, jamais
 * dans le site web). Bouton flottant + écran superposé ; ne modifie rien de
 * Mes Abeilles.
 *
 * Modèle (simple et robuste) :
 *  - On nomme une ruche EXISTANTE (« ruche douze », « commence la ruche du
 *    chêne »…) → sa fiche s'ouvre, une entrée datée démarre, on y enregistre.
 *  - On dicte des observations → tout va dans le BLOC-NOTES de la ruche active.
 *  - « terminé / pause / stop / attends »… → clôt la ruche en cours (plus
 *    d'enregistrement) MAIS l'écoute continue.
 *  - « reprendre / continue »… → reprend la ruche précédente.
 *  - Le micro ne se coupe JAMAIS tout seul : seul le bouton « Arrêter » stoppe.
 *  - Confirmation orale (voix système) avec anti-écho par CONTENU : l'app
 *    n'ignore que ses propres mots, jamais ceux de l'apiculteur.
 *
 * Interprétation : voix-ruches.js (testée). Écriture des notes : fonctions
 * demarrerNoteVocale / ajouterNoteVocale (dans index.html).
 */
(function () {
  "use strict";

  function estNatif() {
    try { return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform()); }
    catch (e) { return false; }
  }
  function pluginVosk() {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Vosk) || null; }
    catch (e) { return null; }
  }
  if (!estNatif()) return;

  var VR = window.VoixRuches || null;
  var MODELE = "vosk-model-small-fr-0.22";
  var modeleCharge = false, enEcoute = false, handles = [];
  var rucheActive = null;   // ruche dont on enregistre les notes (ou null)
  var derniereRuche = null; // dernière ruche travaillée (pour « reprendre »)
  var enPause = false;      // true = prise de notes GELÉE (micro toujours allumé)

  function etatHives() {
    try { var s = (typeof state !== "undefined") ? state : (window.state || null); return (s && Array.isArray(s.hives)) ? s.hives : []; }
    catch (e) { return []; }
  }
  function hiveParCode(code) { return etatHives().filter(function (h) { return h.code === code; })[0] || null; }
  function ouvrirRuche(code) {
    try { if (typeof openHive === "function") { openHive(code); if (typeof setHiveSection === "function") setHiveSection("resume"); return true; } } catch (e) {}
    return false;
  }
  function noteDemarrer(code) { try { if (typeof demarrerNoteVocale === "function") demarrerNoteVocale(code); } catch (e) {} }
  function noteAjouter(code, texte) { try { if (typeof ajouterNoteVocale === "function") ajouterNoteVocale(code, texte); } catch (e) {} }

  // ---- bip ----
  var actx = null;
  function bip(freq) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq || 660; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.14, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.18);
      o.start(); o.stop(actx.currentTime + 0.18);
    } catch (e) {}
  }

  // ---- confirmation orale + anti-écho PAR CONTENU ----
  // On mémorise ce que l'app vient de dire ; on n'ignore une phrase reconnue
  // QUE si elle correspond à cet écho (jamais les vraies paroles de l'apiculteur).
  var echos = [];
  function parler(txt) {
    try {
      var n = (VR && VR.normaliser) ? VR.normaliser(txt) : String(txt).toLowerCase();
      if (n) echos.push({ n: n, exp: Date.now() + 4000 });
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
        var u = new window.SpeechSynthesisUtterance(String(txt));
        u.lang = "fr-FR"; u.rate = 1.05;
        window.speechSynthesis.speak(u);
      }
    } catch (e) {}
  }
  function estEcho(n) {
    var t = Date.now();
    echos = echos.filter(function (e) { return e.exp > t; });
    for (var i = 0; i < echos.length; i++) {
      var e = echos[i].n;
      if (n === e || n.indexOf(e) >= 0 || e.indexOf(n) >= 0) { echos.splice(i, 1); return true; }
    }
    return false;
  }

  var css = [
    "#mr-fab{position:fixed;right:16px;bottom:96px;z-index:99998;width:60px;height:60px;border-radius:50%;border:0;",
    "background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04;font-size:26px;box-shadow:0 6px 18px rgba(0,0,0,.3)}",
    "#mr-fab.ecoute{animation:mrpulse 1.1s infinite}",
    "@keyframes mrpulse{0%{box-shadow:0 0 0 0 rgba(255,122,24,.6)}70%{box-shadow:0 0 0 16px rgba(255,122,24,0)}100%{box-shadow:0 0 0 0 rgba(255,122,24,0)}}",
    "#mr-overlay{position:fixed;inset:0;z-index:99999;background:#0f1b2d;color:#fff;display:none;flex-direction:column;padding:16px;box-sizing:border-box;font-family:inherit}",
    "#mr-overlay.ouvert{display:flex}",
    "#mr-overlay h2{margin:2px 0;font-size:19px}#mr-sub{color:#cbd5e1;font-size:12px;margin-bottom:8px}",
    "#mr-statut{font-weight:700;margin:4px 0;min-height:22px}",
    "#mr-zone{background:rgba(255,255,255,.06);border-radius:12px;padding:12px;font-size:18px;line-height:1.4;min-height:48px}",
    "#mr-partiel{color:#9fb3c8;font-style:italic}#mr-final{color:#fff;font-weight:600}",
    "#mr-ruche{color:#ffd24a;font-weight:800;margin:6px 0;min-height:20px}",
    "#mr-journal{flex:1;overflow:auto;margin-top:8px;background:rgba(0,0,0,.2);border-radius:12px;padding:10px;font-size:14px}",
    ".mr-ligne{padding:3px 0;border-bottom:1px solid rgba(255,255,255,.06)}",
    ".mr-btn{border:0;border-radius:14px;padding:15px;font-size:16px;font-weight:800;margin-top:8px}",
    ".mr-go{background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04}",
    ".mr-stop{background:#ef4444;color:#fff}.mr-sec{background:transparent;color:#cbd5e1;border:1px solid #334155}",
    ".mr-row{display:flex;gap:8px}.mr-row .mr-btn{flex:1}"
  ].join("");

  function injecterStyle() {
    if (document.getElementById("mr-style")) return;
    var s = document.createElement("style"); s.id = "mr-style"; s.textContent = css; document.head.appendChild(s);
  }

  function construireUI() {
    injecterStyle();
    var fab = document.createElement("button");
    fab.id = "mr-fab"; fab.textContent = "🎙️"; fab.setAttribute("aria-label", "Mode Rucher vocal");
    fab.addEventListener("click", ouvrir); document.body.appendChild(fab);

    var ov = document.createElement("div"); ov.id = "mr-overlay";
    ov.innerHTML =
      '<h2>🎙️ Mode Rucher</h2>' +
      '<div id="mr-sub">Nommez une ruche (« ruche douze »), puis dictez. « terminé » clôt la ruche (l\'écoute continue). Seul « Arrêter » stoppe le micro.</div>' +
      '<div id="mr-statut">Prêt.</div>' +
      '<div id="mr-ruche"></div>' +
      '<div id="mr-zone"><span id="mr-final"></span> <span id="mr-partiel"></span></div>' +
      '<div id="mr-journal"></div>' +
      '<button class="mr-btn mr-go" id="mr-go">🎙️ Démarrer la dictée</button>' +
      '<div class="mr-row"><button class="mr-btn mr-sec" id="mr-pause">⏸ Pause</button><button class="mr-btn mr-sec" id="mr-reprendre">▶️ Reprendre</button></div>' +
      '<div class="mr-row"><button class="mr-btn mr-stop" id="mr-stop">⏹ Arrêter</button><button class="mr-btn mr-sec" id="mr-fermer">Fermer</button></div>';
    document.body.appendChild(ov);

    document.getElementById("mr-go").addEventListener("click", demarrer);
    document.getElementById("mr-pause").addEventListener("click", mettreEnPause);
    document.getElementById("mr-reprendre").addEventListener("click", reprendre);
    document.getElementById("mr-stop").addEventListener("click", arreter);
    document.getElementById("mr-fermer").addEventListener("click", fermer);
  }

  function statut(t) { var e = document.getElementById("mr-statut"); if (e) e.textContent = t; }
  function majRuche() {
    var e = document.getElementById("mr-ruche"); if (!e) return;
    if (enPause) { e.textContent = "⏸ EN PAUSE — rien n'est enregistré"; return; }
    if (rucheActive) { var h = hiveParCode(rucheActive); e.textContent = "📝 Notes en cours : " + ((h && h.name) || rucheActive); }
    else e.textContent = "— aucune ruche en cours (nommez-en une) —";
  }
  function setFinal(t) { var e = document.getElementById("mr-final"); if (e) e.textContent = t || ""; }
  function setPartiel(t) { var e = document.getElementById("mr-partiel"); if (e) e.textContent = t || ""; }
  function journal(t) {
    var j = document.getElementById("mr-journal"); if (!j) return;
    var d = document.createElement("div"); d.className = "mr-ligne"; d.textContent = t; j.insertBefore(d, j.firstChild);
  }
  function majFab() { var f = document.getElementById("mr-fab"); if (f) f.classList.toggle("ecoute", enEcoute); }

  function ouvrir() {
    var ov = document.getElementById("mr-overlay"); if (ov) ov.classList.add("ouvert");
    if (!pluginVosk()) statut("⚠️ Module vocal introuvable dans cette version.");
    else if (!VR) statut("⚠️ Logique vocale non chargée (voix-ruches.js).");
    majRuche();
  }
  function fermer() { var ov = document.getElementById("mr-overlay"); if (ov) ov.classList.remove("ouvert"); }

  function litTexte(data, cles) {
    if (!data) return "";
    for (var i = 0; i < cles.length; i++) {
      var brut = data[cles[i]]; if (!brut) continue;
      if (typeof brut === "object") return brut.text || brut.partial || "";
      try { var o = JSON.parse(brut); return o.text || o.partial || ""; } catch (e) { return String(brut); }
    }
    return "";
  }

  function ouvrirCible(h) {
    if (!h) return;
    enPause = false; // nommer une ruche sort de la pause
    var nouvelle = rucheActive !== h.code; // nouvelle entrée datée si on (re)commence une ruche
    rucheActive = h.code; derniereRuche = h.code;
    bip(760);
    ouvrirRuche(h.code);
    if (nouvelle) noteDemarrer(h.code);
    journal("→ " + (h.name || h.code));
    parler(h.name || "ruche");
    majRuche();
  }
  function rucheSuivante() {
    var hs = etatHives(); if (!hs.length) return;
    var i = rucheActive ? hs.findIndex(function (h) { return h.code === rucheActive; }) : -1;
    ouvrirCible(hs[(i + 1) % hs.length]);
  }
  // « terminé / pause / stop / attends »… : GÈLE la prise de notes. Le micro
  // reste allumé (pour entendre « reprendre »), mais plus rien n'est enregistré.
  function mettreEnPause() {
    if (enPause) return;
    if (rucheActive) derniereRuche = rucheActive;
    enPause = true;
    bip(330); parler("pause");
    statut("⏸ EN PAUSE — plus rien n'est enregistré. Dites « reprendre » ou nommez une ruche.");
    journal("⏸ pause");
    majRuche();
  }
  // « reprendre » : on reprend l'enregistrement sur la dernière ruche.
  function reprendre() {
    enPause = false;
    var code = rucheActive || derniereRuche;
    if (!code) { statut("🎙️ Écoute… nommez une ruche."); journal("▶️ reprise"); majRuche(); return; }
    var h = hiveParCode(code);
    if (!h) { journal("… ruche précédente introuvable"); majRuche(); return; }
    rucheActive = h.code;
    bip(550);
    ouvrirRuche(h.code);
    parler("je reprends");
    statut("🎙️ Reprise sur " + (h.name || h.code) + "…");
    journal("▶️ reprise : " + (h.name || h.code));
    majRuche();
  }

  // Enregistre une observation : corrige les mots d'apiculture, écrit dans le
  // bloc-notes ET remplit au mieux les cases de la visite (étape C2).
  function enregistrerObservation(code, texte) {
    if (!code || !texte) return;
    var corrige = (VR && VR.corrigerApiculture) ? VR.corrigerApiculture(texte) : texte;
    noteAjouter(code, corrige);
    journal("✎ " + corrige);
    if (VR && VR.analyserVisite && typeof majVisiteVocale === "function") {
      try {
        var champs = VR.analyserVisite(texte);
        if (champs && Object.keys(champs).length) {
          var faits = majVisiteVocale(code, champs) || [];
          if (faits.length) journal("📋 visite : " + faits.join(", "));
        }
      } catch (e) {}
    }
  }

  function traiter(texte) {
    if (!texte) return;
    var n = (VR && VR.normaliser) ? VR.normaliser(texte) : String(texte).toLowerCase();
    if (estEcho(n)) { setPartiel(""); return; } // l'app s'entend elle-même : on ignore
    setFinal(texte); setPartiel("");
    var r = VR ? VR.analyser(texte, etatHives()) : { intent: "INCONNU", texte: n };
    // EN PAUSE : rien n'est enregistré. Seuls « reprendre » ou nommer une ruche
    // (ou « suivante ») relancent. Tout le reste est ignoré.
    if (enPause) {
      if (r.intent === "REPRENDRE") { reprendre(); return; }
      if (r.intent === "RUCHE") { ouvrirCible(r.ruche); if (rucheActive) enregistrerObservation(rucheActive, texte); return; }
      if (r.intent === "SUIVANTE") { rucheSuivante(); return; }
      journal("⏸ en pause (ignoré : « " + r.texte + " »)");
      return;
    }
    switch (r.intent) {
      case "RUCHE":
        ouvrirCible(r.ruche);
        if (rucheActive) enregistrerObservation(rucheActive, texte);
        return;
      case "SUIVANTE": rucheSuivante(); return;
      case "PAUSE": mettreEnPause(); return;
      case "REPRENDRE": reprendre(); return;
      case "ANNULER": journal("↩️ annuler"); return;
      default:
        if (rucheActive) enregistrerObservation(rucheActive, texte);
        else if (/^ruche\b/.test(n)) journal("❓ ruche non reconnue : « " + texte + " » — nommez une ruche existante");
        else journal("… dites d'abord une ruche (ex. « ruche douze »)");
    }
  }

  async function poserEcouteurs(V) {
    await retirerEcouteurs();
    handles.push(await V.addListener("onPartialResults", function (d) { setPartiel(litTexte(d, ["partialResult", "partial", "result"])); }));
    handles.push(await V.addListener("onResult", function (d) { traiter(litTexte(d, ["result", "text"])); }));
    handles.push(await V.addListener("onFinalResults", function (d) { traiter(litTexte(d, ["finalResult", "result", "text"])); }));
    handles.push(await V.addListener("onError", function (d) { statut("❌ " + ((d && d.error) || "erreur")); }));
    handles.push(await V.addListener("onTimeout", async function () { if (enEcoute) { try { await V.start({}); } catch (e) {} } }));
  }
  async function retirerEcouteurs() {
    for (var i = 0; i < handles.length; i++) { try { await handles[i].remove(); } catch (e) {} }
    handles = [];
  }

  async function demarrer() {
    var V = pluginVosk(); if (!V) { statut("⚠️ Module vocal indisponible."); return; }
    if (enEcoute) return;
    try {
      setFinal(""); setPartiel(""); rucheActive = null; enPause = false; echos = [];
      if (!modeleCharge) { statut("⏳ Chargement du modèle français…"); await V.loadModel({ modelName: MODELE }); modeleCharge = true; }
      await poserEcouteurs(V);
      statut("🎙️ Écoute… nommez une ruche puis dictez. (Micro allumé jusqu'à « Arrêter ».)");
      await V.start({});
      enEcoute = true; majFab(); majRuche();
    } catch (e) {
      statut("❌ " + ((e && (e.message || e.errorMessage)) || "échec du démarrage (micro refusé ?)"));
      enEcoute = false; majFab();
    }
  }
  async function arreter() {
    var V = pluginVosk(); if (!V) return;
    try { await V.stop(); } catch (e) {}
    await retirerEcouteurs();
    statut("⏹ Arrêté. (Vos notes sont enregistrées sur les fiches.)");
    enEcoute = false; rucheActive = null; enPause = false; majFab(); majRuche();
  }

  // Geste/bouton RETOUR d'Android : revenir dans l'app au lieu de la quitter.
  // 1) ferme l'écran vocal s'il est ouvert ; 2) sinon remonte d'un niveau via
  // retourInterne() (fonction de Mes Abeilles) ; 3) à l'accueil seulement, quitte.
  function brancherRetour() {
    try {
      var App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (!App || !App.addListener) return;
      App.addListener("backButton", function () {
        var ov = document.getElementById("mr-overlay");
        if (ov && ov.classList.contains("ouvert")) { ov.classList.remove("ouvert"); return; }
        try { if (typeof retourInterne === "function" && retourInterne()) return; } catch (e) {}
        try { App.exitApp(); } catch (e) {}
      });
    } catch (e) {}
  }

  // Export natif : le téléchargement <a download> ne marche pas dans une WebView.
  // On écrit le fichier dans l'app, puis on ouvre le partage Android (l'utilisateur
  // l'enregistre dans Téléchargements / Drive, ou l'envoie). index.html appelle
  // cette fonction si elle existe (sinon, en web, il garde le téléchargement).
  window.enregistrerFichierNatif = function (filename, contenu) {
    try {
      var P = window.Capacitor && window.Capacitor.Plugins;
      var FS = P && P.Filesystem, Share = P && P.Share;
      if (!FS || !FS.writeFile) { try { alert("Export impossible : module fichiers indisponible."); } catch (x) {} return; }
      FS.writeFile({ path: filename, data: contenu, directory: "CACHE", encoding: "utf8" })
        .then(function (res) {
          if (Share && Share.share) return Share.share({ title: "Export Mes Abeilles", text: "Sauvegarde Mes Abeilles", url: res.uri });
        })
        .catch(function (e) { try { alert("Export impossible : " + ((e && e.message) || e)); } catch (x) {} });
    } catch (e) { try { alert("Export impossible : " + e); } catch (x) {} }
  };

  function init() { construireUI(); brancherRetour(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
