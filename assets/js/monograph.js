(function () {
  var root = document.documentElement;
  var toggle = document.getElementById("theme-toggle");
  var activePref = readInitialPreference();

  function readInitialPreference() {
    try {
      var q = new URLSearchParams(window.location.search).get("theme");
      if (q === "light" || q === "dark") return q;
      return localStorage.getItem("monograph-theme") || "auto";
    } catch (_) {
      return "auto";
    }
  }

  function applyTheme(pref) {
    activePref = pref;
    if (pref === "light" || pref === "dark") {
      root.setAttribute("data-theme", pref);
    } else {
      root.removeAttribute("data-theme");
    }
    if (toggle) {
      var label = pref === "auto" ? "◐ Auto" : pref === "dark" ? "☾ Dark" : "☀ Light";
      toggle.textContent = label;
      toggle.setAttribute("aria-label", "Color theme: " + pref + " (click to switch)");
    }
  }

  applyTheme(activePref);

  if (toggle) {
    toggle.addEventListener("click", function () {
      var order = ["auto", "light", "dark"];
      var next = order[(order.indexOf(activePref) + 1) % order.length];
      try {
        if (next === "auto") {
          localStorage.removeItem("monograph-theme");
        } else {
          localStorage.setItem("monograph-theme", next);
        }
        var url = new URL(window.location.href);
        if (url.searchParams.has("theme")) {
          url.searchParams.delete("theme");
          window.history.replaceState({}, "", url.toString());
        }
      } catch (_) {}
      applyTheme(next);
      window.dispatchEvent(new CustomEvent("monograph:theme-change", { detail: { theme: next } }));
    });
  }

  document.querySelectorAll(".code-copy-btn").forEach(function (btn) {
    var resetTimer = null;
    btn.addEventListener("click", function () {
      var frame = btn.closest(".code-frame");
      var code = frame ? frame.querySelector("code") : null;
      if (!code || !navigator.clipboard) return;
      navigator.clipboard.writeText(code.innerText).then(function () {
        if (resetTimer) clearTimeout(resetTimer);
        btn.textContent = "Copied";
        resetTimer = setTimeout(function () {
          btn.textContent = "Copy";
          resetTimer = null;
        }, 1600);
      }).catch(function () {
        btn.textContent = "Failed";
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(function () {
          btn.textContent = "Copy";
          resetTimer = null;
        }, 1600);
      });
    });
  });

  /* Synchronized WebVTT subtitles & clickable transcript for <audio> frames */
  document.querySelectorAll('.media-frame[data-audio-subtitles="true"]').forEach(function (frame) {
    var audio = frame.querySelector("audio");
    var stage = frame.querySelector(".audio-subtitle-stage");
    var timeEl = frame.querySelector(".audio-subtitle-time");
    var textEl = frame.querySelector(".audio-subtitle-text");
    var ccBtn = frame.querySelector(".audio-cc-toggle");
    var cueButtons = Array.prototype.slice.call(frame.querySelectorAll(".audio-cue-btn"));
    if (!audio || !stage || !textEl) return;

    function fmtClock(sec) {
      var s = Math.max(0, Math.floor(sec || 0));
      var m = Math.floor(s / 60);
      var r = s % 60;
      return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
    }

    var cues = cueButtons.map(function (btn) {
      return {
        start: parseFloat(btn.getAttribute("data-start")) || 0,
        end: parseFloat(btn.getAttribute("data-end")) || 0,
        time: btn.querySelector(".audio-cue-time") ? btn.querySelector(".audio-cue-time").textContent : "00:00",
        text: btn.querySelector(".audio-cue-text") ? btn.querySelector(".audio-cue-text").textContent : "",
        btn: btn
      };
    });

    function renderCueAt(t) {
      var activeIdx = -1;
      for (var i = 0; i < cues.length; i++) {
        if (t >= cues[i].start && t <= cues[i].end) {
          activeIdx = i;
          break;
        }
      }
      if (activeIdx === -1 && cues.length > 0 && t > 0) {
        for (var j = cues.length - 1; j >= 0; j--) {
          if (t >= cues[j].start) {
            activeIdx = j;
            break;
          }
        }
      }
      cueButtons.forEach(function (btn, idx) {
        var on = idx === activeIdx;
        btn.classList.toggle("is-active", on);
        if (on) btn.setAttribute("aria-current", "true");
        else btn.removeAttribute("aria-current");
      });
      if (activeIdx >= 0) {
        if (timeEl) timeEl.textContent = cues[activeIdx].time;
        textEl.textContent = cues[activeIdx].text;
      } else if (audio.textTracks && audio.textTracks.length > 0) {
        var track = audio.textTracks[0];
        if (track.activeCues && track.activeCues.length > 0) {
          var ac = track.activeCues[0];
          if (timeEl) timeEl.textContent = fmtClock(ac.startTime);
          textEl.textContent = ac.text;
        }
      }
    }

    if (audio.textTracks && audio.textTracks.length > 0) {
      var t0 = audio.textTracks[0];
      t0.mode = "hidden";
      t0.addEventListener("cuechange", function () {
        renderCueAt(audio.currentTime);
      });
    }

    audio.addEventListener("timeupdate", function () {
      renderCueAt(audio.currentTime);
    });
    audio.addEventListener("seeked", function () {
      renderCueAt(audio.currentTime);
    });

    cueButtons.forEach(function (btn, idx) {
      btn.addEventListener("click", function () {
        var target = cues[idx].start + 0.01;
        function seekAndPlay() {
          try { audio.currentTime = target; } catch (_) {}
          renderCueAt(target);
          var p = audio.play();
          if (p && typeof p.catch === "function") p.catch(function () {});
        }
        if (audio.readyState >= 1) {
          seekAndPlay();
        } else {
          renderCueAt(target);
          audio.addEventListener("loadedmetadata", seekAndPlay, { once: true });
          audio.load();
        }
      });
    });

    if (ccBtn) {
      ccBtn.addEventListener("click", function () {
        var nextOn = ccBtn.getAttribute("aria-pressed") !== "true";
        ccBtn.setAttribute("aria-pressed", nextOn ? "true" : "false");
        ccBtn.textContent = nextOn ? "CC On" : "CC Off";
        stage.hidden = !nextOn;
      });
    }
  });

  window.addEventListener("beforeprint", function () {
    document.querySelectorAll(".prose details:not(.toc-box)").forEach(function (el) {
      if (!el.hasAttribute("open")) {
        el.setAttribute("data-was-closed", "true");
        el.setAttribute("open", "");
      }
    });
  });

  window.addEventListener("afterprint", function () {
    document.querySelectorAll(".prose details[data-was-closed]").forEach(function (el) {
      el.removeAttribute("open");
      el.removeAttribute("data-was-closed");
    });
  });
})();
