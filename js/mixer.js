/* Kernvault P-01: control-allocation explorer.
   B holds AVL control derivatives at cruise (per degree of trailing-edge-down deflection):
   row 0 = roll moment Cl (+ right wing down), row 1 = pitching moment Cm (+ nose up).
   Allocation: minimum-norm delta = B^T (B B^T)^-1 c; if any surface would pass +-25 deg the command is scaled back
   along its own direction until the busiest surface sits at the limit. */
(function () {
  "use strict";
  var root = document.getElementById("mixer");
  if (!root) return;
  var NS = "http://www.w3.org/2000/svg";
  var LIM = 25;
  var LAYOUTS = {
    split: { names: ["Front (both)", "Rear outer", "Rear inner"], keys: ["dF", "dRo", "dRi"],
             B: [[-0.001902, 0.004195, 0.001818], [0.010355, -0.022677, -0.022810]] },
    single: { names: ["Front", "Rear", ""], keys: ["dF", "dR", null],
              B: [[-0.001906, 0.005238], [0.010897, -0.030196]] }
  };
  var PRESETS = { roll: [0.04, 0], pitch: [0, 0.3], mix: [0.02, 0.12] };
  var state = { layout: "split", c: [0.02, 0.12] };

  function el(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888"; }

  // ---------------------------------------------------------------- maths
  function solve(B, c) {
    var n = B[0].length, a = 0, b = 0, d = 0, i;
    for (i = 0; i < n; i++) { a += B[0][i] * B[0][i]; b += B[0][i] * B[1][i]; d += B[1][i] * B[1][i]; }
    var det = a * d - b * b;
    var y0 = (d * c[0] - b * c[1]) / det, y1 = (-b * c[0] + a * c[1]) / det;
    var del = [];
    for (i = 0; i < n; i++) del.push(B[0][i] * y0 + B[1][i] * y1);
    var mx = 0;
    del.forEach(function (v) { mx = Math.max(mx, Math.abs(v)); });
    var s = mx > LIM ? LIM / mx : 1;
    return { delta: del.map(function (v) { return v * s; }), scale: s, achieved: [c[0] * s, c[1] * s] };
  }
  function zonotope(B) {
    var g = [];
    for (var i = 0; i < B[0].length; i++) {
      var v = [B[0][i] * LIM, B[1][i] * LIM];
      if (v[1] < 0 || (v[1] === 0 && v[0] < 0)) v = [-v[0], -v[1]];
      g.push(v);
    }
    g.sort(function (p, q) { return Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]); });
    var p = [0, 0];
    g.forEach(function (v) { p[0] -= v[0]; p[1] -= v[1]; });
    var pts = [p.slice()];
    g.forEach(function (v) { p = [p[0] + 2 * v[0], p[1] + 2 * v[1]]; pts.push(p.slice()); });
    g.forEach(function (v) { p = [p[0] - 2 * v[0], p[1] - 2 * v[1]]; pts.push(p.slice()); });
    pts.pop();
    return pts;
  }

  // ---------------------------------------------------------------- moment-space plot
  var sp = root.querySelector(".mx-space");
  var W = 440, H = 340, M = { l: 40, r: 14, t: 16, b: 34 };
  var XR = 0.22, YR = 1.6;
  function X(v) { return M.l + (v + XR) / (2 * XR) * (W - M.l - M.r); }
  function Y(v) { return M.t + (YR - v) / (2 * YR) * (H - M.t - M.b); }
  function invX(px) { return (px - M.l) / (W - M.l - M.r) * 2 * XR - XR; }
  function invY(py) { return YR - (py - M.t) / (H - M.t - M.b) * 2 * YR; }
  var gGrid = el("g", { "class": "grid-lines" }, sp);
  [-0.2, -0.1, 0, 0.1, 0.2].forEach(function (v) {
    el("line", { x1: X(v), x2: X(v), y1: M.t, y2: H - M.b, stroke: css("--storm"), "stroke-width": v === 0 ? 1 : 0.5, "stroke-dasharray": v === 0 ? "" : "2 4" }, gGrid);
    el("text", { x: X(v), y: H - M.b + 14, "text-anchor": "middle", "class": "svg-label" }, sp, v === 0 ? "0" : v.toFixed(1));
  });
  [-1.5, -1, -0.5, 0, 0.5, 1, 1.5].forEach(function (v) {
    el("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v), stroke: css("--storm"), "stroke-width": v === 0 ? 1 : 0.5, "stroke-dasharray": v === 0 ? "" : "2 4" }, gGrid);
    if (Math.abs(v) >= 0.5 || v === 0) el("text", { x: M.l - 6, y: Y(v) + 3, "text-anchor": "end", "class": "svg-label" }, sp, v === 0 ? "0" : v.toFixed(1));
  });
  el("text", { x: W - M.r, y: H - 4, "text-anchor": "end", "class": "svg-label" }, sp, "ROLL MOMENT Cₗ →");
  el("text", { x: M.l, y: M.t - 4, "class": "svg-label" }, sp, "↑ PITCH Cₘ");
  var zone = el("polygon", { fill: css("--vapor-blue"), "fill-opacity": "0.16", stroke: css("--vapor-blue"), "stroke-width": "1.2" }, sp);
  var genG = el("g", {}, sp);
  var reqLine = el("line", { stroke: css("--slate"), "stroke-width": "1", "stroke-dasharray": "3 3" }, sp);
  var achDot = el("circle", { r: 5, fill: css("--livery-red") }, sp);
  var tgt = el("g", { tabindex: "0", role: "slider", "aria-label": "Commanded roll and pitch moment", style: "cursor:grab;outline:none" }, sp);
  el("circle", { r: 14, fill: "transparent" }, tgt);
  var tgtRing = el("circle", { r: 8, fill: "none", stroke: css("--silver"), "stroke-width": "1.6" }, tgt);
  el("line", { x1: -13, x2: -5, y1: 0, y2: 0, stroke: css("--silver"), "stroke-width": "1.2" }, tgt);
  el("line", { x1: 5, x2: 13, y1: 0, y2: 0, stroke: css("--silver"), "stroke-width": "1.2" }, tgt);
  el("line", { x1: 0, x2: 0, y1: -13, y2: -5, stroke: css("--silver"), "stroke-width": "1.2" }, tgt);
  el("line", { x1: 0, x2: 0, y1: 5, y2: 13, stroke: css("--silver"), "stroke-width": "1.2" }, tgt);

  // ---------------------------------------------------------------- planform
  var pl = root.querySelector(".mx-plan");
  function PX(y) { return 220 + (y + 0.12) * 300; }
  function PY(x) { return 22 + (x + 0.16) * 300; }
  function rect(x0, x1, y0, y1, attrs, parent) {
    var a = Math.min(PX(y0), PX(y1)), b = Math.max(PX(y0), PX(y1));
    var o = { x: a, y: PY(x0), width: b - a, height: PY(x1) - PY(x0) };
    for (var k in attrs) o[k] = attrs[k];
    return el("rect", o, parent);
  }
  var silver = css("--silver"), storm = css("--storm"), slate = css("--slate");
  el("line", { x1: PX(0), x2: PX(0), y1: PY(-0.08), y2: PY(0.80), stroke: slate, "stroke-width": 3 }, pl);
  el("line", { x1: PX(-0.114), x2: PX(0.114), y1: PY(-0.13), y2: PY(-0.13), stroke: slate, "stroke-width": 2 }, pl);
  rect(0.165, 0.475, -0.023, 0.023, { fill: css("--hull"), stroke: slate, "stroke-width": 1, rx: 6 }, pl);
  rect(0, 0.1275, 0.02, 0.38, { fill: "none", stroke: silver, "stroke-width": 1.2 }, pl);
  rect(0.58, 0.685, -0.02, -0.62, { fill: "none", stroke: silver, "stroke-width": 1.2 }, pl);
  el("line", { x1: PX(0), x2: PX(0), y1: PY(0.68), y2: PY(0.824), stroke: silver, "stroke-width": 3 }, pl);
  var SURF = {
    fi: [0.1275, 0.17, 0.0344, 0.1928], fo: [0.1275, 0.17, 0.2072, 0.3656],
    ri: [0.685, 0.72, -0.044, -0.308], ro: [0.685, 0.72, -0.332, -0.596]
  };
  var S = {};
  Object.keys(SURF).forEach(function (k) {
    var s = SURF[k];
    S[k] = { r: rect(s[0], s[1], s[2], s[3], { fill: storm, stroke: silver, "stroke-width": 1 }, pl),
             t: el("text", { x: (PX(s[2]) + PX(s[3])) / 2, y: k[0] === "f" ? PY(s[1]) + 16 : PY(s[1]) + 16, "text-anchor": "middle", "class": "svg-label hi" }, pl, "") };
  });
  var cgx = PX(-0.028), cgy = PY(0.329);
  el("circle", { cx: cgx, cy: cgy, r: 6, fill: css("--void"), stroke: silver, "stroke-width": 1.5 }, pl);
  el("path", { d: "M" + cgx + " " + cgy + " l6 0 a6 6 0 0 1 -6 6 z M" + cgx + " " + cgy + " l-6 0 a6 6 0 0 1 6 -6 z", fill: css("--livery-red") }, pl);
  el("text", { x: PX(0.38), y: PY(-0.02), "text-anchor": "end", "class": "svg-label" }, pl, "FRONT WING · RIGHT");
  el("text", { x: PX(-0.62), y: PY(0.555), "class": "svg-label" }, pl, "REAR WING · LEFT");
  el("text", { x: PX(0.2), y: PY(0.8), "class": "svg-label" }, pl, "▲ NOSE UP THE PAGE");
  var red = css("--livery-red"), blue = css("--vapor-blue");

  var readout = root.querySelector(".readout");
  var verdict = root.querySelector(".verdict");

  function shade(node, d) {
    var a = Math.min(1, Math.abs(d) / LIM);
    node.r.setAttribute("fill", d >= 0 ? red : blue);
    node.r.setAttribute("fill-opacity", (0.12 + 0.88 * a).toFixed(2));
    node.t.textContent = (d >= 0 ? "+" : "−") + Math.abs(d).toFixed(1) + "°";
  }

  function render() {
    var L = LAYOUTS[state.layout];
    zone.setAttribute("points", zonotope(L.B).map(function (p) { return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" "));
    while (genG.firstChild) genG.removeChild(genG.firstChild);
    L.B[0].forEach(function (v, i) {
      el("line", { x1: X(0), y1: Y(0), x2: X(v * LIM), y2: Y(L.B[1][i] * LIM), stroke: silver, "stroke-width": 1, "stroke-opacity": 0.55 }, genG);
    });
    var r = solve(L.B, state.c);
    var c = state.c;
    tgt.setAttribute("transform", "translate(" + X(c[0]).toFixed(1) + " " + Y(c[1]).toFixed(1) + ")");
    tgt.setAttribute("aria-valuetext", "roll " + c[0].toFixed(3) + ", pitch " + c[1].toFixed(2));
    reqLine.setAttribute("x1", X(0)); reqLine.setAttribute("y1", Y(0));
    reqLine.setAttribute("x2", X(c[0])); reqLine.setAttribute("y2", Y(c[1]));
    achDot.setAttribute("cx", X(r.achieved[0])); achDot.setAttribute("cy", Y(r.achieved[1]));
    tgtRing.setAttribute("stroke", r.scale < 0.999 ? red : silver);
    var d = r.delta;
    if (state.layout === "split") { shade(S.fi, d[0]); shade(S.fo, d[0]); shade(S.ro, d[1]); shade(S.ri, d[2]); }
    else { shade(S.fi, d[0]); shade(S.fo, d[0]); shade(S.ri, d[1]); shade(S.ro, d[1]); }
    var cells = L.names.map(function (n, i) {
      if (!n) return "<div><span>Rear inner</span><b>—</b></div>";
      return "<div><span>" + n + "</span><b>" + (d[i] >= 0 ? "+" : "−") + Math.abs(d[i]).toFixed(1) + "°</b></div>";
    });
    readout.innerHTML = cells.join("");
    var pct = r.scale * 100;
    if (r.scale > 0.999) {
      verdict.innerHTML = "Delivers <b>100%</b> of the command: C<sub>l</sub> " + c[0].toFixed(3) + ", C<sub>m</sub> " + c[1].toFixed(2) + ".";
    } else {
      verdict.innerHTML = "<span class=\"bad\">Saturated.</span> A surface hits 25° first, so it delivers only <b>" +
        (pct < 10 ? pct.toFixed(1) : pct.toFixed(0)) + "%</b> of the command: C<sub>l</sub> " + r.achieved[0].toFixed(4) + ", C<sub>m</sub> " + r.achieved[1].toFixed(2) + ".";
    }
  }

  // ---------------------------------------------------------------- input
  function setFromEvent(ev) {
    var pt = sp.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    var p = pt.matrixTransform(sp.getScreenCTM().inverse());
    state.c = [Math.max(-XR, Math.min(XR, invX(p.x))), Math.max(-YR, Math.min(YR, invY(p.y)))];
    clearPresets();
    render();
  }
  var dragging = false;
  sp.addEventListener("pointerdown", function (ev) { dragging = true; sp.setPointerCapture(ev.pointerId); tgt.style.cursor = "grabbing"; setFromEvent(ev); });
  sp.addEventListener("pointermove", function (ev) { if (dragging) setFromEvent(ev); });
  sp.addEventListener("pointerup", function () { dragging = false; tgt.style.cursor = "grab"; });
  sp.addEventListener("pointercancel", function () { dragging = false; });
  sp.style.touchAction = "none";
  tgt.addEventListener("keydown", function (ev) {
    var k = ev.key, dx = 0.005, dy = 0.05;
    if (k === "ArrowLeft") state.c[0] -= dx; else if (k === "ArrowRight") state.c[0] += dx;
    else if (k === "ArrowUp") state.c[1] += dy; else if (k === "ArrowDown") state.c[1] -= dy; else return;
    ev.preventDefault();
    state.c = [Math.max(-XR, Math.min(XR, state.c[0])), Math.max(-YR, Math.min(YR, state.c[1]))];
    clearPresets();
    render();
  });
  var layoutBtns = root.querySelectorAll("[data-layout]");
  var presetBtns = root.querySelectorAll("[data-preset]");
  function clearPresets() { presetBtns.forEach(function (b) { b.setAttribute("aria-pressed", "false"); }); }
  layoutBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      state.layout = b.getAttribute("data-layout");
      layoutBtns.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      render();
    });
  });
  presetBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      state.c = PRESETS[b.getAttribute("data-preset")].slice();
      presetBtns.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      render();
    });
  });
  render();
})();
