/* Kernvault P-01: small SVG charts drawn from data/charts.json (exported from the SITL log and the AVL study). */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function lin(d0, d1, r0, r1) { return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); }; }
  function logs(d0, d1, r0, r1) { var a = Math.log(d0), b = Math.log(d1); return function (v) { return r0 + (Math.log(v) - a) / (b - a) * (r1 - r0); }; }
  function path(pts) { return pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(""); }

  function launch(svg, d) {
    var W = 560, H = 315, m = { l: 44, r: 44, t: 22, b: 40 };
    var x = lin(0, 12, m.l, W - m.r), y = lin(0, 40, H - m.b, m.t);
    var g = el("g", { "class": "grid" }, svg);
    [0, 10, 20, 30, 40].forEach(function (v) { el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g); });
    var ax = el("g", { "class": "axis" }, svg);
    el("line", { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }, ax);
    [0, 2, 4, 6, 8, 10, 12].forEach(function (v) {
      el("line", { x1: x(v), x2: x(v), y1: y(0), y2: y(0) + 4 }, ax);
      el("text", { x: x(v), y: y(0) + 16, "text-anchor": "middle" }, svg, v);
    });
    [0, 10, 20, 30, 40].forEach(function (v) {
      el("text", { x: m.l - 8, y: y(v) + 3, "text-anchor": "end" }, svg, v);
      el("text", { x: W - m.r + 8, y: y(v) + 3 }, svg, v);
    });
    el("text", { x: m.l, y: m.t - 8 }, svg, "HEIGHT (M)");
    el("text", { x: W - m.r, y: m.t - 8, "text-anchor": "end" }, svg, "SPEED (M/S)");
    el("text", { x: (m.l + W - m.r) / 2, y: H - 6, "text-anchor": "middle" }, svg, "SECONDS AFTER THE THROW");
    var rows = d.rows;
    var hp = rows.map(function (r) { return [x(r[0]), y(Math.min(40, r[1]))]; });
    var vp = rows.map(function (r) { return [x(r[0]), y(Math.min(40, r[3]))]; });
    el("path", { d: path(vp), "class": "line blue", "stroke-dasharray": "3 3" }, svg);
    el("path", { d: path(hp), "class": "line" }, svg);
    var lo = rows.reduce(function (a, r) { return (r[0] < 4 && r[1] < a[1]) ? r : a; }, rows[0]);
    var t20 = rows.filter(function (r) { return r[1] >= 20; })[0];
    el("circle", { cx: x(lo[0]), cy: y(lo[1]), r: 3.5, "class": "dot red" }, svg);
    el("text", { x: x(lo[0]) + 8, y: y(lo[1]) - 8, "class": "t-hi" }, svg, "LOWEST " + lo[1].toFixed(1) + " M");
    if (t20) {
      el("circle", { cx: x(t20[0]), cy: y(t20[1]), r: 3.5, "class": "dot" }, svg);
      el("text", { x: x(t20[0]) + 10, y: y(t20[1]) + 16, "class": "t-hi" }, svg, "20 M AT " + t20[0].toFixed(1) + " S");
    }
    el("text", { x: x(11.8), y: y(rows[rows.length - 1][3]) + 16, "text-anchor": "end" }, svg, "SPEED");
    el("text", { x: x(11.8), y: y(Math.min(40, rows[rows.length - 1][1])) - 8, "text-anchor": "end" }, svg, "HEIGHT");
  }

  function cg(svg, d) {
    var W = 760, H = 330, m = { l: 56, r: 24, t: 24, b: 44 };
    var x = lin(316, 344, m.l, W - m.r), y = logs(0.3, 300, H - m.b, m.t);
    var g = el("g", { "class": "grid" }, svg);
    [1, 10, 100].forEach(function (v) { el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g); });
    // band where the mode doubles faster than a pilot reacts (under 2 s)
    el("rect", { x: m.l, y: y(2), width: W - m.r - m.l, height: y(0.3) - y(2), "class": "zone" }, svg);
    el("text", { x: m.l + 8, y: y(2) + 14 }, svg, "DOUBLES IN UNDER 2 S");
    // balance window
    el("rect", { x: x(325), y: m.t, width: x(330) - x(325), height: H - m.b - m.t, "class": "ok" }, svg);
    el("text", { x: x(327.5), y: m.t + 12, "text-anchor": "middle" }, svg, "BALANCE HERE");
    var ax = el("g", { "class": "axis" }, svg);
    el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }, ax);
    [325, 330, 335, 340].forEach(function (v) {
      el("line", { x1: x(v), x2: x(v), y1: H - m.b, y2: H - m.b + 4 }, ax);
      el("text", { x: x(v), y: H - m.b + 17, "text-anchor": "middle" }, svg, v);
    });
    [[1, "1"], [10, "10"], [100, "100"]].forEach(function (t) { el("text", { x: m.l - 8, y: y(t[0]) + 3, "text-anchor": "end" }, svg, t[1]); });
    el("text", { x: m.l, y: m.t - 10 }, svg, "TIME TO DOUBLE (S, LOG)");
    el("text", { x: (m.l + W - m.r) / 2, y: H - 8, "text-anchor": "middle" }, svg, "CG, MM BEHIND THE FRONT WING'S LEADING EDGE  →  TAIL-HEAVY");
    function series(pts, cls, dash, name) {
      var p = pts.filter(function (q) { return q[1] != null; }).map(function (q) { return [x(q[0]), y(Math.max(0.3, Math.min(300, q[1])))]; });
      el("path", { d: path(p), "class": "line " + cls, "stroke-dasharray": dash || "" }, svg);
      p.forEach(function (q) { el("circle", { cx: q[0], cy: q[1], r: 3, "class": "dot" }, svg); });
      var first = p[0];
      el("text", { x: first[0] - 8, y: first[1] + (cls === "blue" ? 16 : -10), "text-anchor": "end" }, svg, name);
    }
    series(d.fin10, "blue", "4 4", "ORIGINAL FIN");
    series(d.fin12, "", "", "FIN ×1.2 (BUILT)");
    var b = d.built;
    el("circle", { cx: x(b[0]), cy: y(b[1]), r: 5, "class": "dot red" }, svg);
    el("text", { x: x(b[0]) + 10, y: y(b[1]) + 4, "class": "t-hi" }, svg, "AS BUILT · 329 MM · " + Math.round(b[1]) + " S");
    el("text", { x: x(341.4) - 10, y: y(0.62) + 4, "text-anchor": "end", "class": "t-hi" }, svg, "V4.0 · 341 MM · 0.6 S");
  }

  function run() {
    var a = document.getElementById("chart-launch"), b = document.getElementById("chart-cg");
    if (!a && !b) return;
    fetch("data/charts.json").then(function (r) { return r.json(); }).then(function (d) {
      if (a && d.launch) launch(a, d.launch);
      if (b && d.cg) cg(b, d.cg);
    }).catch(function (e) { console.warn("charts:", e); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
