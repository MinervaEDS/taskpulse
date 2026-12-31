/* "Your account" page: change name, email, password and photo, or delete the account. */
(function () {
  "use strict";
  var CFG = window.MINERVA_CONFIG || {};
  var ADMINS = (CFG.adminEmails || []).map(function (e) { return String(e).trim().toLowerCase(); });
  var app = document.getElementById("app");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  if (!window.firebase || !CFG.firebase || /PASTE_/.test(CFG.firebase.apiKey || "")) { app.innerHTML = '<div class="banner" style="margin-top:20px">Add your Firebase settings to <code>js/firebase-config.js</code> first.</div>'; return; }
  firebase.initializeApp(CFG.firebase);
  var auth = firebase.auth(), fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (_) {}
  var photo = null, linked = false;

  function usesPassword(u) { return (u.providerData || []).some(function (p) { return p && p.providerId === "password"; }); }
  function msg(id, t, ok) { var m = document.getElementById(id); if (m) { m.textContent = t; m.className = "msg " + (ok ? "ok" : "err"); } }
  function friendly(e) {
    var c = (e && e.code) || "";
    return ({ "auth/invalid-credential": "Current password is wrong.", "auth/wrong-password": "Current password is wrong.", "auth/weak-password": "Use a password of at least 8 characters.",
      "auth/email-already-in-use": "Another account already uses that email.", "auth/invalid-email": "That email address doesn’t look right.",
      "auth/requires-recent-login": "For safety, sign out and sign in again, then retry.", "auth/too-many-requests": "Too many tries. Wait a few minutes.",
      "auth/popup-closed-by-user": "The Google window was closed." })[c] || (e && e.message) || "Something went wrong.";
  }
  /* Firebase asks for the password (or Google) again before changing the email or password, or deleting the account. */
  function reauth(u, pw) {
    if (usesPassword(u)) return u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, pw || ""));
    return u.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
  }
  function pwField(id) { return '<label>Current password<input type="password" id="' + id + '" autocomplete="current-password"></label>'; }

  function render() {
    var u = auth.currentUser, pwd = usesPassword(u);
    app.innerHTML = '<div class="head"><div><h1>Your account</h1><p class="muted" style="margin:4px 0 0">' + esc(u.email) + '</p></div></div>' +
      '<div class="card"><h2>Photo</h2>' +
      (linked ? '<div class="row"><span id="phPrev">' + (photo ? '<img class="av" src="' + esc(photo) + '" style="width:72px;height:72px">' : '<span class="av" style="width:72px;height:72px;font-size:26px">' + esc((u.displayName || u.email || "?")[0].toUpperCase()) + '</span>') + '</span>' +
        '<label style="flex:1">Choose a picture (JPG or PNG)<input type="file" id="phFile" accept="image/jpeg,image/png,image/webp"></label></div>' +
        '<div class="row"><button class="primary" data-act="phSave">Save photo</button>' + (photo ? '<button class="ghost" data-act="phDel">Remove photo</button>' : '') + '<span class="msg" id="phMsg"></span></div>'
        : '<p class="muted">You can add a photo once an admin has confirmed your account.</p>') + '</div>' +
      '<div class="card"><h2>Name</h2><form data-f="name"><label>Full name<input id="nmVal" value="' + esc(u.displayName || "") + '" autocomplete="name"></label><div class="row"><button class="primary">Save name</button><span class="msg" id="nmMsg"></span></div></form></div>' +
      '<div class="card"><h2>Email</h2><p class="muted" style="margin:0">We’ll send a link to the new address. Your email changes when you click it; then sign in with the new address.</p><form data-f="email"><label>New email<input type="email" id="emVal" autocomplete="email"></label>' + (pwd ? pwField("emPw") : "") + '<div class="row"><button class="primary">Send link</button><span class="msg" id="emMsg"></span></div></form></div>' +
      (pwd ? '<div class="card"><h2>Password</h2><form data-f="pw">' + pwField("pwOld") + '<label>New password (8+ characters)<input type="password" id="pwNew" autocomplete="new-password"></label><div class="row"><button class="primary">Change password</button><span class="msg" id="pwMsg"></span></div></form></div>'
        : '<div class="card"><h2>Password</h2><p class="muted" style="margin:0">You sign in with Google, so your password is managed by Google.</p></div>') +
      '<div class="card danger"><h2>Delete account</h2><p class="muted" style="margin:0">This deletes your sign-in. Your time log and tasks stay with the team, and an admin can link them to a new account later.</p><form data-f="del">' + (pwd ? pwField("delPw") : "") + '<label style="flex-direction:row;align-items:center;gap:8px;color:var(--text)"><input type="checkbox" id="delOk"> I understand</label><div class="row"><button>Delete my account</button><span class="msg" id="delMsg"></span></div></form></div>';
  }

  /* Shrink the picture to 256 × 256 so it stays small. */
  function toDataUrl(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = 256, c = document.createElement("canvas"); c.width = s; c.height = s;
        var m = Math.min(img.width, img.height), sx = (img.width - m) / 2, sy = (img.height - m) / 2;
        c.getContext("2d").drawImage(img, sx, sy, m, m, 0, 0, s, s); URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function () { rej(new Error("That file isn’t a picture this browser can read.")); };
      img.src = url;
    });
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-act]"); if (!b) return;
    var u = auth.currentUser;
    if (b.dataset.act === "phSave") {
      var f = document.getElementById("phFile").files[0]; if (!f) { msg("phMsg", "Choose a picture first."); return; }
      b.disabled = true;
      toDataUrl(f).then(function (src) { return fs.doc("photos/" + u.uid).set({ src: src, at: new Date().toISOString() }).then(function () { photo = src; render(); msg("phMsg", "Saved.", true); }); })
        .catch(function (e) { msg("phMsg", e.code === "permission-denied" ? "Your account isn’t confirmed yet." : (e.message || "Couldn’t save.")); }).then(function () { b.disabled = false; });
    }
    if (b.dataset.act === "phDel") { fs.doc("photos/" + u.uid).delete().then(function () { photo = null; render(); msg("phMsg", "Removed.", true); }); }
  });

  document.addEventListener("submit", function (ev) {
    var f = ev.target.dataset.f; if (!f) return; ev.preventDefault();
    var u = auth.currentUser, btn = ev.target.querySelector("button"), v = function (id) { var el = document.getElementById(id); return el ? el.value : ""; };
    function go(p, id, okText) { btn.disabled = true; p.then(function () { if (okText) msg(id, okText, true); }, function (e) { msg(id, friendly(e)); }).then(function () { btn.disabled = false; }); }
    if (f === "name") {
      var n = v("nmVal").trim(); if (!n) { msg("nmMsg", "Enter your name."); return; }
      go(u.updateProfile({ displayName: n }).then(function () { return fs.doc("profiles/" + u.uid).set({ name: n, email: (u.email || "").toLowerCase(), at: new Date().toISOString() }, { merge: true }); }), "nmMsg", "Saved. (Your name on the team list is set by the admin.)");
    }
    if (f === "email") {
      var ne = v("emVal").trim().toLowerCase(); if (!ne) { msg("emMsg", "Enter the new email."); return; }
      go(fs.doc("config/access").get().then(function (s) {
        var d = s.exists ? (s.data().domains || []) : [];
        if (d.length && d.indexOf(ne.split("@")[1]) < 0 && ADMINS.indexOf(ne) < 0) throw { message: "Use your work email (" + d.map(function (x) { return "@" + x; }).join(" or ") + ")." };
        return reauth(u, v("emPw"));
      }).then(function () { return u.verifyBeforeUpdateEmail(ne); }), "emMsg", "Link sent to " + ne + ". Open it to finish.");
    }
    if (f === "pw") {
      if (v("pwNew").length < 8) { msg("pwMsg", "Use a password of at least 8 characters."); return; }
      go(reauth(u, v("pwOld")).then(function () { return u.updatePassword(v("pwNew")); }), "pwMsg", "Password changed.");
    }
    if (f === "del") {
      if (!document.getElementById("delOk").checked) { msg("delMsg", "Tick “I understand” first."); return; }
      go(reauth(u, v("delPw")).then(function () {
        var uid = u.uid;
        return Promise.all(["photos/", "claims/", "profiles/"].map(function (p) { return fs.doc(p + uid).delete().catch(function () {}); }))
          .then(function () { return u.delete(); }).then(function () { location.href = "./"; });
      }), "delMsg", "");
    }
  });

  auth.onAuthStateChanged(function (u) {
    if (!u) { app.innerHTML = '<div class="banner" style="margin-top:20px">Sign in on the <a href="./">dashboard</a> first.</div>'; return; }
    fs.doc("people/" + u.uid).get().then(function (s) { linked = s.exists; }, function () { linked = false; })
      .then(function () { return fs.doc("photos/" + u.uid).get().then(function (s) { photo = s.exists ? s.data().src : null; }, function () {}); })
      .then(function () {
        if (!linked && ADMINS.indexOf((u.email || "").toLowerCase()) >= 0) linked = true; /* admins can always save a photo */
        render();
      });
  });
})();
