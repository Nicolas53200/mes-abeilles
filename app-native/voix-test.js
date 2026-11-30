/* Mes Abeilles — Mode Rucher · TEST MICRO (étape A du mode vocal)
 *
 * Addon NATIF UNIQUEMENT. Ce fichier n'est chargé que dans l'application
 * Android (il est injecté dans la COPIE www/index.html au moment du build
 * natif, jamais dans le index.html du site web). Il n'ajoute qu'un bouton
 * flottant + un écran superposé : il ne modifie RIEN de Mes Abeilles.
 *
 * But de l'étape A : prouver, sur un vrai téléphone, que la reconnaissance
 * vocale hors-ligne (Vosk, modèle français embarqué) fonctionne. On affiche
 * en direct ce que le micro entend. Pas encore de commandes ni de saisie :
 * ça vient aux étapes B et C.
 */
(function () {
  "use strict";

  // --- Garde : uniquement dans l'app native, avec le plugin Vosk présent ---
  function estNatif() {
    try {
      return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
    } catch (e) { return false; }
  }
  function pluginVosk() {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Vosk) || null; }
    catch (e) { return null; }
  }
  if (!estNatif()) return; // rien en navigateur web

  var MODELE = "vosk-model-small-fr-0.22";
  var modeleCharge = false;
  var enEcoute = false;
  var handles = [];

  // ---------- styles (portée limitée, préfixe mr-) ----------
  var css = [
    "#mr-fab{position:fixed;right:16px;bottom:96px;z-index:99998;width:60px;height:60px;border-radius:50%;border:0;",
    "background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04;font-size:26px;box-shadow:0 6px 18px rgba(0,0,0,.3)}",
    "#mr-overlay{position:fixed;inset:0;z-index:99999;background:#0f1b2d;color:#fff;display:none;flex-direction:column;",
    "padding:18px;box-sizing:border-box;font-family:inherit}",
    "#mr-overlay.ouvert{display:flex}",
    "#mr-overlay h2{margin:4px 0 2px;font-size:20px}",
    "#mr-sub{color:#cbd5e1;font-size:13px;margin-bottom:12px}",
    "#mr-statut{font-weight:700;margin:6px 0 10px;min-height:22px}",
    "#mr-zone{flex:1;overflow:auto;background:rgba(255,255,255,.06);border-radius:14px;padding:14px;font-size:18px;line-height:1.5}",
    "#mr-partiel{color:#9fb3c8;font-style:italic}",
    "#mr-final{color:#fff;font-weight:600}",
    ".mr-btn{border:0;border-radius:14px;padding:16px;font-size:17px;font-weight:800;margin-top:10px}",
    ".mr-start{background:linear-gradient(135deg,#ff7a18,#ffd24a);color:#130d04}",
    ".mr-stop{background:#ef4444;color:#fff}",
    ".mr-close{background:transparent;color:#cbd5e1;border:1px solid #334155}",
    ".mr-row{display:flex;gap:10px}.mr-row .mr-btn{flex:1}"
  ].join("");

  function injecterStyle() {
    if (document.getElementById("mr-style")) return;
    var s = document.createElement("style");
    s.id = "mr-style"; s.textContent = css;
    document.head.appendChild(s);
  }

  // ---------- interface ----------
  function construireUI() {
    injecterStyle();

    var fab = document.createElement("button");
    fab.id = "mr-fab";
    fab.textContent = "🎙️";
    fab.setAttribute("aria-label", "Mode Rucher — test micro");
    fab.addEventListener("click", ouvrir);
    document.body.appendChild(fab);

    var ov = document.createElement("div");
    ov.id = "mr-overlay";
    ov.innerHTML =
      '<h2>🎙️ Mode Rucher — test micro</h2>' +
      '<div id="mr-sub">Étape A : on vérifie que la reconnaissance vocale hors-ligne fonctionne. Parlez, ce que le micro comprend s\'affiche en dessous.</div>' +
      '<div id="mr-statut">Prêt.</div>' +
      '<div id="mr-zone"><span id="mr-final"></span> <span id="mr-partiel"></span></div>' +
      '<button class="mr-btn mr-start" id="mr-demarrer">▶️ Démarrer l\'écoute</button>' +
      '<div class="mr-row">' +
      '<button class="mr-btn mr-stop" id="mr-arreter">⏹ Arrêter</button>' +
      '<button class="mr-btn mr-close" id="mr-fermer">Fermer</button>' +
      '</div>';
    document.body.appendChild(ov);

    document.getElementById("mr-demarrer").addEventListener("click", demarrer);
    document.getElementById("mr-arreter").addEventListener("click", arreter);
    document.getElementById("mr-fermer").addEventListener("click", fermer);
  }

  function statut(txt) { var e = document.getElementById("mr-statut"); if (e) e.textContent = txt; }
  function setFinal(txt) { var e = document.getElementById("mr-final"); if (e) e.textContent = txt; }
  function setPartiel(txt) { var e = document.getElementById("mr-partiel"); if (e) e.textContent = txt; }

  function ouvrir() {
    var ov = document.getElementById("mr-overlay");
    if (ov) ov.classList.add("ouvert");
    if (!pluginVosk()) statut("⚠️ Module vocal introuvable dans cette version.");
  }
  function fermer() {
    arreter();
    var ov = document.getElementById("mr-overlay");
    if (ov) ov.classList.remove("ouvert");
  }

  // ---------- extraction du texte renvoyé par Vosk ----------
  // Vosk renvoie des chaînes JSON : résultat = {"text":"..."}, partiel = {"partial":"..."}.
  function litTexte(data, cles) {
    if (!data) return "";
    for (var i = 0; i < cles.length; i++) {
      var brut = data[cles[i]];
      if (!brut) continue;
      if (typeof brut === "object") return brut.text || brut.partial || "";
      try { var o = JSON.parse(brut); return o.text || o.partial || ""; }
      catch (e) { return String(brut); }
    }
    return "";
  }

  async function poserEcouteurs(V) {
    await retirerEcouteurs();
    handles.push(await V.addListener("onPartialResults", function (data) {
      setPartiel(litTexte(data, ["partialResult", "partial", "result"]));
    }));
    handles.push(await V.addListener("onResult", function (data) {
      var t = litTexte(data, ["result", "text"]);
      if (t) { var e = document.getElementById("mr-final"); if (e) e.textContent = (e.textContent ? e.textContent + " " : "") + t; }
      setPartiel("");
    }));
    handles.push(await V.addListener("onFinalResults", function (data) {
      var t = litTexte(data, ["finalResult", "result", "text"]);
      if (t) { var e = document.getElementById("mr-final"); if (e) e.textContent = (e.textContent ? e.textContent + " " : "") + t; }
      setPartiel("");
    }));
    handles.push(await V.addListener("onError", function (data) {
      statut("❌ Erreur : " + ((data && data.error) || "inconnue"));
    }));
    handles.push(await V.addListener("onTimeout", function () { statut("⏱️ Fin d'écoute (silence)."); enEcoute = false; }));
  }

  async function retirerEcouteurs() {
    for (var i = 0; i < handles.length; i++) { try { await handles[i].remove(); } catch (e) {} }
    handles = [];
  }

  async function demarrer() {
    var V = pluginVosk();
    if (!V) { statut("⚠️ Module vocal indisponible."); return; }
    if (enEcoute) return;
    try {
      setFinal(""); setPartiel("");
      if (!modeleCharge) {
        statut("⏳ Chargement du modèle français… (quelques secondes la 1re fois)");
        await V.loadModel({ modelName: MODELE });
        modeleCharge = true;
      }
      await poserEcouteurs(V);
      statut("🎙️ Écoute… parlez (Android peut demander l'autorisation micro).");
      await V.start({}); // test libre : pas de grammaire imposée
      enEcoute = true;
    } catch (e) {
      statut("❌ " + ((e && (e.message || e.errorMessage)) || "Échec du démarrage. Autorisation micro refusée ?"));
      enEcoute = false;
    }
  }

  async function arreter() {
    var V = pluginVosk();
    if (!V) return;
    try { await V.stop(); } catch (e) {}
    await retirerEcouteurs();
    if (enEcoute) statut("⏹ Arrêté.");
    enEcoute = false;
  }

  // ---------- démarrage ----------
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", construireUI);
  } else {
    construireUI();
  }
})();
