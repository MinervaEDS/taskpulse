/* Minerva Pipeline: sign-in and data layer for the hosted website.
   The dashboard (js/app.js) was written for claude.ai, where `claude.use('db')` and `claude.use('user')`
   gave it a database and the signed-in person. This file provides the same two things on top of
   Firebase Authentication and Cloud Firestore, shows the sign-up / sign-in screens, and starts
   the dashboard only after someone is signed in with a verified email address. */
(function () {
  "use strict";
  var CFG = window.MINERVA_CONFIG || {};
  var ADMINS = (CFG.adminEmails || []).map(function (e) { return String(e).trim().toLowerCase(); });
  var app = document.getElementById("app");

  if (!window.firebase || !CFG.firebase || /PASTE_/.test(CFG.firebase.apiKey || "")) {
    app.innerHTML = '<div class="banner" style="margin-top:20px">This site isn’t set up yet: add your Firebase settings to <code>js/firebase-config.js</code> (see README.md).</div>';
    return;
  }

  firebase.initializeApp(CFG.firebase);
  var auth = firebase.auth();
  var fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (_) {}
  var FieldPath = firebase.firestore.FieldPath;

  /* ================= data layer ================= */

  /* Firestore error codes use dashes (permission-denied); the dashboard expects underscores. */
  function normErr(e) {
    var code = e && e.code ? String(e.code).replace(/^firestore\//, "").replace(/-/g, "_") : "error";
    return { code: code, message: (e && e.message) || String(e) };
  }
  function wrapP(p) { return p.catch(function (e) { throw normErr(e); }); }

  /* Firestore can't store an array directly inside another array, which the dashboard's time history uses.
     Inner arrays are stored as {__arr:[...]} and turned back into arrays when read. */
  function isPlain(v) { return v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype; }
  function enc(v, inArr) {
    if (Array.isArray(v)) { var a = v.map(function (x) { return enc(x, true); }); return inArr ? { __arr: a } : a; }
    if (isPlain(v)) { var o = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) o[k] = enc(v[k], false); }); return o; }
    return v;
  }
  function dec(v) {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if (typeof v.toDate === "function" && typeof v.seconds === "number") return v.toDate().toISOString();
      var keys = Object.keys(v);
      if (keys.length === 1 && keys[0] === "__arr" && Array.isArray(v.__arr)) return v.__arr.map(dec);
      var o = {}; keys.forEach(function (k) { o[k] = dec(v[k]); }); return o;
    }
    return v;
  }

  function docSnap(s) {
    return { exists: !!s.exists, id: s.id, data: function () { return s.exists ? dec(s.data()) : undefined; } };
  }
  function querySnap(s) {
    var docs = s.docs.map(docSnap);
    return { docs: docs, size: docs.length, empty: docs.length === 0, forEach: function (f) { docs.forEach(f); } };
  }

  /* The dashboard's update() merges nested objects (update({given:{id:{dueDate}}}) changes only dueDate).
     Firestore's update() would replace the whole `given` map, so nested objects are turned into field paths. */
  function flatten(obj, prefix, out) {
    Object.keys(obj).forEach(function (k) {
      var v = obj[k]; if (v === undefined) return;
      var p = prefix.concat(k);
      if (isPlain(v) && Object.keys(v).length) flatten(v, p, out); else out.push([p, v]);
    });
    return out;
  }

  function DocRef(ref) {
    this._r = ref; this.id = ref.id; this.path = ref.path;
  }
  DocRef.prototype.get = function () { return wrapP(this._r.get().then(docSnap)); };
  DocRef.prototype.set = function (data) { return wrapP(this._r.set(enc(data || {}, false))); };
  DocRef.prototype.update = function (patch) {
    var pairs = flatten(patch || {}, [], []);
    if (!pairs.length) return Promise.resolve();
    var args = [];
    pairs.forEach(function (pv) { args.push(Reflect.construct(FieldPath, pv[0]), enc(pv[1], false)); });
    return wrapP(this._r.update.apply(this._r, args));
  };
  DocRef.prototype.delete = function () { return wrapP(this._r.delete()); };
  DocRef.prototype.onSnapshot = function (next, err) {
    return this._r.onSnapshot(function (s) { next(docSnap(s)); }, function (e) { if (err) err(normErr(e)); });
  };
  DocRef.prototype.collection = function (p) { return new Query(this._r.collection(p), true); };
  /* Short save lock: the dashboard calls acquire() before saving a shared document (projects, roster, hub,
     templates, goal edits, time history) so two people saving at once take turns instead of overwriting. */
  DocRef.prototype.acquire = function (o) {
    var lock = fs.doc("locks/l_" + this.path.replace(/\//g, "__")), holder = (o && o.holder) || "?", ttl = (o && o.ttlMs) || 4000;
    return wrapP(fs.runTransaction(function (tx) {
      return tx.get(lock).then(function (s) {
        var d = s.exists ? s.data() : null, now = Date.now();
        if (d && d.until > now && d.holder !== holder) return { acquired: false };
        tx.set(lock, { holder: holder, until: now + ttl });
        return { acquired: true };
      });
    }));
  };

  function Query(q, isCol) { this._q = q; this._col = isCol; }
  Query.prototype.where = function (f, op, v) { return new Query(this._q.where(f, op, v), false); };
  Query.prototype.orderBy = function (f, d) { return new Query(this._q.orderBy(f, d), false); };
  Query.prototype.limit = function (n) { return new Query(this._q.limit(n), false); };
  Query.prototype.get = function () { return wrapP(this._q.get().then(querySnap)); };
  Query.prototype.onSnapshot = function (next, err) {
    return this._q.onSnapshot(function (s) { next(querySnap(s)); }, function (e) { if (err) err(normErr(e)); });
  };
  Query.prototype.doc = function (id) { return new DocRef(id ? this._q.doc(id) : this._q.doc()); };

  var db = {
    doc: function (path) { return new DocRef(fs.doc(path)); },
    collection: function (path) { return new Query(fs.collection(path), true); }
  };

  /* ================= signed-in person ================= */
  var current = null, extraAdmins = [], alerts = null;
  function isAdminUser(u) { var e = u && u.email && u.email.toLowerCase(); return !!(u && u.emailVerified && e && (ADMINS.indexOf(e) >= 0 || extraAdmins.indexOf(e) >= 0)); }
  function allAdmins() { var o = ADMINS.slice(); extraAdmins.forEach(function (e) { if (o.indexOf(e) < 0) o.push(e); }); return o; }
  var userApi = {
    id: function () { return Promise.resolve(current ? current.uid : null); },
    canEdit: function () { return Promise.resolve(isAdminUser(current)); },
    /* Names for account ids (used on the admin's "Link requests" list), shown as "Name (email)". */
    profiles: function (ids) {
      var out = {};
      return Promise.all((ids || []).map(function (id) {
        return fs.doc("profiles/" + id).get().then(function (s) {
          if (s.exists) { var d = s.data(); out[id] = { name: (d.name || "") + (d.email ? " (" + d.email + ")" : "") }; }
        }).catch(function () {});
      })).then(function () { return out; });
    }
  };

  window.claude = {
    use: function (name) {
      if (name === "db") return Promise.resolve(db);
      if (name === "user") return Promise.resolve(userApi);
      return Promise.reject({ code: "unavailable", message: "Not available on this site: " + name });
    }
  };

  /* ================= sign-in screens ================= */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var mode = "signin", note = "", noteOk = false, busy = false;

  function friendly(e) {
    var c = (e && e.code) || "";
    var M = {
      "auth/invalid-email": "That email address doesn’t look right.",
      "auth/missing-password": "Enter your password.",
      "auth/invalid-credential": "Email or password is wrong.",
      "auth/wrong-password": "Email or password is wrong.",
      "auth/user-not-found": "There’s no account with that email. Create one instead.",
      "auth/email-already-in-use": "There’s already an account with that email. Sign in instead.",
      "auth/weak-password": "Use a password of at least 8 characters.",
      "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
      "auth/popup-closed-by-user": "The Google window was closed before signing in.",
      "auth/network-request-failed": "Can’t reach the sign-in service. Check your connection.",
      "auth/operation-not-allowed": "This sign-in method isn’t turned on in Firebase yet.",
      "auth/unauthorized-domain": "This web address isn’t on Firebase’s list of authorized domains yet."
    };
    return M[c] || (e && e.message) || "Something went wrong. Try again.";
  }

  function shell(inner) {
    app.innerHTML = '<div class="auth"><div class="card authCard"><div class="authBrand">' + esc(CFG.siteName || "Minerva Pipeline") + '</div>' + inner + "</div></div>";
  }
  function msgHTML() { return '<div class="msg ' + (note ? (noteOk ? "ok" : "err") : "") + '" id="authMsg" role="status">' + esc(note) + "</div>"; }
  var googleBtn = function () {
    return CFG.enableGoogle ? '<div class="authOr"><span>or</span></div><button type="button" class="authGoogle" data-auth="google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Continue with Google</button>' : "";
  };

  function showAuth() {
    if (mode === "signup") {
      shell('<h1>Create your account</h1><p class="muted">Use your work email. After you verify it, pick your name and Madhu confirms you.</p>' +
        '<form id="authForm" class="authForm" novalidate><label>Full name<input name="name" autocomplete="name" required></label>' +
        '<label>Work email<input name="email" type="email" autocomplete="email" required></label>' +
        '<label>Password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label>' +
        '<button class="primary" type="submit">Create account</button>' + msgHTML() + "</form>" + googleBtn() +
        '<p class="authSwitch">Already have an account? <a href="#" data-auth="signin">Sign in</a></p>');
    } else if (mode === "reset") {
      shell('<h1>Reset your password</h1><p class="muted">We’ll email you a link to choose a new password.</p>' +
        '<form id="authForm" class="authForm" novalidate><label>Email<input name="email" type="email" autocomplete="email" required></label>' +
        '<button class="primary" type="submit">Send reset link</button>' + msgHTML() + "</form>" +
        '<p class="authSwitch"><a href="#" data-auth="signin">Back to sign in</a></p>');
    } else {
      shell('<h1>Sign in</h1><p class="muted">Open your own board and time log.</p>' +
        '<form id="authForm" class="authForm" novalidate><label>Email<input name="email" type="email" autocomplete="email" required></label>' +
        '<label>Password<input name="password" type="password" autocomplete="current-password" required></label>' +
        '<button class="primary" type="submit">Sign in</button>' + msgHTML() + "</form>" + googleBtn() +
        '<p class="authSwitch"><a href="#" data-auth="reset">Forgot password?</a> · New here? <a href="#" data-auth="signup">Create an account</a></p>');
    }
    var f = document.getElementById("authForm"); var first = f && f.querySelector("input"); if (first) first.focus();
  }

  function showVerify(u) {
    shell('<h1>Check your email</h1><p class="muted">We sent a verification link to <b>' + esc(u.email) + '</b>. Open it, then come back here.</p>' +
      '<div class="authForm"><button class="primary" type="button" data-auth="verified">I’ve verified my email</button>' +
      '<button type="button" class="ghost" data-auth="resend">Send the link again</button>' + msgHTML() + "</div>" +
      '<p class="authSwitch">Wrong account? <a href="#" data-auth="signout">Sign out</a></p>');
  }

  function setNote(t, ok) { note = t; noteOk = !!ok; var m = document.getElementById("authMsg"); if (m) { m.textContent = t; m.className = "msg " + (t ? (ok ? "ok" : "err") : ""); } }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-auth]"); if (b) {
      ev.preventDefault(); var a = b.dataset.auth;
      if (a === "signin" || a === "signup" || a === "reset") { mode = a; note = ""; showAuth(); return; }
      if (a === "google") {
        var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
        auth.signInWithPopup(p).catch(function (e) {
          if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return auth.signInWithRedirect(p);
          setNote(friendly(e));
        });
        return;
      }
      if (a === "resend") { var u = auth.currentUser; if (u) u.sendEmailVerification().then(function () { setNote("Sent. Check your inbox and spam folder.", true); }, function (e) { setNote(friendly(e)); }); return; }
      if (a === "verified") {
        var u2 = auth.currentUser; if (!u2) return;
        u2.reload().then(function () { return auth.currentUser.getIdToken(true); }).then(function () {
          if (auth.currentUser.emailVerified) start(auth.currentUser); else setNote("Not verified yet. Open the link in the email first.");
        }, function (e) { setNote(friendly(e)); });
        return;
      }
      if (a === "signout") { auth.signOut(); return; }
    }
    var so = ev.target.closest && ev.target.closest("#signOutBtn");
    if (so) { auth.signOut().then(function () { location.hash = ""; location.reload(); }); }
  });

  document.addEventListener("submit", function (ev) {
    if (!ev.target || ev.target.id !== "authForm") return;
    ev.preventDefault(); if (busy) return;
    var fd = new FormData(ev.target);
    var email = String(fd.get("email") || "").trim(), pw = String(fd.get("password") || ""), name = String(fd.get("name") || "").trim();
    var btn = ev.target.querySelector("button[type=submit]");
    function done() { busy = false; if (btn) btn.disabled = false; }
    busy = true; if (btn) btn.disabled = true; setNote("");
    if (mode === "reset") {
      if (!email) { setNote("Enter your email."); done(); return; }
      auth.sendPasswordResetEmail(email).then(function () { setNote("If there’s an account for that email, a reset link is on its way.", true); }, function (e) { setNote(friendly(e)); }).then(done);
      return;
    }
    if (mode === "signup") {
      if (!name) { setNote("Enter your full name."); done(); return; }
      if (pw.length < 8) { setNote("Use a password of at least 8 characters."); done(); return; }
      getAccess().then(function (domains) {
        if (domains.length && domains.indexOf(domainOf(email)) < 0 && ADMINS.indexOf(email.toLowerCase()) < 0) throw { code: "x/domain", message: "Use your work email (" + domains.map(function (d) { return "@" + d; }).join(" or ") + ")." };
        return auth.createUserWithEmailAndPassword(email, pw);
      }).then(function (cred) {
        return cred.user.updateProfile({ displayName: name }).then(function () { return cred.user.sendEmailVerification(); }).then(function () { return saveProfile(cred.user); });
      }).then(function () { note = ""; if (auth.currentUser) showVerify(auth.currentUser); }, function (e) { setNote(e && e.code === "x/domain" ? e.message : friendly(e)); }).then(done);
      return;
    }
    auth.signInWithEmailAndPassword(email, pw).catch(function (e) { setNote(friendly(e)); }).then(done);
  });

  function saveProfile(u) {
    return fs.doc("profiles/" + u.uid).set({ name: u.displayName || (u.email || "").split("@")[0], email: (u.email || "").toLowerCase(), at: new Date().toISOString() }, { merge: true }).catch(function () {});
  }

  function blockedScreen(title, text) {
    shell('<h1>' + esc(title) + '</h1><p class="muted">' + text + '</p><p class="authSwitch"><a href="#" data-auth="signout">Sign out</a></p>');
  }
  function domainOf(e) { return String(e || "").toLowerCase().split("@")[1] || ""; }
  function getAccess() { return fs.doc("config/access").get().then(function (s) { return s.exists ? (s.data().domains || []) : []; }, function () { return []; }); }

  var started = false;
  function start(u) {
    if (started) return; started = true;
    current = u;
    var email = (u.email || "").toLowerCase();
    app.innerHTML = '<div class="banner" style="margin-top:20px">Loading your dashboard…</div>';
    getAccess().then(function (domains) {
      if (domains.length && domains.indexOf(domainOf(email)) < 0 && ADMINS.indexOf(email) < 0) {
        started = false;
        blockedScreen("Use your work email", "This site only accepts " + domains.map(function (d) { return "<b>@" + esc(d) + "</b>"; }).join(" or ") + " email addresses. Sign out and create an account with your work email.");
        return;
      }
      return fs.doc("config/admins").get().then(function (s) { extraAdmins = s.exists ? (s.data().emails || []).map(function (x) { return String(x).toLowerCase(); }) : []; },
        function (e) { if (e && e.code === "permission-denied") throw e; })
      .then(function () { return saveProfile(u); })
      .then(function () {
        /* An invitation from an admin turns into a link request automatically. */
        return fs.doc("invites/" + email).get().then(function (s) {
          if (!s.exists || !s.data().key) return;
          var key = s.data().key;
          return fs.doc("people/" + u.uid).get().then(function (p) { return p.exists; }, function () { return false; }).then(function (linked) {
            if (linked) return;
            return fs.doc("claims/" + u.uid).get().then(function (c) {
              if (!c.exists) return fs.doc("claims/" + u.uid).set({ key: key, at: new Date().toISOString(), invited: true });
            });
          });
        }).catch(function () {});
      })
      .then(function () {
        fs.doc("config/alerts").onSnapshot(function (s) { alerts = s.exists ? s.data() : null; }, function () {});
        window.MINERVA_AUTH = { uid: u.uid, email: u.email, admin: isAdminUser(u) };
        var sc = document.createElement("script"); sc.src = "js/app.js"; document.body.appendChild(sc);
      }, function (e) {
        started = false;
        blockedScreen("No access", "This account (" + esc(u.email) + ") can’t open the dashboard. If you think that’s wrong, ask an admin.");
      });
    });
  }

  /* ================= email alerts =================
     Written to the "mail" collection, which the Firebase "Trigger Email" extension sends (see README).
     Off until an admin turns them on in Setup. */
  var SITE = location.origin + location.pathname.replace(/[^/]*$/, "");
  function alertOn(type) { return !!(alerts && alerts.on && alerts[type] !== false); }
  function sendMail(to, subject, text) {
    to = (to || []).filter(Boolean); if (!to.length) return;
    fs.collection("mail").add({ to: to, message: { subject: subject, text: text + "\n\n" + SITE } }).catch(function (e) { console.warn("alert not sent", e && e.code); });
  }
  function emailOf(uid) { return fs.doc("profiles/" + uid).get().then(function (s) { return s.exists ? s.data().email : null; }, function () { return null; }); }
  var reviewQ = {};
  window.MINERVA_NOTIFY = function (type, d) {
    try {
      if (!alertOn(type === "review" ? "review" : type)) return;
      var site = CFG.siteName || "Minerva Pipeline";
      if (type === "claim") {
        sendMail(allAdmins(), site + ": " + (current.displayName || current.email) + " asked to be linked",
          (current.displayName || "Someone") + " (" + current.email + ") signed in and says they are " + d.name + ". Confirm or dismiss it under Needs you → Link requests.");
      } else if (type === "assigned") {
        emailOf(d.uid).then(function (to) {
          var it = d.item || {};
          sendMail([to], site + ": new task, " + (it.title || "untitled"), "You have a new task: " + (it.title || "untitled") + (it.dueDate ? "\nDue: " + it.dueDate : "") + (it.allocatedHours ? "\nTime: " + it.allocatedHours + " h" : "") + (it.details ? "\n\n" + it.details : ""));
        });
      } else if (type === "review") {
        var ent = (d.body && d.body.entries) || {}, q = reviewQ[d.uid] || (reviewQ[d.uid] = { approved: 0, rejected: 0, t: null });
        Object.keys(ent).forEach(function (k) { var st = ent[k] && ent[k].state; if (st === "approved") q.approved++; else if (st === "rejected") q.rejected++; });
        if (!q.approved && !q.rejected) return;
        clearTimeout(q.t);
        q.t = setTimeout(function () {
          var a = q.approved, r = q.rejected; delete reviewQ[d.uid];
          emailOf(d.uid).then(function (to) {
            sendMail([to], site + ": time " + (r ? "needs changes" : "approved"),
              (a ? a + " time entr" + (a === 1 ? "y was" : "ies were") + " approved. " : "") + (r ? r + " time entr" + (r === 1 ? "y needs" : "ies need") + " changes: open your time log to see why." : ""));
          });
        }, 8000);
      }
    } catch (e) { console.warn("alert failed", e); }
  };

  auth.getRedirectResult().catch(function (e) { note = friendly(e); });
  auth.onAuthStateChanged(function (u) {
    if (started) { if (!u || u.uid !== current.uid) location.reload(); return; }
    if (!u) { showAuth(); return; }
    if (!u.emailVerified) { showVerify(u); return; }
    /* Make sure the security rules see the verified email (the token may predate verification). */
    u.getIdTokenResult().then(function (t) {
      if (t.claims.email_verified) return; return u.getIdToken(true);
    }).catch(function () {}).then(function () { start(u); });
  });
})();
