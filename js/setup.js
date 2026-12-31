/* Admin setup page (website version of Minerva Pipeline).
   Team roster, invitations, unlinking and removing access, who can sign up, admins, email alerts,
   backup, import, and CSV exports for the Google Sheet. Only admins can open it. */
(function () {
  "use strict";
  var CFG = window.MINERVA_CONFIG || {};
  var ADMINS = (CFG.adminEmails || []).map(function (e) { return String(e).trim().toLowerCase(); });
  var app = document.getElementById("app");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  if (!window.firebase || !CFG.firebase || /PASTE_/.test(CFG.firebase.apiKey || "")) {
    app.innerHTML = '<div class="banner" style="margin-top:20px">Add your Firebase settings to <code>js/firebase-config.js</code> first.</div>'; return;
  }
  firebase.initializeApp(CFG.firebase);
  var auth = firebase.auth(), fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (_) {}
  var SITE = location.origin + location.pathname.replace(/[^/]*$/, "");

  /* Same nested-array encoding as js/backend.js. */
  function isPlain(v) { return v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype; }
  function enc(v, inArr) {
    if (Array.isArray(v)) { var a = v.map(function (x) { return enc(x, true); }); return inArr ? { __arr: a } : a; }
    if (isPlain(v)) { var o = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) o[k] = enc(v[k], false); }); return o; }
    return v;
  }
  function dec(v) {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === "object") {
      if (typeof v.toDate === "function" && typeof v.seconds === "number") return v.toDate().toISOString();
      var k = Object.keys(v); if (k.length === 1 && k[0] === "__arr" && Array.isArray(v.__arr)) return v.__arr.map(dec);
      var o = {}; k.forEach(function (x) { o[x] = dec(v[x]); }); return o;
    }
    return v;
  }
  function getDoc(p) { return fs.doc(p).get().then(function (s) { return s.exists ? dec(s.data()) : null; }); }
  function getCol(p) { return fs.collection(p).get().then(function (s) { var o = {}; s.docs.forEach(function (d) { o[d.id] = dec(d.data()); }); return o; }); }
  function download(name, text, type) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type || "application/json" })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function today() { return new Date().toISOString().slice(0, 10); }

  var FALLBACK = { nancy: "#FF5CC8", sirisha: "#22D3EE", pravalika: "#A3E635", pranav: "#FBBF24", pooja: "#A78BFA" };
  function defColor(e, i) { return FALLBACK[e.key] || PALETTE[i % PALETTE.length]; }
  var PALETTE = ["#FF5CC8", "#22D3EE", "#A3E635", "#FBBF24", "#A78BFA", "#60A5FA", "#F87171", "#34D399"];
  var S = { team: [], trackingStart: "", rest: {}, profiles: {}, photos: {}, invites: {}, blocked: {}, admins: [], domains: [], alerts: {}, claims: {} };

  function slug(s) { return String(s || "").toLowerCase().trim().split(/\s+/)[0].replace(/[^a-z0-9_-]/g, ""); }
  function who(uid) { var p = S.profiles[uid]; return p ? esc(p.name || "") + ' <span class="muted">' + esc(p.email || "") + "</span>" : '<span class="muted">' + esc(uid) + "</span>"; }
  function msg(id, t, ok) { var m = document.getElementById(id); if (m) { m.textContent = t; m.className = "msg " + (ok ? "ok" : "err"); } }

  function render() {
    var inviteByKey = {}; Object.keys(S.invites).forEach(function (em) { inviteByKey[S.invites[em].key] = em; });
    var rows = S.team.map(function (e, i) {
      var acct;
      if (e.virtual) acct = '<span class="chip info">Virtual assistant</span>';
      else if (e.userId) acct = '<div style="display:flex;flex-direction:column;gap:4px"><span>' + who(e.userId) + '</span><span class="row" style="gap:4px"><button class="small ghost" data-act="photo" title="Upload a photo for this person">Photo</button><button class="small ghost" data-act="unlink" title="Take the account off this name. The data stays and moves to whichever account is linked next.">Unlink</button><button class="small ghost" data-act="revoke" title="Unlink and block this account from the site">Remove access</button></span></div>';
      else acct = '<div style="display:flex;flex-direction:column;gap:4px"><span class="chip">' + (e.legacyUid ? "Not linked (data waiting)" : "Not linked") + '</span>' +
        (inviteByKey[e.key] ? '<span class="muted" style="font-size:12px">Invited: ' + esc(inviteByKey[e.key]) + '</span>' : '<span class="row" style="gap:4px;flex-wrap:nowrap"><input data-inv placeholder="work email" style="min-width:150px;padding:4px 8px"><button class="small" data-act="invite">Invite</button></span>') + '</div>';
      return '<tr data-i="' + i + '">' +
        '<td><input data-f="name" value="' + esc(e.name) + '"></td>' +
        '<td><input data-f="key" value="' + esc(e.key) + '" ' + (e.userId || e.legacyUid ? "disabled" : "") + ' style="width:100px"></td>' +
        '<td><input data-f="role" value="' + esc(e.role) + '"></td>' +
                '<td><input data-f="startDate" type="date" value="' + esc(e.startDate || "") + '"></td>' +
        '<td><input data-f="color" type="color" value="' + esc(/^#[0-9a-f]{6}$/i.test(e.color || "") ? e.color : defColor(e, i)) + '"' + (e.color ? "" : ' data-def="' + esc(defColor(e, i).toLowerCase()) + '"') + ' style="padding:2px;height:34px;width:48px"></td>' +
        '<td style="text-align:center"><input data-f="owner" type="checkbox" ' + (e.owner ? "checked" : "") + '></td>' +
        '<td>' + acct + '</td>' +
        '<td><button class="small ghost" data-act="del">Remove</button></td></tr>';
    }).join("");
    var claimN = Object.keys(S.claims).length;
    var blockedRows = Object.keys(S.blocked).map(function (uid) { return '<tr><td>' + who(uid) + '</td><td>' + esc((S.blocked[uid].at || "").slice(0, 10)) + '</td><td><button class="small ghost" data-act="unblock" data-uid="' + esc(uid) + '">Unblock</button></td></tr>'; }).join("");
    var inviteRows = Object.keys(S.invites).map(function (em) { var e = S.team.find(function (x) { return x.key === S.invites[em].key; }); return '<tr><td>' + esc(em) + '</td><td>' + esc(e ? e.name : S.invites[em].key) + '</td><td><a class="chip" style="color:var(--text);text-decoration:none" href="' + esc(mailto(em, e)) + '">Email it again</a> <button class="small ghost" data-act="uninvite" data-em="' + esc(em) + '">Cancel</button></td></tr>'; }).join("");
    var al = S.alerts || {};
    app.innerHTML =
      '<div class="head"><div><h1>Admin setup</h1><p class="muted" style="margin:4px 0 0">Signed in as ' + esc(auth.currentUser.email) + (claimN ? ' · <a href="./#team">' + claimN + ' link request' + (claimN === 1 ? "" : "s") + ' waiting</a>' : "") + '</p></div></div>' +

      '<div class="card"><h2>Team roster</h2><p class="muted" style="margin:4px 0 12px">Everyone who should have a board. To add someone: add a row, save, then <b>Invite</b> them by email. When they create an account with that email, they’re linked automatically the next time an admin opens the dashboard. Without an invite, they pick their name and you confirm them under <b>Link requests</b>. Tick <b>Owner</b> for the person whose board is the shared “owner’s board”. Weekly hours are set on the dashboard’s <b>Agreed hours</b> page.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Name</th><th>Key</th><th>Role</th><th>Start date</th><th>Colour</th><th>Owner</th><th>Account</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="row" style="margin-top:12px"><button data-act="add">+ Add person</button><button class="primary" data-act="save">Save roster</button><span class="msg" id="rMsg"></span></div>' +
      '<label style="margin-top:12px;max-width:260px">Tracking start date (optional)<input id="trackStart" type="date" value="' + esc(S.trackingStart) + '"></label>' +
      '<input type="file" id="phFile" accept="image/jpeg,image/png,image/webp" class="hidden"></div>' +

      (inviteRows ? '<div class="card"><h2>Open invitations</h2><div class="tablewrap"><table><thead><tr><th>Email</th><th>For</th><th></th></tr></thead><tbody>' + inviteRows + '</tbody></table></div></div>' : '') +

      '<div class="card"><h2>Who can sign up</h2><p class="muted" style="margin:4px 0 12px">Limit accounts to your company email addresses. Leave empty to allow any email (people still need you to confirm them before they see anything beyond the team names).</p>' +
      '<label>Allowed email domains, separated by commas (e.g. <code>minerva.org, minervaprep.com</code>)<input id="domains" value="' + esc(S.domains.join(", ")) + '"></label>' +
      '<div class="row" style="margin-top:10px"><button class="primary" data-act="saveDomains">Save</button><span class="msg" id="dMsg"></span></div></div>' +

      '<div class="card"><h2>Admins</h2><p class="muted" style="margin:4px 0 12px">Admins see everyone’s boards and this page. The starting admins are set in the site files and can’t be removed here.</p>' +
      '<ul style="margin:0 0 10px;padding-left:18px">' + ADMINS.map(function (a) { return '<li>' + esc(a) + ' <span class="chip">set in files</span></li>'; }).join("") +
      S.admins.map(function (a) { return '<li>' + esc(a) + ' <button class="small ghost" data-act="rmAdmin" data-em="' + esc(a) + '">Remove</button></li>'; }).join("") + '</ul>' +
      '<div class="row" style="flex-wrap:nowrap"><input id="newAdmin" type="email" placeholder="email address" style="max-width:320px"><button data-act="addAdmin">Add admin</button><span class="msg" id="aMsg"></span></div></div>' +

      (blockedRows ? '<div class="card"><h2>Blocked accounts</h2><div class="tablewrap"><table><thead><tr><th>Account</th><th>Since</th><th></th></tr></thead><tbody>' + blockedRows + '</tbody></table></div></div>' : '') +

      '<div class="card"><h2>Email alerts</h2><p class="muted" style="margin:4px 0 12px">Needs the free Firebase “Trigger Email” extension, which only works on Firebase’s pay-as-you-go plan (a card on file; this team’s use should cost nothing). See README → Email alerts. Leave this off until that’s set up.</p>' +
      '<label style="flex-direction:row;align-items:center;gap:8px;color:var(--text)"><input type="checkbox" id="alOn" ' + (al.on ? "checked" : "") + '> Send email alerts</label>' +
      '<div style="display:flex;flex-direction:column;gap:6px;margin:8px 0 0 24px">' +
      [["claim", "Admins: someone asks to be linked"], ["review", "Employee: their time was approved or needs changes"], ["assigned", "Employee: they were assigned a new task"]].map(function (x) { return '<label style="flex-direction:row;align-items:center;gap:8px;color:var(--text)"><input type="checkbox" data-al="' + x[0] + '" ' + (al[x[0]] !== false ? "checked" : "") + '> ' + x[1] + '</label>'; }).join("") + '</div>' +
      '<div class="row" style="margin-top:10px"><button class="primary" data-act="saveAlerts">Save</button><span class="msg" id="alMsg"></span></div></div>' +

      '<div class="card"><h2>Backup</h2><p class="muted" style="margin:4px 0 12px">Downloads everything in the database as one file. Keep a copy every week or so. To restore, use Import below.</p><div class="row"><button class="primary" data-act="backup">Download backup</button><span class="msg" id="bMsg"></span></div></div>' +

      '<div class="card"><h2>Master Sheet</h2><p class="muted" style="margin:4px 0 12px">Keeps the <a href="https://claude.ai/artifact/HXAmXSbaNhHBBkjCy9F9Ri" target="_blank" rel="noopener">Minerva Team – Roles, Goals &amp; Review Tracker</a> Sheet up to date. Each button downloads a CSV file in that tab’s exact columns. <b>New rows</b>: in the Sheet, click the first empty row of the tab and paste (or use the Sheet’s import). <b>Updates</b>: find each row by its ID and change the Approved box or Status. Then come back and click <b>Mark as added</b>, so the next export only has what’s new.</p>' +
      '<div class="tablewrap"><table><thead><tr><th>Tab</th><th>New rows</th><th>Updates to rows already in the Sheet</th></tr></thead><tbody>' +
      '<tr><td>Timesheet</td><td><button class="small" data-act="csv" data-k="timesheet">New time entries</button></td><td><button class="small" data-act="csv" data-k="approvals">Approval changes</button></td></tr>' +
      '<tr><td>Tasks</td><td><button class="small" data-act="csv" data-k="tasks">New tasks</button></td><td><button class="small" data-act="csv" data-k="taskUpdates">Status, time spent, completed date</button></td></tr>' +
      '<tr><td>Goals</td><td><button class="small" data-act="csv" data-k="goals">New goals</button></td><td><button class="small" data-act="csv" data-k="goalUpdates">Statuses and end-of-cycle updates</button></td></tr>' +
      '</tbody></table></div><div class="row" style="margin-top:10px"><button class="primary hidden" data-act="markDone" id="markBtn">Mark as added</button><span class="msg" id="cMsg"></span></div></div>' +

      '<div class="card"><h2>Import data</h2><p class="muted" style="margin:4px 0 12px">Load a backup file from this page, or the export from the claude.ai version (<code>minerva-data-import.json</code>). Documents with the same path are replaced.</p>' +
      '<input type="file" id="impFile" accept=".json,application/json">' +
      '<label style="flex-direction:row;align-items:center;gap:8px;margin-top:10px;color:var(--text)"><input type="checkbox" id="impUnlink" checked> Keep imported accounts as “data waiting” (needed when the file comes from another site: accounts there don’t exist here, so each person re-links and their data follows)</label>' +
      '<div class="row" style="margin-top:10px"><button class="primary" data-act="import">Import</button><span class="msg" id="iMsg"></span></div><pre id="impLog" class="hidden" style="white-space:pre-wrap;font-family:var(--mono);font-size:12px;background:var(--surface2);padding:10px;border-radius:8px;max-height:220px;overflow:auto"></pre></div>' +

      '<div class="card"><h2>Check access</h2><p class="muted" style="margin:4px 0 0">After publishing the rules, sign in with a test employee account and open <a href="check.html">check.html</a>. It tries to read things that account shouldn’t see and reports whether they’re blocked.</p></div>';
  }

  function mailto(em, e) {
    var site = CFG.siteName || "Minerva Pipeline";
    return "mailto:" + encodeURIComponent(em) + "?subject=" + encodeURIComponent("Your " + site + " account") + "&body=" +
      encodeURIComponent("Hi" + (e && e.name ? " " + e.name.split(" ")[0] : "") + ",\n\nYou’re invited to " + site + ". Open " + SITE + " and choose “Create an account” using this email address (" + em + "). Once you’ve verified your email, your own board opens automatically (it can take until an admin next opens the dashboard).\n\nThanks!");
  }

  function readRows() {
    document.querySelectorAll("tr[data-i]").forEach(function (tr) {
      var e = S.team[+tr.dataset.i];
      tr.querySelectorAll("[data-f]").forEach(function (inp) {
        var f = inp.dataset.f;
        if (f === "owner") { if (inp.checked) e.owner = true; else delete e.owner; return; }
        if (f === "key" && inp.disabled) return;
        var v = inp.value.trim();
        if (f === "weeklyTarget") { if (v === "") delete e.weeklyTarget; else e.weeklyTarget = /^\d+(\.\d+)?$/.test(v) ? +v : v; return; }
        if (f === "color" && inp.dataset.def && v.toLowerCase() === inp.dataset.def) return;
        if (v) e[f] = v; else if (f !== "name" && f !== "key") delete e[f]; else e[f] = v;
      });
    });
  }
  function saveTeam() {
    return fs.doc("config/team").set(enc(Object.assign({}, S.rest, { employees: S.team, trackingStart: (document.getElementById("trackStart") || {}).value || S.trackingStart || "", at: new Date().toISOString() }), false));
  }
  function validate() {
    var keys = {}, bad = null;
    S.team.forEach(function (e) { if (!e.key) e.key = slug(e.name); if (!e.name || !e.key) bad = "Every row needs a name."; else if (!/^[a-z0-9_-]+$/.test(e.key)) bad = "Keys can only use lowercase letters, numbers, - and _ (" + e.key + ")."; else if (keys[e.key]) bad = "Two people share the key “" + e.key + "”."; keys[e.key] = 1; });
    if (S.team.filter(function (e) { return e.owner; }).length > 1) bad = "Only one person can be the owner.";
    return bad;
  }
  /* Take an account off a name. The data stays under the old account id (legacyUid) and moves to the next account linked to this name. */
  function unlink(e, block) {
    var uid = e.userId;
    e.legacyUid = uid; delete e.userId;
    return saveTeam().then(function () { return fs.doc("people/" + uid).delete(); })
      .then(function () { return fs.doc("claims/" + uid).delete().catch(function () {}); })
      .then(function () { if (block) return fs.doc("blocked/" + uid).set({ at: new Date().toISOString(), key: e.key, by: auth.currentUser.email }); });
  }

  function toDataUrl(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () { var s = 256, c = document.createElement("canvas"); c.width = s; c.height = s; var m = Math.min(img.width, img.height); c.getContext("2d").drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.85)); };
      img.onerror = function () { rej(new Error("That file isn’t a picture this browser can read.")); };
      img.src = url;
    });
  }
  var photoFor = null;

  /* ---------- backup / CSV ---------- */
  var TOP = ["config", "board", "availability", "assistants", "claims", "people", "review", "tasks", "hours", "tasksByKey", "plan", "sync", "vatasks", "profiles", "photos", "invites", "blocked"];
  var SUB = ["entries", "mytasks", "meta", "archive"];
  function allUids(peopleIds) {
    var u = {}; (peopleIds || []).forEach(function (x) { u[x] = 1; });
    S.team.forEach(function (e) { if (e.userId) u[e.userId] = 1; if (e.legacyUid) u[e.legacyUid] = 1; });
    return Object.keys(u);
  }
  function backup() {
    var docs = {};
    return Promise.all(TOP.map(function (c) { return getCol(c).then(function (o) { Object.keys(o).forEach(function (id) { docs[c + "/" + id] = o[id]; }); }, function () {}); }))
      .then(function () {
        var uids = allUids(Object.keys(docs).filter(function (p) { return p.indexOf("people/") === 0; }).map(function (p) { return p.split("/")[1]; }));
        return Promise.all([].concat.apply([], uids.map(function (u) { return SUB.map(function (s) { return getCol("people/" + u + "/" + s).then(function (o) { Object.keys(o).forEach(function (id) { docs["people/" + u + "/" + s + "/" + id] = o[id]; }); }, function () {}); }); })));
      }).then(function () { return docs; });
  }
  function csv(rows) { return rows.map(function (r) { return r.map(function (c) { c = c == null ? "" : String(c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\n"); }
  /* ---------- the master Sheet (Timesheet, Tasks, Goals tabs) ----------
     Each export is a CSV file in the tab's own column order. "New rows" are rows the Sheet doesn't have yet;
     "updates" are rows it has whose approval or status changed. After you paste them in, the page marks them as done
     (review/{uid}.entries.{id}.synced / syncedState, and sync/sheet.taskIds / goalIds), so the next export only has what's new. */
  var lastExport = null;
  function hrs(h) { return h == null || h === "" ? "" : Math.round(+h * 10000) / 10000; }
  function workDone(x, s, projects) {
    var p = [];
    if (s.state === "rejected") p.push("[REJECTED" + (s.reason ? ": " + s.reason : "") + "]");
    if (x.projectId && projects[x.projectId]) p.push("[" + projects[x.projectId] + "]");
    p.push(x.goalId ? "[" + x.goalId + "]" : "[Ad-hoc]");
    var title = x.taskTitle || x.refLabel || x.goalName || "";
    return p.join(" ") + (title ? " " + title : "") + (x.note ? " — " + x.note : "");
  }
  function sheetData() {
    var linked = S.team.filter(function (e) { return e.userId && !e.virtual; }), projects = {};
    return Promise.all([getDoc("config/projects"), getDoc("sync/sheet")]).then(function (r) {
      ((r[0] && r[0].items) || []).forEach(function (x) { projects[x.id] = x.name; });
      var sync = r[1] || { taskIds: [], goalIds: [] };
      return Promise.all(linked.map(function (e) {
        var u = e.userId;
        return Promise.all([getCol("people/" + u + "/entries"), getDoc("review/" + u), getCol("people/" + u + "/mytasks"), getDoc("tasks/" + u), getDoc("people/" + u + "/meta/taskstate"), getDoc("people/" + u + "/meta/plan"), getDoc("people/" + u + "/meta/status")])
          .then(function (x) { return { e: e, entries: x[0], review: (x[1] && x[1].entries) || {}, mytasks: x[2], tasks: (x[3] && x[3].items) || {}, taskstate: x[4] || {}, plan: (x[5] && x[5].goals) || [], status: x[6] || {} }; });
      })).then(function (people) { return { people: people, projects: projects, sync: sync }; });
    });
  }
  var HEAD = {
    timesheet: ["Date", "Person", "Start", "End", "Hours", "Work done", "Approved", "Entry ID (dashboard)"],
    approvals: ["Entry ID (dashboard)", "Person", "Date", "Approved", "Work done", "Was"],
    tasks: ["Task ID", "Person", "Goal ID", "Goal", "Task", "Details", "Source", "Assigned", "Due", "Allocated (h)", "Spent (h)", "Time check", "Status", "Completed", "Project"],
    goals: ["Person", "Horizon", "Goal", "How we measure it", "Due", "Status", "Update at end of cycle", "Goal ID", "Support needed (from dashboard)", "Project"]
  };
  function buildExport(kind, D) {
    var rows = [], mark = [], taskIds = {}, goalIds = {};
    (D.sync.taskIds || []).forEach(function (x) { taskIds[x] = 1; }); (D.sync.goalIds || []).forEach(function (x) { goalIds[x] = 1; });
    D.people.forEach(function (P) {
      var name = P.e.name;
      if (kind === "timesheet" || kind === "approvals") {
        Object.keys(P.entries).sort(function (a, b) { return (P.entries[a].date || "").localeCompare(P.entries[b].date || "") || (P.entries[a].startCT || "").localeCompare(P.entries[b].startCT || ""); }).forEach(function (id) {
          var x = P.entries[id], s = P.review[id] || {}, st = s.state || "pending";
          if (kind === "timesheet" && !s.synced) { rows.push([x.date, name, x.startCT || "", x.endCT || "", hrs(x.hours), workDone(x, s, D.projects), st === "approved" ? "TRUE" : "FALSE", id]); mark.push({ uid: P.e.userId, id: id, state: st }); }
          if (kind === "approvals" && s.synced && (s.syncedState || "pending") !== st) { rows.push([id, name, x.date, st === "approved" ? "TRUE" : "FALSE", workDone(x, s, D.projects), s.syncedState || "pending"]); mark.push({ uid: P.e.userId, id: id, state: st }); }
        });
      }
      if (kind === "tasks" || kind === "taskUpdates") {
        var spent = {}; Object.keys(P.entries).forEach(function (id) { var x = P.entries[id]; if (x.taskId) spent[x.taskId] = (spent[x.taskId] || 0) + (+x.hours || 0); });
        var all = [];
        Object.keys(P.tasks).forEach(function (id) { var it = P.tasks[id], s = P.taskstate[id] || {}; all.push([id, it, "Assigned", s.status || it.status, s.completedDate || it.completedDate]); });
        Object.keys(P.mytasks).forEach(function (id) { var it = P.mytasks[id]; if (!it.deleted) all.push([id, it, "Self-added", it.status, it.completedDate]); });
        all.forEach(function (a) {
          var id = a[0], it = a[1], inSheet = !!taskIds[id];
          if ((kind === "tasks") === inSheet) return;
          rows.push([id, name, it.goalId || "", it.goalName || "", it.title || "", it.details || "", a[2], it.assignedDate || "", it.dueDate || "", it.allocatedHours == null ? "" : it.allocatedHours, hrs(spent[id] || 0), "", a[3] || "", a[4] || "", it.projectName || D.projects[it.projectId] || ""]);
          if (kind === "tasks") mark.push(id);
        });
      }
      if (kind === "goals" || kind === "goalUpdates") {
        P.plan.forEach(function (g) {
          var inSheet = !!goalIds[g.id]; if ((kind === "goals") === inSheet) return;
          var s = P.status[g.id] || {};
          rows.push([name, g.horizon || "", g.goal || "", g.measure || "", g.due || "", s.status || g.sheetStatus || "Not started", s.note || "", g.id, "", D.projects[g.projectId] || g.project || ""]);
          if (kind === "goals") mark.push(g.id);
        });
      }
    });
    var head = HEAD[kind === "taskUpdates" ? "tasks" : kind === "goalUpdates" ? "goals" : kind];
    return { kind: kind, head: head, rows: rows, mark: mark };
  }
  function markDone(X) {
    if (X.kind === "timesheet" || X.kind === "approvals") {
      var by = {}; X.mark.forEach(function (m) { (by[m.uid] = by[m.uid] || {})[m.id] = { synced: true, syncedState: m.state, syncedAt: new Date().toISOString() }; });
      return Promise.all(Object.keys(by).map(function (u) { return fs.doc("review/" + u).set({ entries: by[u] }, { merge: true }); }));
    }
    if (X.kind === "tasks" || X.kind === "goals") {
      var f = X.kind === "tasks" ? "taskIds" : "goalIds";
      return getDoc("sync/sheet").then(function (s) { s = s || {}; var o = {}; o[f] = (s[f] || []).concat(X.mark.filter(function (x) { return (s[f] || []).indexOf(x) < 0; })); o.at = new Date().toISOString(); return fs.doc("sync/sheet").set(o, { merge: true }); });
    }
    return Promise.resolve();
  }
  var NAMES = { timesheet: "new time entries", approvals: "approval changes", tasks: "new tasks", taskUpdates: "task updates", goals: "new goals", goalUpdates: "goal updates" };
  function exportCsv(kind) {
    return sheetData().then(function (D) {
      var X = buildExport(kind, D);
      if (!X.rows.length) return "Nothing to export: the Sheet already has all " + NAMES[kind] + ".";
      download("minerva-sheet-" + kind + "-" + today() + ".csv", csv([X.head].concat(X.rows)), "text/csv");
      lastExport = X.mark.length ? X : null;
      return X.rows.length + " row" + (X.rows.length === 1 ? "" : "s") + " downloaded." + (X.mark.length ? " After you’ve added them to the Sheet, click “Mark as added”." : "");
    });
  }

  /* ---------- clicks ---------- */
  document.addEventListener("change", function (ev) {
    if (ev.target.id !== "phFile" || !photoFor) return;
    var f = ev.target.files[0], e = photoFor; photoFor = null; ev.target.value = "";
    if (!f) return;
    toDataUrl(f).then(function (src) { return fs.doc("photos/" + e.userId).set({ src: src, at: new Date().toISOString() }); })
      .then(function () { msg("rMsg", "Photo saved for " + e.name + ".", true); }, function (er) { msg("rMsg", er.message || "Couldn’t save the photo."); });
  });

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-act]"); if (!b) return;
    var act = b.dataset.act, tr = b.closest("tr[data-i]"), i = tr ? +tr.dataset.i : -1, e = i >= 0 ? S.team[i] : null;
    if (tr) readRows();
    function busy(p, id, ok) { b.disabled = true; return p.then(function (t) { return load().then(function () { msg(id, typeof t === "string" ? t : ok, true); }); }, function (er) { msg(id, "Couldn’t save: " + (er.message || er.code)); }).then(function () { b.disabled = false; }); }

    if (act === "add") { readRows(); S.team.push({ key: "", name: "", role: "" }); render(); return; }
    if (act === "del") { if ((e.userId || e.legacyUid) && !confirm(e.name + " has an account or saved data. Remove them from the roster anyway? Their data stays in the database.")) return; S.team.splice(i, 1); render(); msg("rMsg", "Removed. Click Save roster to keep the change."); return; }
    if (act === "save") { readRows(); var bad = validate(); if (bad) { msg("rMsg", bad); return; } busy(saveTeam(), "rMsg", "Saved."); return; }
    if (act === "photo") { photoFor = e; document.getElementById("phFile").click(); return; }
    if (act === "unlink") { if (!confirm("Unlink " + e.name + "’s account? They lose access to this board until someone is linked again. Their data stays.")) return; busy(unlink(e, false), "rMsg", "Unlinked. Their data moves to whichever account is linked to " + e.name + " next."); return; }
    if (act === "revoke") { if (!confirm("Remove access for " + e.name + "? Their account is unlinked and blocked from the site. Their data stays.")) return; busy(unlink(e, true), "rMsg", "Access removed."); return; }
    if (act === "unblock") { busy(fs.doc("blocked/" + b.dataset.uid).delete(), "rMsg", "Unblocked."); return; }
    if (act === "invite") {
      var em = (tr.querySelector("[data-inv]").value || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { msg("rMsg", "Enter a valid email to invite."); return; }
      if (S.domains.length && S.domains.indexOf(em.split("@")[1]) < 0) { msg("rMsg", "That email isn’t on an allowed domain (Who can sign up)."); return; }
      b.disabled = true;
      fs.doc("invites/" + em).set({ key: e.key, by: auth.currentUser.email, at: new Date().toISOString() }).then(function () {
        location.href = mailto(em, e);
        return load().then(function () { msg("rMsg", "Invitation saved. Your email app opens with a message to send; if it doesn’t, send them the site link: " + SITE, true); });
      }, function (er) { msg("rMsg", "Couldn’t save: " + (er.message || er.code)); b.disabled = false; });
      return;
    }
    if (act === "uninvite") { busy(fs.doc("invites/" + b.dataset.em).delete(), "rMsg", "Invitation cancelled."); return; }
    if (act === "saveDomains") {
      var d = document.getElementById("domains").value.split(/[,\s]+/).map(function (x) { return x.trim().toLowerCase().replace(/^@/, ""); }).filter(Boolean);
      if (d.some(function (x) { return !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(x); })) { msg("dMsg", "Use domains like minerva.org (no spaces or @)."); return; }
      var me = auth.currentUser.email.toLowerCase();
      if (d.length && d.indexOf(me.split("@")[1]) < 0 && ADMINS.indexOf(me) < 0) { msg("dMsg", "Your own email isn’t on that list, so you’d lock yourself out."); return; }
      busy(fs.doc("config/access").set({ domains: d, at: new Date().toISOString() }), "dMsg", d.length ? "Saved. Only those domains can sign up." : "Saved. Any email can sign up.");
      return;
    }
    if (act === "addAdmin") {
      var na = document.getElementById("newAdmin").value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(na)) { msg("aMsg", "Enter a valid email."); return; }
      if (ADMINS.indexOf(na) >= 0 || S.admins.indexOf(na) >= 0) { msg("aMsg", "Already an admin."); return; }
      busy(fs.doc("config/admins").set({ emails: S.admins.concat([na]), at: new Date().toISOString() }), "aMsg", "Added. They get admin access the next time they sign in.");
      return;
    }
    if (act === "rmAdmin") {
      if (b.dataset.em === auth.currentUser.email.toLowerCase() && !confirm("Remove yourself as an admin?")) return;
      busy(fs.doc("config/admins").set({ emails: S.admins.filter(function (x) { return x !== b.dataset.em; }), at: new Date().toISOString() }), "aMsg", "Removed.");
      return;
    }
    if (act === "saveAlerts") {
      var v = { on: document.getElementById("alOn").checked, at: new Date().toISOString() };
      document.querySelectorAll("[data-al]").forEach(function (c) { v[c.dataset.al] = c.checked; });
      busy(fs.doc("config/alerts").set(v), "alMsg", v.on ? "Saved. Alerts are on." : "Saved. Alerts are off.");
      return;
    }
    if (act === "backup") {
      b.disabled = true; msg("bMsg", "Reading everything…", true);
      backup().then(function (docs) {
        var n = Object.keys(docs).length;
        download("minerva-backup-" + today() + ".json", JSON.stringify({ format: "minerva-pipeline-export", version: 1, source: SITE, exportedAt: new Date().toISOString(), docs: docs }));
        msg("bMsg", "Downloaded " + n + " documents.", true);
      }, function (er) { msg("bMsg", "Couldn’t read: " + (er.message || er.code)); }).then(function () { b.disabled = false; });
      return;
    }
    if (act === "csv") {
      b.disabled = true;
      exportCsv(b.dataset.k).then(function (m) { msg("cMsg", m, true); var mb = document.getElementById("markBtn"); if (mb) { mb.classList.toggle("hidden", !lastExport); if (lastExport) mb.textContent = "Mark " + lastExport.mark.length + " " + NAMES[lastExport.kind] + " as added"; } },
        function (er) { msg("cMsg", "Couldn’t export: " + (er.message || er.code)); }).then(function () { b.disabled = false; });
      return;
    }
    if (act === "markDone") {
      if (!lastExport) return;
      if (!confirm("Did you add all " + lastExport.mark.length + " " + NAMES[lastExport.kind] + " to the Sheet? They won’t be in the next export.")) return;
      var X = lastExport; b.disabled = true;
      markDone(X).then(function () { lastExport = null; b.classList.add("hidden"); msg("cMsg", "Marked. The next export only has what’s new.", true); }, function (er) { msg("cMsg", "Couldn’t save: " + (er.message || er.code)); }).then(function () { b.disabled = false; });
      return;
    }
    if (act === "import") {
      var f = document.getElementById("impFile").files[0]; if (!f) { msg("iMsg", "Choose a file first."); return; }
      var keepLegacy = document.getElementById("impUnlink").checked, log = document.getElementById("impLog");
      b.disabled = true; log.classList.remove("hidden"); log.textContent = "";
      f.text().then(function (txt) {
        var j = JSON.parse(txt), docs = j.docs || j, paths = Object.keys(docs), n = 0, fails = 0, chain = Promise.resolve();
        if (!confirm("Import " + paths.length + " documents? Documents with the same path are replaced.")) return;
        paths.forEach(function (p) {
          chain = chain.then(function () {
            var d = docs[p];
            if (p === "config/team" && keepLegacy && d && Array.isArray(d.employees)) d = Object.assign({}, d, { employees: d.employees.map(function (e) { var o = Object.assign({}, e); if (o.userId) { o.legacyUid = o.userId; delete o.userId; } return o; }) });
            if (keepLegacy && (p.indexOf("people/") === 0 && p.split("/").length === 2)) return; /* top people docs are recreated when each person links */
            if (p.split("/").length % 2 !== 0) { fails++; log.textContent += "Skipped (not a document path): " + p + "\n"; return; }
            return fs.doc(p).set(enc(d, false)).then(function () { n++; if (n % 10 === 0) msg("iMsg", "Imported " + n + " of " + paths.length + "…", true); }, function (er) { fails++; log.textContent += "Failed " + p + ": " + (er.message || er.code) + "\n"; });
          });
        });
        return chain.then(function () { var lg = log.textContent; return load().then(function () { msg("iMsg", "Done: " + n + " imported" + (fails ? ", " + fails + " failed (see below)" : "") + ". Each person now creates an account and links to their name; their data follows.", !fails); var l2 = document.getElementById("impLog"); if (fails && l2) { l2.textContent = lg; l2.classList.remove("hidden"); } }); });
      }).catch(function (er) { msg("iMsg", "Couldn’t read the file: " + er.message); }).then(function () { b.disabled = false; });
    }
  });

  function load() {
    return Promise.all([
      getDoc("config/team"), getCol("profiles"), getCol("invites"), getCol("blocked"), getDoc("config/admins"), getDoc("config/access"), getDoc("config/alerts"), getCol("claims")
    ]).then(function (r) {
      var v = r[0] || {};
      S.team = (v.employees || []).map(function (e) { return Object.assign({}, e); });
      S.trackingStart = v.trackingStart || "";
      S.rest = {}; Object.keys(v).forEach(function (k) { if (k !== "employees" && k !== "trackingStart" && k !== "at") S.rest[k] = v[k]; });
      S.profiles = r[1]; S.invites = r[2]; S.blocked = r[3];
      S.admins = ((r[4] && r[4].emails) || []).map(function (x) { return String(x).toLowerCase(); });
      S.domains = (r[5] && r[5].domains) || []; S.alerts = r[6] || {}; S.claims = r[7];
      render();
    }, function (er) { app.innerHTML = '<div class="banner" style="margin-top:20px">Couldn’t read the settings: ' + esc(er.message) + '. Check that firestore.rules is published with your email in adminEmails().</div>'; });
  }

  auth.onAuthStateChanged(function (u) {
    if (!u) { app.innerHTML = '<div class="banner" style="margin-top:20px">Sign in on the <a href="./">dashboard</a> first, then come back to this page.</div>'; return; }
    var em = (u.email || "").toLowerCase();
    if (!u.emailVerified) { app.innerHTML = '<div class="banner" style="margin-top:20px">Verify your email first (see the dashboard).</div>'; return; }
    fs.doc("config/admins").get().then(function (s) { return s.exists ? (s.data().emails || []) : []; }, function () { return []; }).then(function (extra) {
      if (ADMINS.indexOf(em) < 0 && extra.map(function (x) { return String(x).toLowerCase(); }).indexOf(em) < 0) { app.innerHTML = '<div class="banner" style="margin-top:20px">This page is for admins only.</div>'; return; }
      load();
    });
  });
})();
