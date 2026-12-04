/* Mes Abeilles — Mode Rucher · vocal (étapes A + B)
 *
 * Addon NATIF UNIQUEMENT (injecté dans la COPIE www/index.html au build, jamais
 * dans le site web). Il n'ajoute qu'un bouton flottant + un écran superposé :
 * il ne modifie RIEN de Mes Abeilles.
 *
 *  - Étape A : « test libre » — affiche en direct ce que Vosk entend.
 *  - Étape B : « commandes » — grammaire restreinte construite à partir de vos
 *    ruches ; on parle naturellement (« commence la ruche douze », « passe à la
 *    ruche du chêne », « pause », « reprendre », « terminer »…) et l'app ouvre
 *    la ruche nommée / met en pause / arrête. La logique est dans voix-ruches.js
 *    (testée à part).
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

  var VR = window.VoixRuches || null; // logique des commandes (étape B)
  var MODELE = "vosk-model-small-fr-0.22";
  var modeleCharge = false;
  var enEcoute = false;
  var modeCommandes = false;
  var handles = [];

  // ---- accès à Mes Abeilles (globales de index.html) ----
  function etatHives() {
    try {
      var s = (typeof state !== "undefined") ? state : (window.state || null);
      return (s && Array.isArray(s.hives)) ? s.hives : [];
    } catch (e) { return []; }
  }
  function etatCourante() {
    try { var s = (typeof state !== "undefined") ? state : (window.state || null); return (s && s.currentHive) || null; }
    catch (e) { return null; }
  }
  function ouvrirRuche(code) {
    try { if (typeof openHive === "function") { openHive(code); return true; } } catch (e) {}
    return false;
  }

  // ---- petit bip de confirmation (Web Audio, aucun fichier réseau) ----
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

  // ---------- styles ----------
  var css = [
    "#mr-fab{position:fixed;right:16px;bottom:96px;z-index:99998;width:60px;height:60px;border-radius:50%;border:0;",
    "background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04;font-size:26px;box-shadow:0 6px 18px rgba(0,0,0,.3)}",
    "#mr-fab.ecoute{animation:mrpulse 1.1s infinite}",
    "@keyframes mrpulse{0%{box-shadow:0 0 0 0 rgba(255,122,24,.6)}70%{box-shadow:0 0 0 16px rgba(255,122,24,0)}100%{box-shadow:0 0 0 0 rgba(255,122,24,0)}}",
    "#mr-overlay{position:fixed;inset:0;z-index:99999;background:#0f1b2d;color:#fff;display:none;flex-direction:column;padding:16px;box-sizing:border-box;font-family:inherit}",
    "#mr-overlay.ouvert{display:flex}",
    "#mr-overlay h2{margin:2px 0;font-size:19px}",
    "#mr-sub{color:#cbd5e1;font-size:12px;margin-bottom:8px}",
    "#mr-statut{font-weight:700;margin:4px 0;min-height:22px}",
    "#mr-zone{background:rgba(255,255,255,.06);border-radius:12px;padding:12px;font-size:18px;line-height:1.4;min-height:60px}",
    "#mr-partiel{color:#9fb3c8;font-style:italic}#mr-final{color:#fff;font-weight:600}",
    "#mr-journal{flex:1;overflow:auto;margin-top:10px;background:rgba(0,0,0,.2);border-radius:12px;padding:10px;font-size:14px}",
    ".mr-ligne{padding:3px 0;border-bottom:1px solid rgba(255,255,255,.06)}",
    ".mr-btn{border:0;border-radius:14px;padding:15px;font-size:16px;font-weight:800;margin-top:8px}",
    ".mr-cmd{background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04}",
    ".mr-libre{background:#1e3a5f;color:#dbeafe}",
    ".mr-stop{background:#ef4444;color:#fff}.mr-sec{background:transparent;color:#cbd5e1;border:1px solid #334155}",
    ".mr-row{display:flex;gap:8px}.mr-row .mr-btn{flex:1}"
  ].join("");

  function injecterStyle() {
    if (document.getElementById("mr-style")) return;
    var s = document.createElement("style"); s.id = "mr-style"; s.textContent = css;
    document.head.appendChild(s);
  }

  function construireUI() {
    injecterStyle();
    var fab = document.createElement("button");
    fab.id = "mr-fab"; fab.textContent = "🎙️"; fab.setAttribute("aria-label", "Mode Rucher vocal");
    fab.addEventListener("click", ouvrir);
    document.body.appendChild(fab);

    var ov = document.createElement("div"); ov.id = "mr-overlay";
    ov.innerHTML =
      '<h2>🎙️ Mode Rucher</h2>' +
      '<div id="mr-sub">Parlez naturellement : « commence la ruche douze », « passe à la ruche du chêne », « pause », « reprendre », « terminer ».</div>' +
      '<div id="mr-statut">Prêt.</div>' +
      '<div id="mr-zone"><span id="mr-final"></span> <span id="mr-partiel"></span></div>' +
      '<div id="mr-journal"></div>' +
      '<button class="mr-btn mr-cmd" id="mr-cmd">🎯 Démarrer (commandes)</button>' +
      '<div class="mr-row">' +
      '<button class="mr-btn mr-sec" id="mr-pause">⏸ Pause</button>' +
      '<button class="mr-btn mr-sec" id="mr-reprendre">▶️ Reprendre</button>' +
      '</div>' +
      '<div class="mr-row">' +
      '<button class="mr-btn mr-libre" id="mr-libre">💬 Test libre</button>' +
      '<button class="mr-btn mr-stop" id="mr-stop">⏹ Arrêter</button>' +
      '</div>' +
      '<button class="mr-btn mr-sec" id="mr-fermer">Fermer</button>';
    document.body.appendChild(ov);

    document.getElementById("mr-cmd").addEventListener("click", function () { demarrer(true); });
    document.getElementById("mr-libre").addEventListener("click", function () { demarrer(false); });
    document.getElementById("mr-pause").addEventListener("click", mettreEnPause);
    document.getElementById("mr-reprendre").addEventListener("click", reprendre);
    document.getElementById("mr-stop").addEventListener("click", arreter);
    document.getElementById("mr-fermer").addEventListener("click", fermer);
  }

  function statut(t) { var e = document.getElementById("mr-statut"); if (e) e.textContent = t; }
  function setFinal(t) { var e = document.getElementById("mr-final"); if (e) e.textContent = t; }
  function ajFinal(t) { var e = document.getElementById("mr-final"); if (e && t) e.textContent = (e.textContent ? e.textContent + " " : "") + t; }
  function setPartiel(t) { var e = document.getElementById("mr-partiel"); if (e) e.textContent = t || ""; }
  function journal(t) {
    var j = document.getElementById("mr-journal"); if (!j) return;
    var d = document.createElement("div"); d.className = "mr-ligne"; d.textContent = t;
    j.insertBefore(d, j.firstChild);
  }
  function majFab() {
    var f = document.getElementById("mr-fab"); if (f) f.classList.toggle("ecoute", enEcoute);
  }

  function ouvrir() {
    var ov = document.getElementById("mr-overlay"); if (ov) ov.classList.add("ouvert");
    if (!pluginVosk()) statut("⚠️ Module vocal introuvable dans cette version.");
    else if (!VR) statut("⚠️ Logique des commandes non chargée (voix-ruches.js).");
  }
  function fermer() { var ov = document.getElementById("mr-overlay"); if (ov) ov.classList.remove("ouvert"); }

  // ---- lecture du texte renvoyé par Vosk (chaînes JSON) ----
  function litTexte(data, cles) {
    if (!data) return "";
    for (var i = 0; i < cles.length; i++) {
      var brut = data[cles[i]]; if (!brut) continue;
      if (typeof brut === "object") return brut.text || brut.partial || "";
      try { var o = JSON.parse(brut); return o.text || o.partial || ""; } catch (e) { return String(brut); }
    }
    return "";
  }

  function traiter(texte) {
    if (!texte) return;
    ajFinal(texte); setPartiel("");
    if (!modeCommandes || !VR) return;
    var r = VR.analyser(texte, etatHives());
    switch (r.intent) {
      case "RUCHE":
        bip(760); journal("→ " + (r.ruche.name || r.ruche.code)); ouvrirRuche(r.ruche.code); break;
      case "PAUSE": mettreEnPause(); break;
      case "REPRENDRE": reprendre(); break;
      case "ARRETER": journal("⏹ terminer"); arreter(); break;
      case "SUIVANTE": rucheSuivante(); break;
      case "ANNULER": journal("↩️ annuler"); break;
      default: journal("… « " + r.texte + " » (non reconnu)");
    }
  }

  function rucheSuivante() {
    var hs = etatHives(); if (!hs.length) return;
    var cur = etatCourante();
    var i = cur ? hs.findIndex(function (h) { return h.code === cur.code; }) : -1;
    var n = hs[(i + 1) % hs.length];
    if (n) { bip(760); journal("→ " + (n.name || n.code) + " (suivante)"); ouvrirRuche(n.code); }
  }

  async function poserEcouteurs(V) {
    await retirerEcouteurs();
    handles.push(await V.addListener("onPartialResults", function (d) { setPartiel(litTexte(d, ["partialResult", "partial", "result"])); }));
    handles.push(await V.addListener("onResult", function (d) { traiter(litTexte(d, ["result", "text"])); }));
    handles.push(await V.addListener("onFinalResults", function (d) { traiter(litTexte(d, ["finalResult", "result", "text"])); }));
    handles.push(await V.addListener("onError", function (d) { statut("❌ " + ((d && d.error) || "erreur")); }));
    handles.push(await V.addListener("onTimeout", function () { statut("⏱️ fin d'écoute (silence)."); enEcoute = false; majFab(); }));
  }
  async function retirerEcouteurs() {
    for (var i = 0; i < handles.length; i++) { try { await handles[i].remove(); } catch (e) {} }
    handles = [];
  }

  async function demarrer(commandes) {
    var V = pluginVosk(); if (!V) { statut("⚠️ Module vocal indisponible."); return; }
    if (enEcoute) { await arreter(); }
    modeCommandes = !!commandes;
    try {
      setFinal(""); setPartiel("");
      if (!modeleCharge) { statut("⏳ Chargement du modèle français…"); await V.loadModel({ modelName: MODELE }); modeleCharge = true; }
      await poserEcouteurs(V);
      var opts = {};
      if (modeCommandes && VR) {
        var g = VR.construireGrammaire(etatHives());
        // Le plugin Vosk 1.0.1 assemble la grammaire en "[" + phrases jointes
        // par "," + "]" SANS guillemets -> JSON invalide -> plantage natif.
        // On entoure donc chaque phrase de guillemets pour qu'il produise un
        // tableau JSON correct : ["ruche douze","pause","[unk]"].
        opts.grammar = g.map(function (p) { return '"' + p + '"'; });
        statut("🎯 Commandes — écoute… (" + etatHives().length + " ruches). Android peut demander le micro.");
        journal("Grammaire : " + g.length + " phrases attendues.");
      } else {
        statut("💬 Test libre — écoute… parlez.");
      }
      await V.start(opts);
      enEcoute = true; majFab();
    } catch (e) {
      statut("❌ " + ((e && (e.message || e.errorMessage)) || "échec du démarrage (micro refusé ?)"));
      enEcoute = false; majFab();
    }
  }

  async function mettreEnPause() {
    var V = pluginVosk(); if (!V || !enEcoute) return;
    try { await V.pause(); statut("⏸ en pause — dites « reprendre » ou touchez Reprendre."); } catch (e) {}
  }
  async function reprendre() {
    var V = pluginVosk(); if (!V) return;
    try { await V.resume(); statut(modeCommandes ? "🎯 écoute…" : "💬 écoute…"); } catch (e) {}
  }
  async function arreter() {
    var V = pluginVosk(); if (!V) return;
    try { await V.stop(); } catch (e) {}
    await retirerEcouteurs();
    if (enEcoute) statut("⏹ arrêté.");
    enEcoute = false; majFab();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", construireUI);
  else construireUI();
})();
