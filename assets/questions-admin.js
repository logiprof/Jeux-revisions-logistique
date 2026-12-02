/* LogiPlay – écran « Questions » de l'administration (2.31.0).
   Les questions d'origine sont lues dans les fichiers de données du jeu (chargés dans un cadre caché) ;
   les modifications sont enregistrées par admin-ajax (action jrl_q). */
(function () {
	"use strict";
	var C = window.JRLQ; if (!C) return;
	var $ = function (s, r) { return (r || document).querySelector(s); };
	var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
	var LG = { fr: "Français", de: "Deutsch", it: "Italiano" };
	var TYPE = { qcm: "QCM", "case": "Mise en situation", tf: "Vrai ou faux", fill: "Texte à trous", multi: "Choix multiples", num: "Calcul", match: "Associations", sort: "Classement", order: "Remettre dans l’ordre", odd: "Intrus", pickimg: "Image à choisir" };
	var MIN_ACTIVES = 5;
	var cache = {}, OV = {}, st = { jeu: "", lg: "fr", obj: 0, f: "", txt: "", open: "" }, D = null, FR = null;

	/* ---------- outils ---------- */
	function empreinte(q) { var o = {}; Object.keys(q).sort().forEach(function (k) { if (k !== "id") o[k] = q[k]; }); var s = JSON.stringify(o), h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
	function charger(url) {
		if (cache[url]) return cache[url];
		cache[url] = new Promise(function (ok, ko) {
			var f = document.createElement("iframe"); f.style.display = "none"; f.setAttribute("aria-hidden", "true");
			f.srcdoc = '<!doctype html><script src="' + esc(url) + '"><\/script>';
			f.onload = function () {
				try { var w = f.contentWindow; if (!w.OBJ) throw 0; var r = JSON.parse(JSON.stringify({ OBJ: w.OBJ, imgs: (w.META && w.META.imgs) || {} })); f.remove(); ok(r); }
				catch (e) { f.remove(); delete cache[url]; ko(new Error("Fichier de données illisible.")); }
			};
			document.body.appendChild(f);
		});
		return cache[url];
	}
	function ajax(data) {
		var b = new FormData(); b.append("action", "jrl_q"); b.append("_ajax_nonce", C.nonce);
		Object.keys(data).forEach(function (k) { b.append(k, data[k]); });
		return fetch(C.ajax, { method: "POST", credentials: "same-origin", body: b }).then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.success) throw new Error((j && j.data) || "Erreur du site."); return j.data; });
	}
	function jeu() { return C.jeux.filter(function (j) { return j.slug === st.jeu; })[0]; }
	function entree(lg, id) { var e = OV[lg] || {}; return e[id] || null; }
	function modifiee(x) { return !!(x && ((x.d && Object.keys(x.d).length) || x.off)); }
	function effective(q, x) { var o = JSON.parse(JSON.stringify(q)); if (x && x.d) Object.keys(x.d).forEach(function (k) { o[k] = x.d[k]; }); return o; }
	function aRevoir(id) { if (st.lg === "fr") return false; var f = entree("fr", id), x = entree(st.lg, id) || {}; return !!(f && f.t && f.t > Math.max(x.t || 0, x.rv || 0)); }
	function origChange(q, x) { return !!(modifiee(x) && x.h && x.h !== empreinte(q)); }
	function etat(t) { $("#jrlq-etat").textContent = t || ""; }
	function date(t) { try { return new Date(t * 1000).toLocaleString("fr-CH", { dateStyle: "short", timeStyle: "short" }); } catch (e) { return ""; } }

	/* ---------- sélecteurs ---------- */
	function remplirJeux() {
		var s = $("#jrlq-jeu");
		s.innerHTML = C.jeux.map(function (j) { return '<option value="' + esc(j.slug) + '">' + esc(j.titre) + (j.n ? " (" + j.n + " modif.)" : "") + "</option>"; }).join("");
		st.jeu = C.jeux.some(function (j) { return j.slug === C.jeu; }) ? C.jeu : C.jeux[0].slug; s.value = st.jeu;
	}
	function remplirLangues() {
		var j = jeu(), s = $("#jrlq-lg"), l = Object.keys(j.data);
		if (l.indexOf(st.lg) < 0) st.lg = "fr";
		s.innerHTML = l.map(function (k) { return '<option value="' + k + '">' + LG[k] + "</option>"; }).join(""); s.value = st.lg;
	}
	function remplirObjectifs() {
		var s = $("#jrlq-obj"); if (st.obj >= D.OBJ.length) st.obj = 0;
		s.innerHTML = D.OBJ.map(function (o, i) {
			var n = 0, r = 0; o.ch.forEach(function (q, ci) { var id = i + "-" + ci; if (modifiee(entree(st.lg, id))) n++; if (aRevoir(id)) r++; });
			return '<option value="' + i + '">' + esc(o.code + " · " + o.t) + " (" + o.ch.length + (n ? ", " + n + " modif." : "") + (r ? ", " + r + " à revoir" : "") + ")</option>";
		}).join(""); s.value = String(st.obj);
	}
	function ouvrirJeu() {
		var j = jeu(); remplirLangues(); etat("Chargement des questions…"); $("#jrlq-list").innerHTML = "";
		var p = [ajax({ op: "charger", jeu: j.slug }), charger(j.data[st.lg])]; if (st.lg !== "fr") p.push(charger(j.data.fr));
		return Promise.all(p).then(function (r) { OV = r[0] || {}; D = r[1]; FR = r[2] || r[1]; remplirObjectifs(); dessiner(); })
			.catch(function (e) { etat(e.message); });
	}

	/* ---------- liste ---------- */
	function resume(q) {
		var r = "";
		if (q.k === "case" && q.s) r += '<p class="jrlq-scen">' + esc(q.s) + "</p>";
		r += '<p class="jrlq-q">' + esc(q.q) + "</p>";
		var ok = function (t) { return '<li class="ok">' + esc(t) + "</li>"; }, no = function (t) { return "<li>" + esc(t) + "</li>"; };
		if (/^(qcm|case|fill)$/.test(q.k)) r += "<ul>" + ok(q.a[0]) + q.a.slice(1).map(no).join("") + "</ul>";
		else if (q.k === "odd") r += "<ul>" + ok(q.a[0] + " (intrus)") + q.a.slice(1).map(no).join("") + "</ul>";
		else if (q.k === "order") r += "<ol>" + q.a.map(no).join("") + "</ol>";
		else if (q.k === "tf") r += "<ul>" + ok(q.v ? "Vrai" : "Faux") + "</ul>";
		else if (q.k === "multi") r += "<ul>" + q.good.map(ok).join("") + q.bad.map(no).join("") + "</ul>";
		else if (q.k === "num") r += "<ul>" + ok(q.n + " " + (q.u || "") + (q.tol ? " (± " + q.tol + ")" : "")) + "</ul>";
		else if (q.k === "match") r += "<ul>" + q.p.map(function (p) { return no(p[0] + " ↔ " + p[1]); }).join("") + "</ul>";
		else if (q.k === "sort") r += "<ul>" + q.it.map(function (p) { return no(p[0] + " → " + (q.c[p[1]] || "?")); }).join("") + "</ul>";
		else if (q.k === "pickimg") r += "<ul>" + q.a.map(function (k, i) { var im = D.imgs[k] || {}; return (i ? no : ok)(im.alt || k); }).join("") + "</ul>";
		r += '<p class="jrlq-ex"><b>Explication :</b> ' + esc(q.ex) + (q.ref ? ' <span class="jrlq-ref">· ' + esc(q.ref) + "</span>" : "") + "</p>";
		return r;
	}
	function dessiner() {
		var o = D.OBJ[st.obj], txt = st.txt.toLowerCase(), html = "", vus = 0, actives = 0;
		o.ch.forEach(function (q, ci) { if (!(entree(st.lg, st.obj + "-" + ci) || {}).off) actives++; });
		o.ch.forEach(function (q0, ci) {
			var id = st.obj + "-" + ci, x = entree(st.lg, id), q = effective(q0, x), rv = aRevoir(id), oc = origChange(q0, x), mod = modifiee(x);
			if (st.f === "mod" && !(x && x.d && Object.keys(x.d).length)) return;
			if (st.f === "off" && !(x && x.off)) return;
			if (st.f === "rv" && !rv) return;
			if (st.f === "orig" && !oc) return;
			if (txt && JSON.stringify(q).toLowerCase().indexOf(txt) < 0) return;
			vus++;
			var b = "";
			if (x && x.d && Object.keys(x.d).length) b += '<span class="jrlq-badge mod">Modifiée</span>';
			if (x && x.off) b += '<span class="jrlq-badge off">Désactivée</span>';
			if (rv) b += '<span class="jrlq-badge rv">' + ((entree("fr", id) || {}).off ? "À revoir : désactivée en français" : "À revoir : le français a changé") + "</span>";
			if (oc) b += '<span class="jrlq-badge orig">La question d’origine a changé depuis votre modification</span>';
			html += '<div class="jrlq-card' + (x && x.off ? " is-off" : "") + (mod ? " is-mod" : "") + '" data-id="' + id + '" data-ci="' + ci + '">'
				+ '<div class="jrlq-head"><b>' + (ci + 1) + '</b><span class="jrlq-type">' + esc(TYPE[q.k] || q.k) + "</span>" + b + '<span class="jrlq-sp"></span>'
				+ (q.k === "pickimg" ? "" : '<button type="button" class="button button-small" data-a="edit">Modifier</button>')
				+ '<button type="button" class="button button-small" data-a="off">' + (x && x.off ? "Réactiver" : "Désactiver") + "</button>"
				+ (mod ? '<button type="button" class="button button-small" data-a="reset">Rétablir l’original</button>' : "")
				+ (rv ? '<button type="button" class="button button-small" data-a="revu">Traduction à jour</button>' : "") + "</div>"
				+ (rv ? '<div class="jrlq-frref"><b>Version française actuelle :</b>' + resume(effective(FR.OBJ[st.obj].ch[ci], entree("fr", id))) + "</div>" : "")
				+ '<div class="jrlq-sum">' + resume(q) + "</div>"
				+ (mod && x.t ? '<p class="jrlq-meta">Modifiée le ' + esc(date(x.t)) + (x.u ? " par " + esc(x.u) : "") + "</p>" : "")
				+ (st.open === id ? formulaire(q0, q, ci) : "") + "</div>";
		});
		$("#jrlq-list").innerHTML = html || '<p class="jrlq-vide">Aucune question ne correspond à ce filtre.</p>';
		etat(vus + " question(s) affichée(s) sur " + o.ch.length + " · " + actives + " active(s) dans cet objectif.");
		if (st.open) { var f = $('.jrlq-card[data-id="' + st.open + '"] .jrlq-form'); if (f) { var t = f.querySelector("textarea,input"); if (t) t.focus(); } }
	}

	/* ---------- formulaire ---------- */
	var lignes = function (a) { return (a || []).join("\n"); };
	function champ(nom, label, val, aide, rows) {
		return '<label class="jrlq-f"><span>' + esc(label) + "</span>" + (rows === 0 ? '<input type="text" name="' + nom + '" value="' + esc(val) + '">' : '<textarea name="' + nom + '" rows="' + (rows || 3) + '">' + esc(val) + "</textarea>") + (aide ? '<small>' + esc(aide) + "</small>" : "") + "</label>";
	}
	function formulaire(q0, q, ci) {
		var h = '<form class="jrlq-form" data-ci="' + ci + '">';
		if (q.k === "case") h += champ("s", "Mise en situation", q.s, "", 4);
		h += champ("q", "Question", q.q, q.k === "fill" ? "Écrivez ___ (trois tirets bas) à la place du mot à trouver." : "", 2);
		if (/^(qcm|case|fill)$/.test(q.k)) h += champ("a0", "Bonne réponse", q.a[0], "", 0) + champ("a1", "Autres réponses (une par ligne)", lignes(q.a.slice(1)), "Gardez des réponses de même longueur et de même style.", 4);
		else if (q.k === "odd") h += champ("a0", "Intrus (la bonne réponse)", q.a[0], "", 0) + champ("a1", "Autres éléments (un par ligne)", lignes(q.a.slice(1)), "", 4);
		else if (q.k === "order") h += champ("a", "Étapes dans le bon ordre (une par ligne)", lignes(q.a), "3 à 6 étapes, mélangées à l’affichage.", 5);
		else if (q.k === "tf") h += '<fieldset class="jrlq-f"><span>Bonne réponse</span><label><input type="radio" name="v" value="1"' + (q.v ? " checked" : "") + "> Vrai</label> <label><input type=\"radio\" name=\"v\" value=\"0\"" + (q.v ? "" : " checked") + "> Faux</label></fieldset>";
		else if (q.k === "multi") h += champ("good", "Bonnes réponses (une par ligne)", lignes(q.good), "", 4) + champ("bad", "Mauvaises réponses (une par ligne)", lignes(q.bad), "", 3);
		else if (q.k === "num") h += '<div class="jrlq-row">' + champ("n", "Réponse attendue", q.n, "", 0) + champ("tol", "Tolérance (±)", q.tol, "", 0) + champ("u", "Unité", q.u, "", 0) + "</div>";
		else if (q.k === "match") h += champ("p", "Paires (une par ligne : gauche | droite)", q.p.map(function (p) { return p[0] + " | " + p[1]; }).join("\n"), "2 à 6 paires.", 5);
		else if (q.k === "sort") h += champ("c", "Bacs (un par ligne)", lignes(q.c), "2 à 4 bacs, dans cet ordre : bac 1, bac 2…", 3) + champ("it", "Cartes (une par ligne : texte | numéro du bac)", q.it.map(function (p) { return p[0] + " | " + (p[1] + 1); }).join("\n"), "", 6);
		h += champ("ex", "Explication (affichée après la réponse)", q.ex, "", 3) + champ("ref", "Référence (leçon, page)", q.ref, "", 0);
		h += '<p class="jrlq-err" role="alert"></p><p><button class="button button-primary" type="submit">Enregistrer</button> <button class="button" type="button" data-a="cancel">Annuler</button></p></form>';
		return h;
	}
	function lire(f, q0) {
		var v = function (n) { var e = f.elements[n]; return e ? String(e.value).trim() : ""; };
		var ls = function (n) { return v(n).split("\n").map(function (s) { return s.trim(); }).filter(Boolean); };
		var o = { q: v("q"), ex: v("ex"), ref: v("ref") }, k = q0.k, err = "";
		if (k === "case") { o.s = v("s"); if (!o.s) err = "La mise en situation est vide."; }
		if (!o.q) err = "La question est vide.";
		if (/^(qcm|case|fill|odd)$/.test(k)) { o.a = [v("a0")].concat(ls("a1")); if (!o.a[0] || o.a.length < (k === "odd" ? 3 : 2)) err = k === "odd" ? "Il faut l’intrus et au moins deux autres éléments." : "Il faut la bonne réponse et au moins une autre réponse."; }
		if (k === "fill" && o.q.indexOf("___") < 0) err = "La question doit contenir ___ à la place du mot à trouver.";
		if (k === "order") { o.a = ls("a"); if (o.a.length < 2) err = "Il faut au moins deux étapes."; }
		if (k === "tf") { var r = f.querySelector('input[name="v"]:checked'); o.v = !!(r && r.value === "1"); }
		if (k === "multi") { o.good = ls("good"); o.bad = ls("bad"); if (!o.good.length || !o.bad.length) err = "Il faut au moins une bonne et une mauvaise réponse."; }
		if (k === "num") { o.n = parseFloat(v("n").replace(",", ".")); o.tol = parseFloat(v("tol").replace(",", ".") || "0"); o.u = v("u"); if (isNaN(o.n) || isNaN(o.tol) || o.tol < 0) err = "La réponse et la tolérance doivent être des nombres."; }
		if (k === "match") { o.p = ls("p").map(function (l) { var i = l.indexOf("|"); return i < 0 ? null : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }); if (o.p.some(function (p) { return !p || !p[0] || !p[1]; }) || o.p.length < 2) err = "Chaque paire s’écrit « gauche | droite », au moins deux paires."; }
		if (k === "sort") {
			o.c = ls("c"); if (o.c.length < 2 || o.c.length > 4) err = "Il faut 2 à 4 bacs.";
			o.it = ls("it").map(function (l) { var i = l.lastIndexOf("|"), n = i < 0 ? NaN : parseInt(l.slice(i + 1), 10); return i < 0 || isNaN(n) || n < 1 || n > o.c.length ? null : [l.slice(0, i).trim(), n - 1]; });
			if (!err && (o.it.length < 2 || o.it.some(function (p) { return !p || !p[0]; }))) err = "Chaque carte s’écrit « texte | numéro du bac » (de 1 à " + o.c.length + ").";
		}
		if (!o.ex) err = err || "L’explication est vide.";
		if (!q0.ref && !o.ref) delete o.ref;
		var d = {}; Object.keys(o).forEach(function (c) { if (o[c] === "" && (q0[c] == null || q0[c] === "")) return; if (JSON.stringify(o[c]) !== JSON.stringify(q0[c])) d[c] = o[c]; });
		return { err: err, d: d };
	}

	/* ---------- actions ---------- */
	function envoyer(op, id, extra) {
		var x = { op: op, jeu: st.jeu, lg: st.lg, id: id }; Object.keys(extra || {}).forEach(function (k) { x[k] = extra[k]; });
		etat("Enregistrement…");
		return ajax(x).then(function (r) { OV = r || {}; var j = jeu(), n = 0; Object.keys(OV).forEach(function (l) { Object.keys(OV[l] || {}).forEach(function (k) { if (modifiee(OV[l][k])) n++; }); }); j.n = n; var s = $("#jrlq-jeu"); s.options[s.selectedIndex].textContent = j.titre + (n ? " (" + n + " modif.)" : ""); remplirObjectifs(); dessiner(); })
			.catch(function (e) { etat(e.message); });
	}
	$("#jrlq-list").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-a]"); if (!b) return;
		var card = b.closest(".jrlq-card"), id = card.dataset.id, ci = +card.dataset.ci, q0 = D.OBJ[st.obj].ch[ci], x = entree(st.lg, id) || {};
		var a = b.dataset.a;
		if (a === "edit") { st.open = id; dessiner(); return; }
		if (a === "cancel") { st.open = ""; dessiner(); return; }
		if (a === "off") {
			if (!x.off) {
				var act = 0; D.OBJ[st.obj].ch.forEach(function (q, i) { if (!(entree(st.lg, st.obj + "-" + i) || {}).off) act++; });
				if (act - 1 < MIN_ACTIVES) { etat("Impossible : chaque objectif doit garder au moins " + MIN_ACTIVES + " questions actives."); return; }
			}
			envoyer("enregistrer", id, { d: JSON.stringify(x.d || {}), off: x.off ? "" : "1", h: empreinte(q0) }); return;
		}
		if (a === "reset") { if (window.confirm("Rétablir la question d’origine ? Vos modifications de cette question seront perdues.")) { st.open = ""; envoyer("retablir", id); } return; }
		if (a === "revu") { envoyer("revu", id); }
	});
	$("#jrlq-list").addEventListener("submit", function (e) {
		e.preventDefault(); var f = e.target, ci = +f.dataset.ci, id = st.obj + "-" + ci, q0 = D.OBJ[st.obj].ch[ci], x = entree(st.lg, id) || {};
		var r = lire(f, q0); if (r.err) { f.querySelector(".jrlq-err").textContent = r.err; return; }
		st.open = ""; envoyer("enregistrer", id, { d: JSON.stringify(r.d), off: x.off ? "1" : "", h: empreinte(q0) });
	});
	$("#jrlq-jeu").addEventListener("change", function (e) { st.jeu = e.target.value; st.obj = 0; st.open = ""; ouvrirJeu(); });
	$("#jrlq-lg").addEventListener("change", function (e) { st.lg = e.target.value; st.open = ""; ouvrirJeu(); });
	$("#jrlq-obj").addEventListener("change", function (e) { st.obj = +e.target.value; st.open = ""; dessiner(); });
	$("#jrlq-f").addEventListener("change", function (e) { st.f = e.target.value; dessiner(); });
	$("#jrlq-txt").addEventListener("input", function (e) { st.txt = e.target.value.trim(); dessiner(); });

	if (!C.jeux.length) { etat("Aucun jeu installé."); return; }
	remplirJeux(); ouvrirJeu();
})();
