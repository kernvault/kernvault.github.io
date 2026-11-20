/* Kernvault: shared behaviour. Videos play only while on screen, never when the viewer asks for reduced motion
   or less data; every video gets a visible pause/play control. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var saveData = navigator.connection && navigator.connection.saveData;
  var vids = Array.prototype.slice.call(document.querySelectorAll("video.autoplay"));

  vids.forEach(function (v) {
    var box = v.parentElement;
    var btn = box && box.querySelector(".video-ctl");
    var userPaused = false;
    var auto = !(reduce || saveData);
    function label() { if (btn) btn.textContent = v.paused ? "Play" : "Pause"; }
    if (btn) {
      btn.hidden = false;
      btn.addEventListener("click", function () {
        if (v.paused) { userPaused = false; v.preload = "auto"; v.play().catch(function () {}); }
        else { userPaused = true; v.pause(); }
        label();
      });
      v.addEventListener("play", label);
      v.addEventListener("pause", label);
      label();
    }
    if (!("IntersectionObserver" in window)) { if (auto) { v.preload = "auto"; v.play().catch(function () {}); } return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          if (v.preload !== "auto") v.preload = "auto";
          if (auto && !userPaused) v.play().catch(function () {});
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { rootMargin: "120px 0px", threshold: 0.2 });
    io.observe(v);
  });

  // hero video on the home page starts immediately (it is the first thing on screen)
  var hero = document.querySelector("video.hero-video");
  if (hero && !(reduce || saveData)) { hero.play().catch(function () {}); }

  // chapter index: a quiet list of the story's chapters on wide screens, marking the one being read
  var chapters = Array.prototype.slice.call(document.querySelectorAll("section.chapter[id]"));
  if (chapters.length > 2 && "IntersectionObserver" in window) {
    var nav = document.createElement("nav");
    nav.className = "chapter-nav";
    nav.setAttribute("aria-label", "Chapters");
    var links = chapters.map(function (sec) {
      var no = sec.querySelector(".rail .no");
      var h = sec.querySelector("h2");
      var a = document.createElement("a");
      a.href = "#" + sec.id;
      a.innerHTML = "<span class=\"n\">" + (no ? no.textContent : "") + "</span><span class=\"t\">" + (h ? h.textContent : sec.id) + "</span>";
      nav.appendChild(a);
      return a;
    });
    document.body.appendChild(nav);
    var seen = {};
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting ? e.intersectionRatio : 0; });
      var best = null, bestR = 0;
      chapters.forEach(function (sec) { if ((seen[sec.id] || 0) > bestR) { bestR = seen[sec.id]; best = sec.id; } });
      links.forEach(function (a) { a.classList.toggle("on", best !== null && a.getAttribute("href") === "#" + best); });
      nav.classList.toggle("show", best !== null);
    }, { threshold: [0, 0.1, 0.25, 0.5, 0.75] });
    chapters.forEach(function (sec) { cio.observe(sec); });
  }
})();
