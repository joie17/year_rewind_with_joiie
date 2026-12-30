/* Year Rewind — Roads, Mandirs & Memories
 * Zero-dependency static app with custom slug-based recaps,
 * shareable URL hashes, IndexedDB media storage, and Web Audio vibes.
 */
(function () {
  "use strict";

  var M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var RESERVED = { create: 1, edit: 1, assets: 1, api: 1, index: 1, styles: 1, app: 1, data: 1 };
  var PROFILES_KEY = "yr_profiles_v1";
  var LEGACY_KEY = "tw3";
  var DEFAULT_SLUG = window.DEFAULT_SLUG || "jainil";
  var BUILTIN = window.PROFILES || {};

  var $ = function (id) { return document.getElementById(id); };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return (prefix || "i") + "-" + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function toSlug(raw) {
    return String(raw || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function validateSlug(slug) {
    if (!slug) return "Please enter a custom slug (e.g. rahul-2026).";
    if (slug.length < 2) return "Slug must be at least 2 characters.";
    if (RESERVED[slug]) return '"' + slug + '" is a reserved path. Try another slug.';
    return "";
  }

  function ensureIds(data) {
    data = data && typeof data === "object" ? data : {};
    var trips = Array.isArray(data.trips) ? data.trips : [];
    var moments = Array.isArray(data.moments) ? data.moments : [];
    return {
      name: String(data.name || "Traveller").trim() || "Traveller",
      year: parseInt(data.year, 10) || 2026,
      by: String(data.by || "").trim(),
      tagline: String(data.tagline || "Roads, Mandirs & Memories").trim() || "Roads, Mandirs & Memories",
      trips: trips.map(function (t, i) {
        return {
          id: t.id || ("t-" + (t.month || 1) + "-" + i + "-" + toSlug(t.name || "trip").slice(0, 10)),
          name: String(t.name || "Untitled trip").trim(),
          state: String(t.state || "").trim(),
          month: Math.min(12, Math.max(1, parseInt(t.month, 10) || 1)),
          days: Math.max(1, parseInt(t.days, 10) || 1),
          km: Math.max(0, Number(t.km) || 0),
          temple: !!t.temple,
          note: String(t.note || "").trim()
        };
      }),
      moments: moments.map(function (m, i) {
        return {
          id: m.id || ("m-" + (m.m || 1) + "-" + i + "-" + toSlug(m.t || "moment").slice(0, 10)),
          m: Math.min(12, Math.max(1, parseInt(m.m, 10) || 1)),
          d: Math.min(31, Math.max(0, parseInt(m.d, 10) || 0)),
          t: String(m.t || "Untitled moment").trim(),
          k: ["b", "t", "n", "s"].indexOf(m.k) >= 0 ? m.k : "n",
          e: String(m.e || "✨").trim() || "✨",
          n: String(m.n || "").trim()
        };
      })
    };
  }

  /* Toast */
  var toastTm;
  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "show";
    clearTimeout(toastTm);
    toastTm = setTimeout(function () { el.className = ""; }, 2600);
  }

  /* Local saved profiles */
  function loadProfiles() {
    var map = {};
    try {
      var raw = localStorage.getItem(PROFILES_KEY);
      if (raw) map = JSON.parse(raw) || {};
    } catch (e) {}
    try {
      var legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy && !map[DEFAULT_SLUG]) {
        map[DEFAULT_SLUG] = ensureIds(JSON.parse(legacy));
      }
    } catch (e) {}
    return map;
  }

  function saveProfile(slug, data) {
    var map = loadProfiles();
    map[slug] = ensureIds(data);
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify(map));
      return true;
    } catch (e) {
      return false;
    }
  }

  function deleteProfile(slug) {
    var map = loadProfiles();
    delete map[slug];
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  /* Shareable URL encoding (UTF-8 safe base64url, with optional deflate-raw) */
  function bytesToB64Url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64UrlToBytes(b64) {
    b64 = b64.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function encodeShareData(data) {
    var json = JSON.stringify(ensureIds(data));
    var enc = new TextEncoder().encode(json);
    if (window.CompressionStream) {
      try {
        var cs = new CompressionStream("deflate-raw");
        var w = cs.writable.getWriter();
        w.write(enc);
        w.close();
        return new Response(cs.readable).arrayBuffer().then(function (buf) {
          return "z." + bytesToB64Url(new Uint8Array(buf));
        }).catch(function () {
          return "u." + bytesToB64Url(enc);
        });
      } catch (e) {}
    }
    return Promise.resolve("u." + bytesToB64Url(enc));
  }

  function decodeShareData(token) {
    if (!token) return Promise.resolve(null);
    try {
      if (token.indexOf("z.") === 0 && window.DecompressionStream) {
        var bytes = b64UrlToBytes(token.slice(2));
        var ds = new DecompressionStream("deflate-raw");
        var w = ds.writable.getWriter();
        w.write(bytes);
        w.close();
        return new Response(ds.readable).text().then(function (txt) {
          return ensureIds(JSON.parse(txt));
        }).catch(function () { return null; });
      }
      var raw = token.indexOf("u.") === 0 ? token.slice(2) : token;
      var txt = new TextDecoder().decode(b64UrlToBytes(raw));
      return Promise.resolve(ensureIds(JSON.parse(txt)));
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  function parseRoute() {
    var path = (location.pathname || "/").replace(/\/+$/, "");
    var seg = path.split("/").filter(Boolean)[0] || "";
    var params = new URLSearchParams(location.search || "");
    if (!seg && params.get("u")) seg = params.get("u");
    var hash = location.hash || "";
    var shareToken = "";
    if (hash.indexOf("#r=") === 0) shareToken = hash.slice(3);
    return {
      rawSlug: seg,
      slug: toSlug(seg),
      isCreate: seg.toLowerCase() === "create",
      shareToken: shareToken
    };
  }

  function buildSlugUrl(slug) {
    return location.origin + "/" + encodeURIComponent(slug);
  }

  function buildShareUrl(slug, data) {
    return encodeShareData(data).then(function (tok) {
      return buildSlugUrl(slug) + "#r=" + tok;
    });
  }

  /* State */
  var CURRENT_SLUG = DEFAULT_SLUG;
  var IS_SHARED_VIEW = false;
  var IS_MISSING_SLUG = false;
  var D = ensureIds(BUILTIN[DEFAULT_SLUG] || { name: "Traveller", year: 2026, trips: [], moments: [] });
  var MD = {};
  var CLOUD = { media: {}, adj: {}, snd: {} };
  var CLOUD_CHECKED = false;
  var CLOUD_STATUS = { configured: false, passcodeRequired: false };
  var DRAFT = null;
  var EDIT_TRIP_IDX = -1;
  var EDIT_MOMENT_IDX = -1;

  var feather = '<svg class="feather" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="50" cy="40" rx="22" ry="34"/><ellipse cx="50" cy="40" rx="12" ry="20"/><path d="M50 74V98"/></g><ellipse cx="50" cy="40" rx="5" ry="9" fill="currentColor"/></svg>';

  /* Media keys (unique per slug + item id, with legacy fallback for Jainil's old keys) */
  function mediaKey(type, item) {
    var id = item && item.id ? item.id : toSlug((item && (item.name || item.t)) || "item");
    return CURRENT_SLUG + "::" + type + "::" + id;
  }

  function getMedia(type, item) {
    var k = mediaKey(type, item);
    if (MD[k] && MD[k].length) return MD[k];
    // Legacy fallback only for default slug (and only reads old name-keyed media)
    var legacyName = item && (item.name || item.t);
    if (CURRENT_SLUG === DEFAULT_SLUG && legacyName && MD[legacyName] && MD[legacyName].length) {
      return MD[legacyName];
    }
    if (CLOUD.media && CLOUD.media[k] && CLOUD.media[k].length) {
      return CLOUD.media[k];
    }
    return [];
  }

  function ensureMediaBucket(type, item) {
    var k = mediaKey(type, item);
    if (!MD[k]) {
      var legacyName = item && (item.name || item.t);
      if (CURRENT_SLUG === DEFAULT_SLUG && legacyName && MD[legacyName] && MD[legacyName].length) {
        MD[k] = MD[legacyName].slice();
      } else {
        MD[k] = [];
      }
    }
    return MD[k];
  }

  function getAdj(type, item) {
    MD.__adj = MD.__adj || {};
    var k = mediaKey(type, item);
    if (MD.__adj[k]) return MD.__adj[k];
    var legacyName = item && (item.name || item.t);
    if (CURRENT_SLUG === DEFAULT_SLUG && legacyName && MD.__adj[legacyName]) {
      return MD.__adj[legacyName];
    }
    if (CLOUD.adj && CLOUD.adj[k]) return CLOUD.adj[k];
    return { z: 1, x: 50, y: 50 };
  }

  /* IndexedDB */
  function idb(cb) {
    try {
      var r = indexedDB.open("tw", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("m"); };
      r.onsuccess = function () { cb(r.result); };
      r.onerror = function () { cb(null); };
    } catch (e) {
      cb(null);
    }
  }

  function ld(done) {
    idb(function (db) {
      if (!db) return done();
      try {
        var q = db.transaction("m").objectStore("m").get("all");
        q.onsuccess = function () { MD = q.result || {}; done(); };
        q.onerror = function () { done(); };
      } catch (e) {
        done();
      }
    });
  }

  function sv() {
    idb(function (db) {
      if (!db) return;
      try {
        db.transaction("m", "readwrite").objectStore("m").put(MD, "all");
      } catch (e) {}
    });
  }

  function med(m, full) {
    return m.t === "v"
      ? '<video src="' + m.d + '" ' + (full ? "autoplay " : "") + "muted loop playsinline controls></video>"
      : '<img src="' + m.d + '" alt="">';
  }

  /* Stats & Story Builder */
  function stats() {
    var t = D.trips;
    var o = {
      n: t.length,
      d: 0,
      k: 0,
      tm: t.filter(function (x) { return x.temple; }).concat(
        (D.moments || []).filter(function (x) { return x.k === "t"; }).map(function (x) {
          return { name: x.t, month: x.m };
        })
      ),
      mo: {}
    };
    t.forEach(function (x) {
      o.d += +x.days;
      o.k += +x.km;
      o.mo[x.month] = (o.mo[x.month] || 0) + 1;
    });
    o.top = t.slice().sort(function (a, b) { return b.km - a.km; })[0] || { name: "-", km: 0 };
    return o;
  }

  function updateHeaderUI() {
    document.title = D.name + "'s Year Rewind " + D.year + " — " + D.tagline;
    $("startTitle").textContent = "Year Rewind " + D.year;
    $("startSub").textContent = D.tagline;
    $("slugBadge").textContent = "/" + CURRENT_SLUG;
    $("slugbar").className = "show";
    $("saveSharedBtn").hidden = !IS_SHARED_VIEW;

    if (IS_MISSING_SLUG) {
      $("startSlug").textContent = "/" + CURRENT_SLUG + " is available!";
      $("startMsg").textContent = "No recap exists for this link yet. Claim it and build your own Year Rewind in minutes.";
      $("go").textContent = "Create /" + CURRENT_SLUG;
      $("goCreate").textContent = "View Jainil's 2026";
      $("dv").textContent = "";
    } else {
      $("startSlug").textContent = IS_SHARED_VIEW ? "Shared link · /" + CURRENT_SLUG : "/" + CURRENT_SLUG;
      $("startMsg").textContent = D.name + "'s " + D.year + " recap. Turn sound on and swipe through.";
      $("go").textContent = "Start " + D.name + "'s year";
      $("goCreate").textContent = "Create yours";
      $("dv").textContent = D.by ? "Developed by " + D.by : "";
    }
  }

  function build(opts) {
    opts = opts || {};
    var keepScroll = !!opts.keepScroll;
    var prevStoryIdx = keepScroll ? Math.round($("h").scrollLeft / Math.max(1, $("h").clientWidth)) : 0;
    var prevMsScroll = keepScroll && $("ms") ? $("ms").scrollLeft : 0;

    updateHeaderUI();

    var s = stats();
    var h = [];

    h.push('<section class="card c0">' + feather + '<p class="dim">' + esc(D.name) + "'s " + esc(D.year) + '</p><h1>You went places.</h1><p>' + s.n + " " + (s.n === 1 ? "journey" : "journeys") + ". Let’s look back.</p></section>");

    if (s.n > 0) {
      h.push('<section class="card c1"><p>You travelled</p><div class="big">' + s.k.toLocaleString("en-IN") + '</div><h2>kilometres</h2><p>across ' + s.d + " " + (s.d === 1 ? "day" : "days") + " away from home.</p></section>");

      var ft = D.trips.slice().sort(function (a, b) { return a.month - b.month; })[0];
      if (ft) {
        h.push('<section class="card c4"><p>First trip</p><h1>' + esc(ft.name) + '</h1><p>Where ' + esc(D.year) + " began: " + M[ft.month - 1] + ", " + ft.days + " " + (ft.days === 1 ? "day" : "days") + ".</p></section>");
      }

      h.push('<section class="card c2"><p>Your farthest trip</p><h1>' + esc(s.top.name) + '</h1><p>' + s.top.km.toLocaleString("en-IN") + " km round trip.</p></section>");
    }

    if (s.tm.length > 0) {
      h.push('<section class="card c3">' + feather + '<p>Darshan year</p><div class="big">' + s.tm.length + '</div><h2>mandirs &amp; dhams</h2><ul>' + s.tm.map(function (x) {
        return "<li><b>" + esc(x.name) + "</b><span>" + M[x.month - 1] + "</span></li>";
      }).join("") + "</ul></section>");
    }

    var top = D.trips.slice().sort(function (a, b) { return b.days - a.days; }).slice(0, 5);
    var tr = s.tm.length / Math.max(1, s.n);
    var st = tr >= 0.5
      ? ["Devoted Pilgrim", "More than half your trips ended at a mandir."]
      : s.k > 8000
        ? ["Road Warrior", "Long roads are your love language."]
        : s.n >= 6
          ? ["Weekend Wanderer", "Your bag is always half packed."]
          : ["Slow Traveller", "You stay longer and notice more."];
    var mx = Object.keys(s.mo).sort(function (a, b) { return s.mo[b] - s.mo[a]; })[0];

    if (top.length > 0) {
      h.push('<section class="card c1"><h2>Your top places</h2><ul>' + top.map(function (x, i) {
        return "<li><b>" + (i + 1) + ". " + esc(x.name) + "</b><span>" + x.days + " " + (x.days === 1 ? "day" : "days") + "</span></li>";
      }).join("") + "</ul></section>");
    }

    h.push('<section class="card c5"><p>Your travel status</p><h1>' + st[0] + "</h1><p>" + st[1] + "</p></section>");

    h.push('<section class="card c0"><p>Your year as a book</p><h1>' + (tr >= 0.5 ? "Footsteps of Krishna" : "Roads Not Taken Twice") + '</h1><p class="dim">A ' + esc(D.year) + " journey in " + Math.max(1, s.n) + " chapters.</p></section>");

    h.push('<section class="card c2"><p>Your travel place</p><h1>' + (tr >= 0.5 ? "Land of Mandirs" : "The Open Highway") + "</h1><p>" + (tr >= 0.5 ? "Your year was full of darshan." : "Your year belonged to the road.") + "</p></section>");

    h.push('<section class="card c4"><div class="rc"><b>TRAVEL RECEIPT ' + esc(D.year) + '</b><hr><div><span>Traveller</span><span>' + esc(D.name) + '</span></div><div><span>Trips</span><span>' + s.n + '</span></div><div><span>Days away</span><span>' + s.d + '</span></div><div><span>Kilometres</span><span>' + s.k.toLocaleString("en-IN") + '</span></div><div><span>Mandirs</span><span>' + s.tm.length + '</span></div><div><span>Busiest month</span><span>' + (mx ? M[mx - 1] : "-") + '</span></div><hr><div><b>Thank you</b><b>' + (tr >= 0.5 ? "Jai Shri Krishna" : "Happy Trails") + "</b></div></div></section>");

    (D.moments || [])
      .filter(function (x) { return x.k === "b"; })
      .sort(function (a, b) { return a.m * 40 + a.d - b.m * 40 - b.d; })
      .forEach(function (x, i) {
        h.push('<section class="card ' + ["c1", "c2", "c3", "c4", "c5"][i % 5] + '"><p>' + M[x.m - 1] + '</p><div class="big">' + (x.d || "•") + "</div><h2>" + esc(x.e) + " " + esc(x.t) + "</h2><p>" + esc(x.n || "") + "</p></section>");
      });

    if (s.k > 0) {
      var pc = Math.round(s.k / 40075 * 100);
      h.push('<section class="card c3"><p>Around the world</p><div class="big">' + pc + '%</div><h2>of a trip around the Earth</h2><div class="bar"><b style="width:' + Math.min(100, pc) + '%"></b></div><p>' + s.k.toLocaleString("en-IN") + " km on the road this year.</p></section>");
    }

    var ms0 = {}, bg = 0, bs = 0, cl = 0;
    D.trips.forEach(function (x) { ms0[x.month] = 1; });
    for (var q = 1; q <= 12; q++) {
      if (ms0[q]) cl = 0;
      else {
        cl++;
        if (cl > bg) { bg = cl; bs = q - cl + 1; }
      }
    }
    if (bg > 0 && bg < 12) {
      h.push('<section class="card c4"><p>Longest break from travel</p><div class="big">' + bg + "</div><h2>" + (bg > 1 ? "months" : "month") + " at home</h2><p>" + M[bs - 1] + (bg > 1 ? " to " + M[bs + bg - 2] : "") + ". Rest counts too.</p></section>");
    }

    if (s.n > 0) {
      var sd = {};
      D.trips.forEach(function (x) {
        var k = x.state || "Other";
        sd[k] = sd[k] || { d: 0, n: 0 };
        sd[k].d += +x.days;
        sd[k].n++;
      });
      var sk = Object.keys(sd).sort(function (a, b) { return sd[b].d - sd[a].d; });
      var sx = sk.length ? sd[sk[0]].d : 1;
      h.push('<section class="card c2"><p>You visited</p><div class="big">' + sk.length + "</div><h2>" + (sk.length === 1 ? "state" : "states") + '</h2><div class="chips">' + sk.map(function (k) {
        return "<span>" + esc(k) + "</span>";
      }).join("") + "</div></section>");

      h.push('<section class="card c5"><p>Your home away from home</p><h1>' + esc(sk[0] || "-") + "</h1><ul>" + sk.map(function (k) {
        return '<li style="display:block"><div style="display:flex;justify-content:space-between"><b>' + esc(k) + "</b><span>" + sd[k].d + " days · " + sd[k].n + " " + (sd[k].n === 1 ? "trip" : "trips") + '</span></div><div class="bar" style="margin-top:6px"><b style="width:' + (sd[k].d / sx * 100) + '%"></b></div></li>';
      }).join("") + "</ul></section>");
    }

    var tp = top[0];
    if (tp) {
      var tk = getMedia("trip", tp);
      h.push('<section class="card c3"><div class="tc">' + (tk[0] && tk[0].t === "i" ? '<img src="' + tk[0].d + '" alt="">' : "") + "<p>Top place card</p><h2>" + esc(tp.name) + "</h2><p>" + M[tp.month - 1] + " · " + tp.days + " days · " + tp.km.toLocaleString("en-IN") + ' km</p><p class="dim">' + esc(tp.note || "") + "</p></div></section>");
    }

    h.push('<section class="card c1"><h2>Time machine</h2><p>Jump back to any month.</p><div class="chips tmb">' + M.map(function (n, i) {
      return '<button type="button" data-tmj="' + i + '">' + n + "</button>";
    }).join("") + "</div></section>");

    D.trips.forEach(function (x) {
      var k = getMedia("trip", x);
      if (k && k.length) {
        h.push('<section class="card gal"><div class="gbg">' + med(k[0], 1) + '</div><div class="gt"><p>' + M[x.month - 1] + "</p><h1>" + esc(x.name) + "</h1></div>" + (k.length > 1 ? '<div class="mrow">' + k.slice(1).map(function (m) { return med(m); }).join("") + "</div>" : "") + "</section>");
      }
    });

    h.push('<section class="card c4"><p>Your busiest month</p><div class="big">' + (mx ? M[mx - 1] : "-") + '</div><p>Switch to “Months” to relive every single memory.</p></section>');

    h.push('<section class="card c1"><h1>' + (tr >= 0.5 ? "Jai Shri Krishna." : "Here’s to " + (+D.year + 1) + ".") + '</h1><div class="end-actions"><button type="button" class="on" data-act="share">Share this year</button><button type="button" data-act="create">Make your own slug</button></div><p class="dim">' + (D.by ? "Developed by " + esc(D.by) : "") + "</p><p>Here’s to more roads in " + (+D.year + 1) + ".</p></section>");

    $("h").innerHTML = h.join("");
    $("bars").innerHTML = h.map(function () { return "<i><b></b></i>"; }).join("");

    // Bind dynamic card buttons
    [].forEach.call($("h").querySelectorAll("[data-tmj]"), function (b) {
      b.onclick = function () { tmj(+b.dataset.tmj); };
    });
    [].forEach.call($("h").querySelectorAll("[data-act='share']"), function (b) {
      b.onclick = shr;
    });
    [].forEach.call($("h").querySelectorAll("[data-act='create']"), function (b) {
      b.onclick = function () { openStudio(true); };
    });

    if (keepScroll && $("h").clientWidth) {
      $("h").scrollLeft = Math.min(prevStoryIdx, h.length - 1) * $("h").clientWidth;
    } else {
      $("h").scrollLeft = 0;
      LI = -1;
      T = 0;
    }

    mv(keepScroll, prevMsScroll);
    prog();
  }

  /* Auto-advance story timer */
  var T = 0, LI = -1, PA = false;
  function isPaused() {
    return (
      PA ||
      document.hidden ||
      $("h").style.display === "none" ||
      $("start").style.display !== "none" ||
      $("cfg").className === "open"
    );
  }

  function prog() {
    var e = $("h");
    if (!e || !e.clientWidth) return;
    var i = Math.round(e.scrollLeft / e.clientWidth);
    if (i !== LI) {
      LI = i;
      T = 0;
      vz(e.children[i]);
    }
    [].forEach.call($("bars").children, function (b, k) {
      b.firstChild.style.width = k < i ? "100%" : k === i ? (T / 60) + "%" : "0";
    });
  }

  setInterval(function () {
    if (isPaused()) return;
    T += 100;
    if (T >= 6000) {
      T = 0;
      var e = $("h");
      var i = Math.round(e.scrollLeft / Math.max(1, e.clientWidth));
      if (i < e.children.length - 1) {
        e.scrollTo({ left: (i + 1) * e.clientWidth, behavior: "smooth" });
      }
    }
    prog();
  }, 100);

  $("h").addEventListener("pointerdown", function () { PA = true; });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) {
    $("h").addEventListener(n, function () { PA = false; });
  });

  $("h").addEventListener("scroll", prog);
  $("h").addEventListener("click", function (e) {
    if (e.target.closest("video,.mrow,button")) return;
    var r = this.getBoundingClientRect();
    var x = e.clientX - r.left;
    this.scrollBy({ left: x > r.width / 2 ? r.width : -r.width, behavior: "smooth" });
  });

  $("prevCard").onclick = function () {
    $("h").scrollBy({ left: -$("h").clientWidth, behavior: "smooth" });
  };
  $("nextCard").onclick = function () {
    $("h").scrollBy({ left: $("h").clientWidth, behavior: "smooth" });
  };

  /* Month deck */
  var CM = 1, CIT = [], AC = -1, tm2;

  function mv(keepScroll, prevMsScroll) {
    $("v").innerHTML =
      '<div id="mm">' + M.map(function (n, i) {
        var has = D.trips.some(function (x) { return x.month === i + 1; }) ||
                  (D.moments || []).some(function (x) { return x.m === i + 1; });
        return '<button type="button" data-m="' + (i + 1) + '">' + n + (has ? " •" : "") + "</button>";
      }).join("") +
      '</div><div class="mh" id="mh"></div><div id="ms"></div>';

    [].forEach.call($("mm").children, function (b) {
      b.onclick = function () { sm(+b.dataset.m); };
    });

    sm(CM, keepScroll ? prevMsScroll : 0);
  }

  function sm(m, restoreScroll) {
    CM = m;
    var T0 = D.trips.filter(function (x) { return x.month === m; });
    var MO = (D.moments || []).filter(function (x) { return x.m === m; }).sort(function (a, b) { return a.d - b.d; });

    CIT = T0.map(function (x) {
      return {
        type: "trip",
        item: x,
        n: x.name,
        k: "trip",
        tag: "TRIP",
        sub: x.days + " days · " + x.km.toLocaleString("en-IN") + " km" + (x.state ? " · " + x.state : ""),
        note: x.note || "",
        e: x.temple ? "🛕" : "🧳"
      };
    }).concat(MO.map(function (x) {
      return {
        type: "moment",
        item: x,
        n: x.t,
        k: x.k,
        tag: (x.d ? x.d + " " : "") + M[m - 1].toUpperCase(),
        sub: "",
        note: x.n || "",
        e: x.e
      };
    }));

    var dy = 0, km = 0;
    T0.forEach(function (x) { dy += +x.days; km += +x.km; });

    [].forEach.call($("mm").children, function (b, i) {
      b.className = i + 1 === m ? "on" : "";
    });

    $("mh").innerHTML =
      "<span>" + (m < 10 ? "0" : "") + m + "</span><h2>" + M[m - 1] + "</h2><p>" +
      T0.length + " trips · " + dy + " days · " + km.toLocaleString("en-IN") + " km</p>";

    $("ms").innerHTML = CIT.length
      ? CIT.map(mcard).join("")
      : '<article class="mc"><div class="mb"><h3>No trip this month</h3><p class="dim">Rest counts too.</p></div></article>';

    // Bind card handlers safely without inline JS strings
    [].forEach.call($("ms").querySelectorAll("[data-mk]"), function (img) {
      img.onclick = function () { mk(+img.dataset.i, +img.dataset.mk); };
    });
    [].forEach.call($("ms").querySelectorAll("[data-addp]"), function (inp) {
      inp.onchange = function () { addp(inp, +inp.dataset.addp); };
    });
    [].forEach.call($("ms").querySelectorAll("[data-tg]"), function (btn) {
      btn.onclick = function () { tg(+btn.dataset.tg); };
    });
    [].forEach.call($("ms").querySelectorAll("[data-rm]"), function (btn) {
      btn.onclick = function () { rm(+btn.dataset.rm); };
    });
    [].forEach.call($("ms").querySelectorAll("[data-tn]"), function (inp) {
      inp.oninput = function () { tn(+inp.dataset.tn, inp); };
    });

    $("ms").onscroll = act;
    $("ms").scrollLeft = restoreScroll || 0;
    AC = -1;
    act();
  }

  function mcard(it, i) {
    var k = getMedia(it.type, it.item);
    var im = k.filter(function (x) { return x.t === "i"; });
    var a = getAdj(it.type, it.item);
    var th = im.slice(1).map(function (x) {
      return '<img src="' + x.d + '" alt="" data-i="' + i + '" data-mk="' + k.indexOf(x) + '">';
    }).join("");

    function rg(key, lo, hi, st, val, lab) {
      return "<label>" + lab + '<input type="range" data-tn="' + i + '" data-k="' + key + '" min="' + lo + '" max="' + hi + '" step="' + st + '" value="' + val + '"></label>';
    }

    return '<article class="mc ' + (it.k === "s" ? "s" : "") + '">' +
      '<div class="ph">' +
      (im[0]
        ? '<img id="pi' + i + '" src="' + im[0].d + '" alt="" style="transform:scale(' + a.z + ");object-position:" + a.x + "% " + a.y + '%">'
        : '<div class="ph0">Add a photo of this memory</div>') +
      '<span class="tag">' + esc(it.tag) + "</span></div>" +
      '<div class="mb"><h3>' + esc(it.e) + " " + esc(it.n) + "</h3>" +
      (it.sub ? '<p class="dim">' + esc(it.sub) + "</p>" : "") +
      (it.note ? "<p>" + esc(it.note) + "</p>" : "") +
      (th ? '<div class="th">' + th + "</div>" : "") +
      '<div class="ac"><label class="bt">+ Photo<input type="file" accept="image/*" multiple hidden data-addp="' + i + '"></label>' +
      (im[0] ? '<button type="button" data-tg="' + i + '">Adjust</button><button type="button" data-rm="' + i + '">Remove</button>' : "") +
      '</div><div class="ad" id="ad' + i + '" hidden>' +
      rg("z", 1, 3, 0.05, a.z, "Zoom") +
      rg("x", 0, 100, 1, a.x, "Left / right") +
      rg("y", 0, 100, 1, a.y, "Up / down") +
      "</div></div></article>";
  }

  function tg(i) {
    var e = $("ad" + i);
    if (e) e.hidden = !e.hidden;
  }

  function tn(i, el) {
    var cit = CIT[i];
    if (!cit) return;
    MD.__adj = MD.__adj || {};
    var k = mediaKey(cit.type, cit.item);
    var cur = getAdj(cit.type, cit.item);
    MD.__adj[k] = { z: cur.z, x: cur.x, y: cur.y };
    MD.__adj[k][el.dataset.k] = +el.value;
    var im = $("pi" + i);
    if (im) {
      im.style.transform = "scale(" + MD.__adj[k].z + ")";
      im.style.objectPosition = MD.__adj[k].x + "% " + MD.__adj[k].y + "%";
    }
    clearTimeout(tm2);
    tm2 = setTimeout(sv, 400);
  }

  function fi1(k) {
    for (var j = 0; j < k.length; j++) if (k[j].t === "i") return j;
    return -1;
  }

  function mk(i, j) {
    var cit = CIT[i];
    if (!cit) return;
    var k = ensureMediaBucket(cit.type, cit.item);
    var f = fi1(k);
    if (f < 0 || j < 0 || j >= k.length) return;
    var it = k.splice(j, 1)[0];
    k.splice(f, 0, it);
    sv();
    build({ keepScroll: true });
    toast("Cover photo updated");
  }

  function rm(i) {
    var cit = CIT[i];
    if (!cit) return;
    var k = ensureMediaBucket(cit.type, cit.item);
    var idx = fi1(k);
    if (idx < 0) return;
    k.splice(idx, 1);
    sv();
    build({ keepScroll: true });
    toast("Photo removed");
  }

  function compressImage(file) {
    return new Promise(function (res) {
      var r = new FileReader();
      r.onerror = function () { res(null); };
      r.onload = function () {
        var im = new Image();
        im.onerror = function () { res(null); };
        im.onload = function () {
          var s = Math.min(1, 1000 / Math.max(im.width, im.height));
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(im.width * s));
          c.height = Math.max(1, Math.round(im.height * s));
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
          res({ t: "i", d: c.toDataURL("image/jpeg", 0.8) });
        };
        im.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }

  function addp(inp, i) {
    var cit = CIT[i];
    if (!cit || !inp.files || !inp.files.length) return;
    var bucket = ensureMediaBucket(cit.type, cit.item);
    Promise.all([].slice.call(inp.files).map(compressImage)).then(function (items) {
      var added = 0;
      items.forEach(function (it) { if (it) { bucket.push(it); added++; } });
      if (added) {
        sv();
        build({ keepScroll: true });
        toast(added + " photo" + (added === 1 ? "" : "s") + " saved");
      }
      inp.value = "";
    });
  }

  function act() {
    var ms = $("ms");
    if (!ms || !ms.children.length) return;
    var c = ms.scrollLeft + ms.clientWidth / 2;
    var b = 0, bd = 1e9;
    [].forEach.call(ms.children, function (e, i) {
      var d = Math.abs(e.offsetLeft + e.offsetWidth / 2 - c);
      if (d < bd) { bd = d; b = i; }
      var f = Math.min(1, d / (e.offsetWidth || 1));
      e.style.transform = "scale(" + (1 - 0.08 * f) + ")";
      e.style.opacity = 1 - 0.35 * f;
    });
    if (b !== AC && $("v").style.display !== "none") {
      AC = b;
      vz(ms.children[b]);
    }
  }

  /* Music engine (single-timer, no double scheduling) */
  var VB = {
    dev:  { r: 130.81, sc: [0, 1, 4, 5, 7, 8, 11], bpm: 66,  ty: "sine",     dr: 1, g: 0.08, len: 2.2, pat: [0, 1, 2, 1, 3, 2, 1, 0] },
    wed:  { r: 146.83, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 96,  ty: "sawtooth", dr: 1, g: 0.03, len: 1.2, pc: 2, pat: [4, 5, 4, 2, 4, 7, 5, 4] },
    fest: { r: 164.81, sc: [0, 2, 4, 5, 7, 9, 10], bpm: 150, ty: "triangle", g: 0.06, len: 1.0, pc: 2, tk: 1, pat: [0, 2, 4, 2, 5, 4, 2, 0] },
    col:  { r: 196.00, sc: [0, 2, 4, 7, 9],        bpm: 120, ty: "triangle", g: 0.06, len: 1.1, pc: 4, pat: [0, 1, 2, 4, 2, 1, 3, 2] },
    fun:  { r: 196.00, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 132, ty: "triangle", g: 0.06, len: 1.0, pc: 4, pat: [4, 5, 4, 2, 0, 2, 4, -1] },
    calm: { r: 146.83, sc: [0, 2, 4, 6, 7, 9, 11], bpm: 72,  ty: "sine",     dr: 1, g: 0.06, len: 2.0, pat: [0, 2, 4, -1, 3, 2, 1, -1] },
    bday: { r: 196.00, sc: [0, 2, 4, 5, 7, 9, 11], bpm: 132, ty: "triangle", g: 0.06, len: 1.0, pc: 4, pat: [4, 5, 4, 2, 0, 2, 4, -1] },
    soul: { r: 146.83, sc: [0, 2, 3, 5, 7, 9, 10], bpm: 82,  ty: "triangle", dr: 1, str: 1, sb: 1, g: 0.07, len: 1.6, pat: [4, 2, 3, 2, 0, 1, 2, -1] }
  };
  var SG = { soul: "soul", calm: "soul", dev: "dev", fest: "fest", wed: "fest", col: "fun", bday: "fun", fun: "fun" };
  var SL = [
    ["soul", "Kabira-style / travel"],
    ["dev", "Devotional / temples"],
    ["fest", "Festive: Navratri, Diwali, wedding"],
    ["fun", "College, friends, birthday"]
  ];
  var ac = null, MG = null, UA = null, on = true, tm = null, cv = "", MODE = "auto";

  function vibeFor(el) {
    if (!el) return "soul";
    var t = el.textContent || "";
    if (/Wedding|💍/.test(t)) return "wed";
    if (/Navratri|garba|Diwali|🪔|💃/i.test(t)) return "fest";
    if (/Birthday|🎂/.test(t)) return "bday";
    if (/college|viva|🎓|📜|theme park|Camp|Jr/i.test(t)) return "col";
    if (/Temple|mandir|Jyotirlinga|darshan|Ganpati|Rath Yatra|Ambaji|Dakor|🛕|🙏|🚩/i.test(t)) return "dev";
    return "soul";
  }

  function note(f, t, d, g, ty) {
    if (!ac) return;
    var o = ac.createOscillator();
    var a = ac.createGain();
    o.type = ty;
    o.frequency.value = f;
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(g, t + 0.05);
    a.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(a);
    a.connect(MG || ac.destination);
    o.start(t);
    o.stop(t + d + 0.1);
  }

  function dr(t, h) {
    if (!ac || !MG) return;
    var o = ac.createOscillator();
    var g = ac.createGain();
    o.frequency.setValueAtTime(h ? 150 : 260, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    g.gain.setValueAtTime(h ? 0.22 : 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g);
    g.connect(MG);
    o.start(t);
    o.stop(t + 0.2);
  }

  function ua(sl, u) {
    if (!UA) { UA = new Audio(); UA.loop = true; }
    if (!sl) { UA.pause(); UA.k = ""; return; }
    var key = sl + ":" + u.length;
    if (UA.k !== key) { UA.src = u; UA.k = key; }
    UA.play().catch(function () {});
  }

  function scheduleLoop() {
    clearTimeout(tm);
    tm = null;
    if (!on || !ac || $("start").style.display !== "none") return;

    var sl = SG[cv || "soul"] || "soul";
    var u = (MD.__snd && MD.__snd[sl]) || (CLOUD.snd && CLOUD.snd[sl]);
    if (u) {
      if (MG) {
        try { MG.gain.setTargetAtTime(0, ac.currentTime, 0.2); } catch (e) {}
      }
      ua(sl, u);
      return;
    }

    ua();
    if (!MG) {
      MG = ac.createGain();
      MG.connect(ac.destination);
    } else {
      try { MG.gain.setTargetAtTime(1, ac.currentTime, 0.15); } catch (e) {}
    }

    var v = VB[cv || "soul"] || VB.soul;
    var t = ac.currentTime + 0.05;
    var st = 60 / v.bpm;
    var r = v.r;

    if (v.dr) {
      note(r / 2, t, st * 8, 0.07, "sine");
      note(r * 0.75, t, st * 8, 0.045, "sine");
    }
    v.pat.forEach(function (k, i) {
      if (k < 0) return;
      var n = v.sc[k % v.sc.length] + 12 * Math.floor(k / v.sc.length);
      note(r * 2 * Math.pow(2, n / 12), t + i * st, st * v.len, v.g, v.ty);
    });
    if (v.str) {
      for (var b = 0; b < 2; b++) {
        [0, 2, 4].forEach(function (k, j) {
          note(r * Math.pow(2, v.sc[k] / 12), t + b * st * 4 + j * 0.06, st * 3.6, 0.035, "triangle");
          note(r * 2 * Math.pow(2, v.sc[k] / 12), t + b * st * 4 + j * 0.06, st * 2, 0.012, "sine");
        });
      }
    }
    if (v.sb) [0, 4].forEach(function (i) { dr(t + i * st, false); });
    if (v.pc) {
      for (var i = 0; i < 8; i++) {
        dr(t + i * st, i % v.pc === 0);
        if (v.tk) dr(t + i * st + st / 2, false);
      }
    }
    tm = setTimeout(scheduleLoop, st * 8 * 1000);
  }

  function play(v) {
    if (MODE && MODE !== "auto") v = MODE;
    if (v === cv && on) return;
    cv = v;
    if (!ac || !on) return;
    clearTimeout(tm);
    tm = null;
    if (MG) {
      try { MG.gain.setTargetAtTime(0, ac.currentTime, 0.25); } catch (e) {}
      MG = null;
    }
    scheduleLoop();
  }

  function vz(el) {
    if (el) play(vibeFor(el));
  }

  function setMusicEnabled(enabled) {
    on = enabled;
    clearTimeout(tm);
    tm = null;
    if (!enabled) {
      if (UA) UA.pause();
      if (ac) ac.suspend().catch(function () {});
      return;
    }
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    }
    if (ac) ac.resume().catch(function () {});
    cv = "";
    var el = $("h").style.display === "none" ? ($("ms") && $("ms").children[AC]) : $("h").children[LI];
    if (MODE && MODE !== "auto") play(MODE);
    else if (el) vz(el);
    else play("soul");
  }

  $("mus").onchange = function () {
    var v = this.value;
    if (v === "off") {
      setMusicEnabled(false);
      return;
    }
    MODE = v;
    setMusicEnabled(true);
  };

  /* Tabs & navigation */
  function tab(isStories) {
    $("hwrap").style.display = isStories ? "flex" : "none";
    $("h").style.display = isStories ? "flex" : "none";
    $("v").style.display = isStories ? "none" : "flex";
    $("bars").style.visibility = isStories ? "visible" : "hidden";
    $("t1").className = isStories ? "on" : "";
    $("t2").className = isStories ? "" : "on";
    if (!isStories && $("ms")) act();
  }

  function tmj(i) {
    tab(0);
    sm(i + 1);
  }

  $("t1").onclick = function () { tab(1); };
  $("t2").onclick = function () { tab(0); };

  /* Share */
  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast(successMsg || "Copied!");
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(successMsg || "Copied!");
    } catch (e) {
      toast("Couldn't copy automatically");
    }
    document.body.removeChild(ta);
  }

  function shr() {
    buildShareUrl(CURRENT_SLUG, D).then(function (url) {
      var s = stats();
      var txt = D.name + "'s " + D.year + " Year Rewind: " + s.n + " trips, " + s.d + " days, " + s.k.toLocaleString("en-IN") + " km.\n" + url;
      if (navigator.share) {
        navigator.share({ title: D.name + "'s Year Rewind " + D.year, text: txt, url: url }).catch(function () {});
      } else {
        copyText(url, "Share link copied!");
      }
    });
  }

  $("copyLinkTop").onclick = shr;
  $("uploadTopBtn").onclick = function () {
    openStudio(false);
    setStudioTab("Media");
  };
  $("saveSharedBtn").onclick = function () {
    if (saveProfile(CURRENT_SLUG, D)) {
      IS_SHARED_VIEW = false;
      updateHeaderUI();
      history.replaceState(null, "", "/" + CURRENT_SLUG);
      toast("Saved /" + CURRENT_SLUG + " to this device!");
    } else {
      toast("Could not save (storage full)");
    }
  };

  /* Start screen actions */
  $("go").onclick = function () {
    if (IS_MISSING_SLUG) {
      openStudio(true, CURRENT_SLUG);
      return;
    }
    $("start").style.display = "none";
    if ($("mus").value !== "off") {
      try {
        if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
        ac.resume().catch(function () {});
      } catch (e) {}
      cv = "";
      vz($("h").children[LI >= 0 ? LI : 0]);
    }
  };

  $("goCreate").onclick = function () {
    if (IS_MISSING_SLUG) {
      navigateToSlug(DEFAULT_SLUG);
      return;
    }
    openStudio(true);
  };

  /* Studio Modal (Create & Edit) */
  function setStudioTab(which) {
    ["Create", "Media", "Json"].forEach(function (name) {
      var active = name === which;
      $("tab" + name).className = active ? "on" : "";
      $("tab" + name).setAttribute("aria-selected", active ? "true" : "false");
      $("panel" + name).className = active ? "panel on" : "panel";
    });
    if (which === "Media") {
      fillMediaSelector();
      renderMusicSlots();
      refreshCloudPanel();
    }
    if (which === "Json") {
      syncDraftFromBasics();
      $("js").value = JSON.stringify({
        name: DRAFT.name,
        year: DRAFT.year,
        tagline: DRAFT.tagline,
        by: DRAFT.by,
        trips: DRAFT.trips,
        moments: DRAFT.moments
      }, null, 2);
      $("jsonErr").textContent = "";
    }
  }

  $("tabCreate").onclick = function () { setStudioTab("Create"); };
  $("tabMedia").onclick = function () { setStudioTab("Media"); };
  $("tabJson").onclick = function () { setStudioTab("Json"); };

  function fillMonthSelects() {
    var html = M.map(function (n, i) { return '<option value="' + (i + 1) + '">' + n + "</option>"; }).join("");
    $("tfMonth").innerHTML = html;
    $("mfMonth").innerHTML = html;
  }

  function updateSlugPreview() {
    var s = toSlug($("slugInput").value);
    var err = validateSlug(s);
    $("slugPreview").textContent = location.origin + "/" + (s || "your-slug");
    $("slugErr").textContent = $("slugInput").value.trim() ? err : "";
  }

  $("slugInput").oninput = updateSlugPreview;

  function syncDraftFromBasics() {
    if (!DRAFT) return;
    DRAFT.name = $("nm").value.trim() || "Traveller";
    DRAFT.year = parseInt($("yr").value, 10) || 2026;
    DRAFT.tagline = $("tg").value.trim() || "Roads, Mandirs & Memories";
    DRAFT.by = $("by").value.trim();
  }

  function renderDraftLists() {
    $("tripCount").textContent = DRAFT.trips.length;
    $("tripList").innerHTML = DRAFT.trips.length
      ? DRAFT.trips.map(function (t, i) {
          return '<div class="list-row"><div><strong>' + (t.temple ? "🛕 " : "") + esc(t.name) + "</strong><small>" + M[t.month - 1] + " · " + t.days + "d · " + t.km + " km" + (t.state ? " · " + esc(t.state) : "") + '</small></div><div class="acts"><button type="button" data-et="' + i + '">Edit</button><button type="button" class="danger" data-dt="' + i + '">×</button></div></div>';
        }).join("")
      : '<p class="dim" style="font-size:13px">No trips yet. Add your first trip below!</p>';

    $("momentCount").textContent = DRAFT.moments.length;
    $("momentList").innerHTML = DRAFT.moments.length
      ? DRAFT.moments.map(function (m, i) {
          return '<div class="list-row"><div><strong>' + esc(m.e) + " " + esc(m.t) + "</strong><small>" + (m.d ? m.d + " " : "") + M[m.m - 1] + " · " + ({ b: "Big", t: "Temple", n: "Normal", s: "Small" }[m.k] || "Normal") + '</small></div><div class="acts"><button type="button" data-em="' + i + '">Edit</button><button type="button" class="danger" data-dm="' + i + '">×</button></div></div>';
        }).join("")
      : '<p class="dim" style="font-size:13px">No moments yet. Add birthdays, festivals, or milestones!</p>';

    [].forEach.call($("tripList").querySelectorAll("[data-et]"), function (b) {
      b.onclick = function () { startEditTrip(+b.dataset.et); };
    });
    [].forEach.call($("tripList").querySelectorAll("[data-dt]"), function (b) {
      b.onclick = function () { DRAFT.trips.splice(+b.dataset.dt, 1); renderDraftLists(); };
    });
    [].forEach.call($("momentList").querySelectorAll("[data-em]"), function (b) {
      b.onclick = function () { startEditMoment(+b.dataset.em); };
    });
    [].forEach.call($("momentList").querySelectorAll("[data-dm]"), function (b) {
      b.onclick = function () { DRAFT.moments.splice(+b.dataset.dm, 1); renderDraftLists(); };
    });

    renderSavedList();
  }

  function renderSavedList() {
    var local = loadProfiles();
    var keys = Object.keys(BUILTIN).concat(Object.keys(local).filter(function (k) { return !BUILTIN[k]; }));
    $("savedList").innerHTML = keys.map(function (slug) {
      var p = local[slug] || BUILTIN[slug];
      var isBuiltin = !!BUILTIN[slug] && !local[slug];
      var label = "/" + slug + (slug === CURRENT_SLUG ? " (active)" : "");
      return '<div class="list-row"><div><strong>' + esc(label) + "</strong><small>" + esc(p.name) + " · " + esc(p.year) + (isBuiltin ? " · Built-in" : " · Custom") + '</small></div><div class="acts"><button type="button" data-open="' + esc(slug) + '">Open</button>' +
        (local[slug] && slug !== DEFAULT_SLUG ? '<button type="button" class="danger" data-del="' + esc(slug) + '">Delete</button>' : "") +
        "</div></div>";
    }).join("");

    [].forEach.call($("savedList").querySelectorAll("[data-open]"), function (b) {
      b.onclick = function () {
        $("cfg").className = "";
        navigateToSlug(b.dataset.open);
      };
    });
    [].forEach.call($("savedList").querySelectorAll("[data-del]"), function (b) {
      b.onclick = function () {
        deleteProfile(b.dataset.del);
        renderSavedList();
        toast("Deleted /" + b.dataset.del);
      };
    });
  }

  function resetTripForm() {
    EDIT_TRIP_IDX = -1;
    $("tfName").value = "";
    $("tfState").value = "";
    $("tfMonth").value = "1";
    $("tfDays").value = "2";
    $("tfKm").value = "0";
    $("tfNote").value = "";
    $("tfTemple").checked = false;
    $("tfSave").textContent = "Add trip";
    $("tfCancel").hidden = true;
  }

  function startEditTrip(i) {
    var t = DRAFT.trips[i];
    if (!t) return;
    EDIT_TRIP_IDX = i;
    $("tfName").value = t.name;
    $("tfState").value = t.state;
    $("tfMonth").value = String(t.month);
    $("tfDays").value = String(t.days);
    $("tfKm").value = String(t.km);
    $("tfNote").value = t.note;
    $("tfTemple").checked = !!t.temple;
    $("tfSave").textContent = "Update trip";
    $("tfCancel").hidden = false;
    $("tripFormWrap").open = true;
  }

  $("tfSave").onclick = function () {
    var name = $("tfName").value.trim();
    if (!name) { toast("Enter a trip name first"); return; }
    var obj = {
      id: EDIT_TRIP_IDX >= 0 ? DRAFT.trips[EDIT_TRIP_IDX].id : uid("t"),
      name: name,
      state: $("tfState").value.trim(),
      month: parseInt($("tfMonth").value, 10) || 1,
      days: Math.max(1, parseInt($("tfDays").value, 10) || 1),
      km: Math.max(0, Number($("tfKm").value) || 0),
      temple: $("tfTemple").checked,
      note: $("tfNote").value.trim()
    };
    if (EDIT_TRIP_IDX >= 0) DRAFT.trips[EDIT_TRIP_IDX] = obj;
    else DRAFT.trips.push(obj);
    resetTripForm();
    $("tripFormWrap").open = false;
    renderDraftLists();
  };
  $("tfCancel").onclick = function () { resetTripForm(); $("tripFormWrap").open = false; };

  function resetMomentForm() {
    EDIT_MOMENT_IDX = -1;
    $("mfTitle").value = "";
    $("mfEmoji").value = "✨";
    $("mfMonth").value = "1";
    $("mfDay").value = "1";
    $("mfKind").value = "b";
    $("mfNote").value = "";
    $("mfSave").textContent = "Add moment";
    $("mfCancel").hidden = true;
  }

  function startEditMoment(i) {
    var m = DRAFT.moments[i];
    if (!m) return;
    EDIT_MOMENT_IDX = i;
    $("mfTitle").value = m.t;
    $("mfEmoji").value = m.e;
    $("mfMonth").value = String(m.m);
    $("mfDay").value = String(m.d);
    $("mfKind").value = m.k;
    $("mfNote").value = m.n;
    $("mfSave").textContent = "Update moment";
    $("mfCancel").hidden = false;
    $("momentFormWrap").open = true;
  }

  $("mfSave").onclick = function () {
    var title = $("mfTitle").value.trim();
    if (!title) { toast("Enter a moment title first"); return; }
    var obj = {
      id: EDIT_MOMENT_IDX >= 0 ? DRAFT.moments[EDIT_MOMENT_IDX].id : uid("m"),
      m: parseInt($("mfMonth").value, 10) || 1,
      d: Math.min(31, Math.max(0, parseInt($("mfDay").value, 10) || 0)),
      t: title,
      k: $("mfKind").value,
      e: $("mfEmoji").value.trim() || "✨",
      n: $("mfNote").value.trim()
    };
    if (EDIT_MOMENT_IDX >= 0) DRAFT.moments[EDIT_MOMENT_IDX] = obj;
    else DRAFT.moments.push(obj);
    resetMomentForm();
    $("momentFormWrap").open = false;
    renderDraftLists();
  };
  $("mfCancel").onclick = function () { resetMomentForm(); $("momentFormWrap").open = false; };

  function openStudio(isCreateNew, forcedSlug) {
    $("saveErr").textContent = "";
    $("jsonErr").textContent = "";
    resetTripForm();
    resetMomentForm();
    fillMonthSelects();

    if (isCreateNew) {
      DRAFT = ensureIds({ name: "", year: 2026, tagline: "Roads, Mandirs & Memories", by: "", trips: [], moments: [] });
      $("modalTitle").textContent = "Create your Year Rewind";
      $("slugInput").value = forcedSlug || "";
      $("nm").value = "";
      $("yr").value = "2026";
      $("tg").value = "Roads, Mandirs & Memories";
      $("by").value = "";
    } else {
      DRAFT = ensureIds(clone(D));
      $("modalTitle").textContent = "Edit /" + CURRENT_SLUG;
      $("slugInput").value = CURRENT_SLUG;
      $("nm").value = DRAFT.name;
      $("yr").value = String(DRAFT.year);
      $("tg").value = DRAFT.tagline;
      $("by").value = DRAFT.by;
    }

    updateSlugPreview();
    renderDraftLists();
    setStudioTab("Create");
    $("cfg").className = "open";
  }

  $("newRecapBtn").onclick = function () {
    openStudio(true, "");
  };

  $("gear").onclick = function () { openStudio(false); };
  $("mkBtn").onclick = function () { openStudio(true); };
  $("cl").onclick = function () { $("cfg").className = ""; };
  $("cl2").onclick = function () { $("cfg").className = ""; };

  function parseAndValidateJson() {
    var raw = $("js").value;
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return { error: "Invalid JSON: " + e.message };
    }
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.trips)) {
      return { error: "JSON must be an object with a \"trips\" array." };
    }
    return { data: ensureIds(parsed) };
  }

  $("applyJsonBtn").onclick = function () {
    var res = parseAndValidateJson();
    if (res.error) {
      $("jsonErr").textContent = res.error;
      $("js").style.borderColor = "#ff6b6b";
      return;
    }
    $("jsonErr").textContent = "";
    $("js").style.borderColor = "";
    DRAFT = res.data;
    $("nm").value = DRAFT.name;
    $("yr").value = String(DRAFT.year);
    $("tg").value = DRAFT.tagline;
    $("by").value = DRAFT.by;
    renderDraftLists();
    toast("JSON loaded into editor!");
  };

  $("ap").onclick = function () {
    var slug = toSlug($("slugInput").value);
    var err = validateSlug(slug);
    if (err) {
      $("slugErr").textContent = err;
      $("saveErr").textContent = err;
      setStudioTab("Create");
      $("slugInput").focus();
      return;
    }

    if ($("panelJson").className.indexOf("on") >= 0) {
      var res = parseAndValidateJson();
      if (res.error) {
        $("jsonErr").textContent = res.error;
        $("saveErr").textContent = res.error;
        return;
      }
      DRAFT = res.data;
    } else {
      syncDraftFromBasics();
    }

    CURRENT_SLUG = slug;
    IS_SHARED_VIEW = false;
    IS_MISSING_SLUG = false;
    D = ensureIds(DRAFT);
    if (!saveProfile(slug, D)) {
      toast("Saved for this session (localStorage full)");
    }
    history.pushState(null, "", "/" + slug);
    build();
    $("cfg").className = "";
    $("start").style.display = "none";
    toast("Saved! Your recap is live at /" + slug);
  };

  /* Share & Export inside JSON tab */
  $("copyShareBtn").onclick = function () {
    var slug = toSlug($("slugInput").value) || CURRENT_SLUG;
    syncDraftFromBasics();
    buildShareUrl(slug, DRAFT).then(function (url) {
      copyText(url, "Full share link copied!");
    });
  };

  $("copySlugBtn").onclick = function () {
    var slug = toSlug($("slugInput").value) || CURRENT_SLUG;
    copyText(buildSlugUrl(slug), "Copied /" + slug + " link!");
  };

  $("dlJsonBtn").onclick = function () {
    var slug = toSlug($("slugInput").value) || CURRENT_SLUG;
    syncDraftFromBasics();
    var blob = new Blob([JSON.stringify(ensureIds(DRAFT), null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = slug + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast("Downloaded " + slug + ".json");
  };

  $("cp").onclick = function () {
    syncDraftFromBasics();
    var txt = JSON.stringify(ensureIds(DRAFT), null, 2);
    $("js").value = txt;
    copyText(txt, "JSON copied!");
  };

  /* Media & Music manager in Studio */
  function fillMediaSelector() {
    var tOpts = D.trips.map(function (x, i) {
      return '<option value="trip:' + i + '">' + M[x.month - 1] + " · " + esc(x.name) + "</option>";
    }).join("");
    var mOpts = (D.moments || []).map(function (x, i) {
      return '<option value="moment:' + i + '">' + M[x.m - 1] + " · " + esc(x.e) + " " + esc(x.t) + "</option>";
    }).join("");
    $("ts").innerHTML =
      '<optgroup label="Trips">' + (tOpts || '<option disabled>No trips</option>') + "</optgroup>" +
      '<optgroup label="Moments">' + (mOpts || '<option disabled>No moments</option>') + "</optgroup>";
    updateMediaInfo();
  }

  function selectedMediaTarget() {
    var val = $("ts").value || "";
    var parts = val.split(":");
    var type = parts[0];
    var idx = parseInt(parts[1], 10);
    if (type === "trip" && D.trips[idx]) return { type: "trip", item: D.trips[idx] };
    if (type === "moment" && D.moments[idx]) return { type: "moment", item: D.moments[idx] };
    return null;
  }

  function updateMediaInfo() {
    var tgt = selectedMediaTarget();
    if (!tgt) { $("mi").textContent = "Add a trip or moment first."; return; }
    var k = getMedia(tgt.type, tgt.item);
    $("mi").textContent = k.length + " item(s) saved for this memory on this device.";
  }

  $("ts").onchange = updateMediaInfo;

  $("cm").onclick = function () {
    var tgt = selectedMediaTarget();
    if (!tgt) return;
    delete MD[mediaKey(tgt.type, tgt.item)];
    if (CURRENT_SLUG === DEFAULT_SLUG && (tgt.item.name || tgt.item.t)) {
      delete MD[tgt.item.name || tgt.item.t];
    }
    sv();
    build({ keepScroll: true });
    updateMediaInfo();
    toast("Media removed");
  };

  $("fi").onchange = function () {
    var tgt = selectedMediaTarget();
    var self = this;
    if (!tgt || !self.files || !self.files.length) return;
    var bucket = ensureMediaBucket(tgt.type, tgt.item);
    var skipped = 0;

    Promise.all([].slice.call(self.files).map(function (f) {
      if (f.type.indexOf("video") === 0) {
        if (f.size > 12e6) { skipped++; return Promise.resolve(null); }
        return new Promise(function (res) {
          var r = new FileReader();
          r.onerror = function () { res(null); };
          r.onload = function () { res({ t: "v", d: r.result }); };
          r.readAsDataURL(f);
        });
      }
      return compressImage(f);
    })).then(function (items) {
      var added = 0;
      items.forEach(function (it) { if (it) { bucket.push(it); added++; } });
      sv();
      build({ keepScroll: true });
      updateMediaInfo();
      self.value = "";
      if (skipped) toast(skipped + " video(s) over 12 MB skipped");
      else if (added) toast(added + " item(s) saved!");
    });
  };

  function renderMusicSlots() {
    $("snds").innerHTML = SL.map(function (s) {
      var hasLocal = MD.__snd && MD.__snd[s[0]];
      var hasCloud = CLOUD.snd && CLOUD.snd[s[0]];
      return '<div class="snd-item"><b>' + s[1] + '</b><small class="dim">' +
        (hasLocal ? "Your custom audio file is set (local)" : hasCloud ? "Using uploaded cloud audio" : "Using the built-in tune") +
        '</small><input type="file" accept="audio/*" data-upm="' + s[0] + '">' +
        (hasLocal ? '<button type="button" class="danger" data-clm="' + s[0] + '">Use built-in tune</button>' : "") +
        "</div>";
    }).join("");

    [].forEach.call($("snds").querySelectorAll("[data-upm]"), function (inp) {
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        if (f.size > 8e6) { toast("Audio file is over 8 MB"); return; }
        var r = new FileReader();
        r.onload = function () {
          MD.__snd = MD.__snd || {};
          MD.__snd[inp.dataset.upm] = r.result;
          sv();
          renderMusicSlots();
          cv = "";
          if (on) vz($("h").style.display === "none" ? ($("ms") && $("ms").children[AC]) : $("h").children[LI]);
          toast("Custom music saved!");
        };
        r.readAsDataURL(f);
      };
    });

    [].forEach.call($("snds").querySelectorAll("[data-clm]"), function (btn) {
      btn.onclick = function () {
        if (MD.__snd) delete MD.__snd[btn.dataset.clm];
        sv();
        renderMusicSlots();
        cv = "";
        if (on) vz($("h").style.display === "none" ? ($("ms") && $("ms").children[AC]) : $("h").children[LI]);
        toast("Switched back to built-in tune");
      };
    });
  }

  /* Cloud Upload & Backup (Vercel Blob) — strictly READ-ONLY on local data */
  function extFromMime(mime, fallback) {
    if (!mime) return fallback || "bin";
    var map = {
      "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
      "image/heic": "heic", "image/heif": "heif",
      "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/3gpp": "3gp",
      "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/wav": "wav",
      "audio/ogg": "ogg", "audio/aac": "aac", "audio/webm": "webm", "audio/x-m4a": "m4a"
    };
    return map[mime] || fallback || "bin";
  }

  function dataUrlToBlob(dataUrl) {
    return fetch(dataUrl).then(function (r) { return r.blob(); });
  }

  function collectSlugExportData() {
    // Strictly read-only snapshot of everything for CURRENT_SLUG
    var media = {};
    var adj = {};
    var snd = {};

    function addItem(type, item) {
      var k = mediaKey(type, item);
      var list = getMedia(type, item);
      if (list && list.length) {
        media[k] = list.map(function (m) { return { t: m.t, d: m.d }; });
      }
      var a = getAdj(type, item);
      if (a && (a.z !== 1 || a.x !== 50 || a.y !== 50)) {
        adj[k] = { z: a.z, x: a.x, y: a.y };
      }
    }

    (D.trips || []).forEach(function (t) { addItem("trip", t); });
    (D.moments || []).forEach(function (m) { addItem("moment", m); });

    SL.forEach(function (pair) {
      var slot = pair[0];
      var val = (MD.__snd && MD.__snd[slot]) || (CLOUD.snd && CLOUD.snd[slot]);
      if (val) snd[slot] = val;
    });

    return {
      version: 1,
      slug: CURRENT_SLUG,
      exportedAt: new Date().toISOString(),
      data: ensureIds(D),
      media: media,
      adj: adj,
      snd: snd
    };
  }

  function countPendingStats(exp) {
    var totalMedia = 0, toUpload = 0;
    Object.keys(exp.media).forEach(function (k) {
      exp.media[k].forEach(function (m) {
        totalMedia++;
        if (m.d && m.d.indexOf("data:") === 0) toUpload++;
      });
    });
    Object.keys(exp.snd).forEach(function (s) {
      totalMedia++;
      if (exp.snd[s] && exp.snd[s].indexOf("data:") === 0) toUpload++;
    });
    return { totalMedia: totalMedia, toUpload: toUpload };
  }

  function refreshCloudPanel() {
    if ($("cloudSlug")) $("cloudSlug").textContent = "/" + CURRENT_SLUG;
    if ($("cloudErr")) $("cloudErr").textContent = "";

    var exp = collectSlugExportData();
    var c = countPendingStats(exp);
    var summary = c.totalMedia
      ? (c.toUpload + " local file(s) ready to upload (" + (c.totalMedia - c.toUpload) + " already on cloud).")
      : "No photos, videos or music yet — uploading will save your trips & moments.";

    if ($("cloudStatus")) $("cloudStatus").textContent = summary;

    if (!CLOUD_CHECKED) {
      fetch("/api/recap?check=1", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (info) {
          CLOUD_CHECKED = true;
          if (!info) return;
          CLOUD_STATUS = info;
          if ($("cloudPassWrap")) $("cloudPassWrap").hidden = !info.passcodeRequired;
          if (!info.configured && $("cloudErr")) {
            $("cloudErr").textContent = "Connect Vercel Blob first: Vercel Dashboard → Storage → Create Database → Blob, then redeploy.";
          }
        })
        .catch(function () {});
    } else {
      if ($("cloudPassWrap")) $("cloudPassWrap").hidden = !CLOUD_STATUS.passcodeRequired;
    }
  }

  $("backupAllBtn").onclick = function () {
    var exp = collectSlugExportData();
    var c = countPendingStats(exp);
    var date = new Date().toISOString().slice(0, 10);
    var blob = new Blob([JSON.stringify(exp)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "year-rewind-backup-" + CURRENT_SLUG + "-" + date + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast("Backup saved (" + c.totalMedia + " media file(s))! Local data untouched.");
  };

  $("cloudUploadBtn").onclick = async function () {
    var btn = this;
    var errEl = $("cloudErr");
    var statusEl = $("cloudStatus");
    var progWrap = $("cloudProgWrap");
    var progBar = $("cloudProgBar");
    var passcode = ($("cloudPass") && $("cloudPass").value.trim()) || "";

    errEl.textContent = "";
    btn.disabled = true;
    progWrap.hidden = false;
    progBar.style.width = "2%";
    statusEl.textContent = "Preparing your local data (local copy stays untouched)…";

    try {
      var exp = collectSlugExportData();
      var tasks = [];

      Object.keys(exp.media).forEach(function (k) {
        exp.media[k].forEach(function (m, idx) {
          if (m.d && m.d.indexOf("data:") === 0) {
            tasks.push({ kind: "media", key: k, idx: idx, item: m });
          }
        });
      });

      Object.keys(exp.snd).forEach(function (slot) {
        var val = exp.snd[slot];
        if (val && val.indexOf("data:") === 0) {
          tasks.push({ kind: "snd", key: slot, dataUrl: val });
        }
      });

      if (tasks.length > 0) {
        statusEl.textContent = "Loading Vercel Blob uploader…";
        var mod = await import("https://esm.sh/@vercel/blob@3/client");
        var uploadFn = mod.upload;

        for (var i = 0; i < tasks.length; i++) {
          var t = tasks[i];
          var pct = Math.round(((i) / (tasks.length + 1)) * 100);
          progBar.style.width = Math.max(5, pct) + "%";
          statusEl.textContent = "Uploading " + (i + 1) + " of " + tasks.length + "…";

          var rawUrl = t.kind === "media" ? t.item.d : t.dataUrl;
          var blob = await dataUrlToBlob(rawUrl);
          var ext = extFromMime(blob.type, t.kind === "snd" ? "mp3" : (t.item.t === "v" ? "mp4" : "jpg"));
          var safeKey = toSlug(t.key).slice(0, 60) || "file";
          var pathname = "media/" + CURRENT_SLUG + "/" + safeKey + "-" + (i + 1) + "." + ext;

          var res = await uploadFn(pathname, blob, {
            access: "public",
            handleUploadUrl: "/api/upload",
            clientPayload: JSON.stringify({ passcode: passcode })
          });

          if (t.kind === "media") {
            exp.media[t.key][t.idx] = { t: t.item.t, d: res.url };
          } else {
            exp.snd[t.key] = res.url;
          }
        }
      }

      progBar.style.width = "92%";
      statusEl.textContent = "Saving /" + CURRENT_SLUG + " manifest to Vercel…";

      var headers = { "Content-Type": "application/json" };
      if (passcode) headers["x-upload-passcode"] = passcode;

      var saveRes = await fetch("/api/recap", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({
          slug: CURRENT_SLUG,
          data: exp.data,
          media: exp.media,
          adj: exp.adj,
          snd: exp.snd
        })
      });

      var saveJson = await saveRes.json().catch(function () { return {}; });
      if (!saveRes.ok) {
        throw new Error(saveJson.error || ("Save failed (HTTP " + saveRes.status + ")"));
      }

      // Cache cloud URLs in memory only — never touch local IndexedDB/localStorage!
      CLOUD = { media: exp.media, adj: exp.adj, snd: exp.snd };
      progBar.style.width = "100%";
      statusEl.textContent = "All uploaded! /" + CURRENT_SLUG + " is live with " + tasks.length + " newly uploaded file(s). Your local data is still safe on this device.";
      toast("Uploaded all to Vercel! Local data kept safe.");
    } catch (err) {
      var msg = err && err.message ? err.message : "Upload failed.";
      if (msg.toLowerCase().indexOf("passcode") >= 0 && $("cloudPassWrap")) {
        $("cloudPassWrap").hidden = false;
      }
      errEl.textContent = msg;
      statusEl.textContent = "Upload stopped — your local data was not changed.";
      toast("Upload failed");
    } finally {
      btn.disabled = false;
    }
  };

  function fetchCloudRecap(slug) {
    return fetch("/api/recap?slug=" + encodeURIComponent(slug), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  /* Keyboard shortcuts */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && $("cfg").className === "open") {
      $("cfg").className = "";
      return;
    }
    if ($("cfg").className === "open" || $("start").style.display !== "none") return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;

    if ($("h").style.display !== "none") {
      if (e.key === "ArrowRight") $("h").scrollBy({ left: $("h").clientWidth, behavior: "smooth" });
      if (e.key === "ArrowLeft") $("h").scrollBy({ left: -$("h").clientWidth, behavior: "smooth" });
      if (e.key === " ") { e.preventDefault(); PA = !PA; toast(PA ? "Paused" : "Resumed"); }
    } else if ($("ms")) {
      if (e.key === "ArrowRight") $("ms").scrollBy({ left: $("ms").clientWidth * 0.8, behavior: "smooth" });
      if (e.key === "ArrowLeft") $("ms").scrollBy({ left: -$("ms").clientWidth * 0.8, behavior: "smooth" });
    }
  });

  /* Navigation & boot */
  function navigateToSlug(slug) {
    var s = toSlug(slug) || DEFAULT_SLUG;
    history.pushState(null, "", "/" + s);
    resolveAndRender();
  }

  function resolveAndRender() {
    var route = parseRoute();
    var local = loadProfiles();
    IS_SHARED_VIEW = false;
    IS_MISSING_SLUG = false;

    if (route.isCreate) {
      CURRENT_SLUG = DEFAULT_SLUG;
      D = ensureIds(local[DEFAULT_SLUG] || BUILTIN[DEFAULT_SLUG]);
      build();
      $("start").style.display = "none";
      openStudio(true, "");
      return;
    }

    CURRENT_SLUG = route.slug || DEFAULT_SLUG;

    CLOUD = { media: {}, adj: {}, snd: {} };

    var applyCloud = function (cloudDoc, hadLocal) {
      if (!cloudDoc) return false;
      CLOUD = {
        media: cloudDoc.media && typeof cloudDoc.media === "object" ? cloudDoc.media : {},
        adj: cloudDoc.adj && typeof cloudDoc.adj === "object" ? cloudDoc.adj : {},
        snd: cloudDoc.snd && typeof cloudDoc.snd === "object" ? cloudDoc.snd : {}
      };
      if (!hadLocal && cloudDoc.data && Array.isArray(cloudDoc.data.trips)) {
        D = ensureIds(cloudDoc.data);
        IS_MISSING_SLUG = false;
        return true;
      }
      return Object.keys(CLOUD.media).length > 0 || Object.keys(CLOUD.snd).length > 0;
    };

    var proceed = function (sharedData) {
      var hadLocal = false;
      if (sharedData) {
        D = sharedData;
        IS_SHARED_VIEW = true;
        hadLocal = true;
      } else if (local[CURRENT_SLUG]) {
        D = ensureIds(local[CURRENT_SLUG]);
        hadLocal = true;
      } else if (BUILTIN[CURRENT_SLUG]) {
        D = ensureIds(BUILTIN[CURRENT_SLUG]);
      } else {
        IS_MISSING_SLUG = true;
        D = ensureIds({ name: CURRENT_SLUG, year: 2026, tagline: "Your Year Rewind awaits", trips: [], moments: [] });
      }
      build();
      $("start").style.display = "flex";

      // Silently pull cloud media/recap if available (never modifies local storage)
      if (!IS_SHARED_VIEW) {
        fetchCloudRecap(CURRENT_SLUG).then(function (cloudDoc) {
          if (applyCloud(cloudDoc, hadLocal)) {
            build({ keepScroll: true });
          }
        });
      }
    };

    if (route.shareToken) {
      decodeShareData(route.shareToken).then(proceed);
    } else {
      proceed(null);
    }
  }

  window.addEventListener("popstate", resolveAndRender);
  ld(resolveAndRender);
})();
