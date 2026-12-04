/* Mes Abeilles — Mode Rucher · vocal (étapes A + B + C1)
 *
 * Addon NATIF UNIQUEMENT (injecté dans la COPIE www/index.html au build, jamais
 * dans le site web). Bouton flottant + écran superposé ; ne modifie rien de
 * Mes Abeilles.
 *
 *  - Dictée libre : on parle naturellement, tout ce qui est dit est enregistré
 *    dans le BLOC-NOTES de la ruche active (trace horodatée, relisable chez soi).
 *  - Commandes détectées dans la parole : « ruche douze » / « commence la ruche
 *    du chêne » ouvre la fiche ; « ruche suivante » ; « pause » / « reprendre ».
 *  - SÉCURITÉ : le micro ne se coupe JAMAIS tout seul. « terminer » ne fait que
 *    clore la prise de notes de la ruche ; seul le bouton « Arrêter » stoppe.
 *
 * La logique d'interprétation est dans voix-ruches.js (testée à part). L'écriture
 * du bloc-notes passe par demarrerNoteVocale/ajouterNoteVocale (dans index.html).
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
  var modeleCharge = false, enEcoute = false, notesPause = false, handles = [];
  var rucheActive = null; // code de la ruche dont on prend les notes

  // ---- accès aux globales de Mes Abeilles ----
  function etatHives() {
    try { var s = (typeof state !== "undefined") ? state : (window.state || null); return (s && Array.isArray(s.hives)) ? s.hives : []; }
    catch (e) { return []; }
  }
  function rucheCible() {
    if (rucheActive) return rucheActive;
    try { var s = (typeof state !== "undefined") ? state : (window.state || null); return (s && s.currentHive && s.currentHive.code) || null; }
    catch (e) { return null; }
  }
  function ouvrirRuche(code) {
    try {
      if (typeof openHive === "function") { openHive(code); if (typeof setHiveSection === "function") setHiveSection("resume"); return true; }
    } catch (e) {}
    return false;
  }
  function noteDemarrer(code) { try { if (typeof demarrerNoteVocale === "function") demarrerNoteVocale(code); } catch (e) {} }
  function noteAjouter(code, texte) { try { if (typeof ajouterNoteVocale === "function") ajouterNoteVocale(code, texte); } catch (e) {} }

  // ---- bip de confirmation (Web Audio) ----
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

  // ---- confirmation orale (anti-écho) ----
  // Pendant que l'app parle, on ignore ce que le micro capte (sinon elle
  // s'entendrait et polluerait les notes). Utilise la synthèse vocale du
  // système si disponible ; sinon, seul le bip confirme.
  var sourdJusqu = 0;
  function parler(txt) {
    try {
      sourdJusqu = Date.now() + 2200;
      if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
        var u = new window.SpeechSynthesisUtterance(String(txt));
        u.lang = "fr-FR"; u.rate = 1.05;
        window.speechSynthesis.speak(u);
      }
    } catch (e) {}
  }
  function reprendreSilencieux() { notesPause = false; majFab(); }

  var css = [
    "#mr-fab{position:fixed;right:16px;bottom:96px;z-index:99998;width:60px;height:60px;border-radius:50%;border:0;",
    "background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04;font-size:26px;box-shadow:0 6px 18px rgba(0,0,0,.3)}",
    "#mr-fab.ecoute{animation:mrpulse 1.1s infinite}",
    "@keyframes mrpulse{0%{box-shadow:0 0 0 0 rgba(255,122,24,.6)}70%{box-shadow:0 0 0 16px rgba(255,122,24,0)}100%{box-shadow:0 0 0 0 rgba(255,122,24,0)}}",
    "#mr-overlay{position:fixed;inset:0;z-index:99999;background:#0f1b2d;color:#fff;display:none;flex-direction:column;padding:16px;box-sizing:border-box;font-family:inherit}",
    "#mr-overlay.ouvert{display:flex}",
    "#mr-overlay h2{margin:2px 0;font-size:19px}#mr-sub{color:#cbd5e1;font-size:12px;margin-bottom:8px}",
    "#mr-statut{font-weight:700;margin:4px 0;min-height:22px}",
    "#mr-zone{background:rgba(255,255,255,.06);border-radius:12px;padding:12px;font-size:18px;line-height:1.4;min-height:54px}",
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
      '<div id="mr-sub">Dites une ruche (« ruche douze »), puis vos observations. Tout est enregistré dans la fiche. Le micro ne s\'arrête qu\'avec le bouton « Arrêter ».</div>' +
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
    if (rucheActive) {
      var h = etatHives().filter(function (x) { return x.code === rucheActive; })[0];
      e.textContent = "📝 Notes en cours : " + ((h && h.name) || rucheActive);
    } else e.textContent = "";
  }
  function setFinal(t) { var e = document.getElementById("mr-final"); if (e) e.textContent = t; }
  function ajFinal(t) { var e = document.getElementById("mr-final"); if (e && t) e.textContent = (e.textContent ? e.textContent + " " : "") + t; }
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
    bip(760);
    var change = rucheActive !== h.code;
    rucheActive = h.code;
    ouvrirRuche(h.code);
    if (change) noteDemarrer(h.code); // nouvelle entrée datée
    journal("→ " + (h.name || h.code));
    parler(h.name || "ruche"); // confirmation orale
    majRuche();
  }
  function rucheSuivante() {
    var hs = etatHives(); if (!hs.length) return;
    var i = rucheActive ? hs.findIndex(function (h) { return h.code === rucheActive; }) : -1;
    ouvrirCible(hs[(i + 1) % hs.length]);
  }

  // Interprète chaque phrase reconnue : agit sur les commandes ET enregistre
  // tout (hors commandes de contrôle pures) dans le bloc-notes de la ruche.
  function traiter(texte) {
    if (!texte) return;
    // Anti-écho : on ignore ce que le micro capte pendant que l'app parle.
    if (Date.now() < sourdJusqu) { setPartiel(""); return; }
    ajFinal(texte); setPartiel("");
    var r = VR ? VR.analyser(texte, etatHives()) : { intent: "INCONNU", texte: texte };
    // En pause : « reprendre » relance ; nommer une ruche (ou « suivante »)
    // relance AUSSI tout seul (l'apiculteur se remet au travail). Le reste est
    // ignoré. Le micro n'est jamais coupé.
    if (notesPause) {
      if (r.intent === "REPRENDRE") { reprendre(); return; }
      if (r.intent === "RUCHE" || r.intent === "SUIVANTE") { reprendreSilencieux(); }
      else { journal("⏸ en pause (non enregistré : « " + r.texte + " »)"); return; }
    }
    var controlePur = false;
    switch (r.intent) {
      case "RUCHE": ouvrirCible(r.ruche); break;           // puis on enregistre la phrase
      case "SUIVANTE": controlePur = true; rucheSuivante(); break;
      case "PAUSE": controlePur = true; mettreEnPause(); break;
      case "REPRENDRE": controlePur = true; break;          // déjà en écoute
      case "ANNULER": controlePur = true; journal("↩️ annuler"); break;
      default: break;
    }
    if (!controlePur) {
      var code = rucheCible();
      if (code) { noteAjouter(code, texte); journal("✎ " + texte); }
      else journal("… dites d'abord une ruche (ex. « ruche douze »)");
    }
  }

  async function poserEcouteurs(V) {
    await retirerEcouteurs();
    handles.push(await V.addListener("onPartialResults", function (d) { setPartiel(litTexte(d, ["partialResult", "partial", "result"])); }));
    handles.push(await V.addListener("onResult", function (d) { traiter(litTexte(d, ["result", "text"])); }));
    handles.push(await V.addListener("onFinalResults", function (d) { traiter(litTexte(d, ["finalResult", "result", "text"])); }));
    handles.push(await V.addListener("onError", function (d) { statut("❌ " + ((d && d.error) || "erreur")); }));
    // onTimeout : on NE coupe PAS — on relance l'écoute pour rester actif.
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
      setFinal(""); setPartiel(""); notesPause = false;
      if (!modeleCharge) { statut("⏳ Chargement du modèle français…"); await V.loadModel({ modelName: MODELE }); modeleCharge = true; }
      await poserEcouteurs(V);
      statut("🎙️ Écoute… parlez. (Le micro reste allumé jusqu'à « Arrêter ».)");
      await V.start({}); // dictée libre : on capte tout
      enEcoute = true; majFab();
    } catch (e) {
      statut("❌ " + ((e && (e.message || e.errorMessage)) || "échec du démarrage (micro refusé ?)"));
      enEcoute = false; majFab();
    }
  }
  // Pause = on gèle l'ENREGISTREMENT des notes (le micro reste allumé pour
  // entendre « reprendre »). Ce n'est pas le V.pause() de Vosk (qui, lui,
  // couperait l'écoute et empêcherait de reprendre à la voix).
  function mettreEnPause() {
    if (notesPause) return;
    notesPause = true; bip(330); parler("pause");
    statut("⏸ Prise de notes en pause — dites « reprendre » ou nommez une ruche.");
    journal("⏸ pause");
  }
  function reprendre() {
    if (!notesPause) return;
    notesPause = false; bip(550); parler("je reprends");
    statut("🎙️ Écoute… (notes reprises).");
    journal("▶️ reprise");
  }
  async function arreter() {
    var V = pluginVosk(); if (!V) return;
    try { await V.stop(); } catch (e) {}
    await retirerEcouteurs();
    statut("⏹ Arrêté. (Vos notes sont enregistrées sur les fiches.)");
    enEcoute = false; notesPause = false; majFab();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", construireUI);
  else construireUI();
})();
