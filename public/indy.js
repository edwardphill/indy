// Shared by the map and the wreck pages: the saved name on this device (localStorage "indy-auth",
// a session from /api/auth) and small helpers. Same model as the Anglers Club forum.
window.Indy = (function () {
  "use strict";
  var KEY = "indy-auth";
  function auth() { try { var a = JSON.parse(localStorage.getItem(KEY) || "null"); return a && a.token ? a : null; } catch (e) { return null; } }
  function keep(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
  function drop() { try { localStorage.removeItem(KEY); } catch (e) {} }
  function call(url, method, body) {
    var a = auth(), headers = { "Content-Type": "application/json" };
    if (a) headers.Authorization = "Bearer " + a.token;
    return fetch(url, { method: method || "GET", headers: headers, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) drop();
        if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
        return j;
      });
    });
  }
  function enter(name) { return call("/api/auth", "POST", { type: "guest", name: name }).then(function (j) { keep({ token: j.token, user: j.user }); return j.user; }); }
  function rename(name) { return call("/api/auth", "POST", { type: "rename", name: name }).then(function (j) { var a = auth() || {}; a.user = j.user; keep(a); return j.user; }); }
  function signout() { return call("/api/auth", "POST", { type: "signout" }).catch(function () {}).then(function () { drop(); }); }
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function ago(t) {
    var d = (Date.now() - t) / 1000;
    if (d < 60) return "just now"; if (d < 3600) return Math.floor(d / 60) + " min ago"; if (d < 86400) return Math.floor(d / 3600) + " h ago";
    if (d < 86400 * 30) return Math.floor(d / 86400) + " d ago";
    return new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }
  // Renders the "posting as" line into `mount`; `onChange` runs after a name is set or changed.
  function who(mount, onChange) {
    function render() {
      var a = auth(); mount.innerHTML = "";
      if (a && a.user && a.user.name) {
        mount.innerHTML = 'Posting as <b>' + esc(a.user.name) + '</b> · <button type="button" class="lnk" data-act="rename">Change name</button> · <button type="button" class="lnk" data-act="out">Sign out</button>';
        mount.querySelector('[data-act=rename]').onclick = function () { var v = window.prompt("Your name", a.user.name); if (v && v.trim()) rename(v).then(function () { render(); onChange && onChange(); }).catch(function (e) { window.alert(e.message); }); };
        mount.querySelector('[data-act=out]').onclick = function () { signout().then(function () { render(); onChange && onChange(); }); };
      } else {
        mount.innerHTML = '<form class="namef"><input type="text" maxlength="30" autocomplete="nickname" placeholder="Your name" required aria-label="Your name"><button type="submit">Save name</button><span class="m">No password. The name is saved on this device.</span></form>';
        mount.querySelector("form").onsubmit = function (e) { e.preventDefault(); enter(mount.querySelector("input").value).then(function () { render(); onChange && onChange(); }).catch(function (err) { window.alert(err.message); }); };
      }
    }
    render(); return render;
  }
  return { auth: auth, call: call, enter: enter, rename: rename, signout: signout, esc: esc, ago: ago, who: who };
})();
