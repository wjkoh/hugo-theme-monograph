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

  /* Instant client-side filter for yearly archive (/posts/) */
  var filterBox = document.querySelector('[data-archive-filter="true"]');
  if (filterBox) {
    var filterInput = document.getElementById("archive-filter-input");
    var filterStatus = document.getElementById("archive-filter-status");
    var emptyEl = document.getElementById("archive-empty");
    var groups = Array.prototype.slice.call(document.querySelectorAll(".archive-year-group"));
    var totalPosts = filterStatus ? parseInt(filterStatus.getAttribute("data-total") || "0", 10) : 0;
    var initialStatusText = filterStatus ? filterStatus.textContent : (totalPosts + " posts");

    function normalizeSearch(str) {
      return (str || "")
        .toLowerCase()
        .replace(/[\u2018\u2019\u02bc]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .trim();
    }

    var groupIndex = groups.map(function (group) {
      var items = Array.prototype.slice.call(group.querySelectorAll(".post-card")).map(function (el) {
        return { el: el, hay: normalizeSearch(el.getAttribute("data-search") || "") };
      });
      return { group: group, items: items };
    });

    function runArchiveFilter() {
      if (!filterInput) return;
      var q = normalizeSearch(filterInput.value);
      var tokens = q ? q.split(/\s+/) : [];
      var shown = 0;

      groupIndex.forEach(function (entry) {
        var groupShown = 0;
        entry.items.forEach(function (item) {
          var match = tokens.length === 0 || tokens.every(function (tok) { return item.hay.indexOf(tok) !== -1; });
          item.el.hidden = !match;
          if (match) {
            groupShown++;
            shown++;
          }
        });
        entry.group.hidden = groupShown === 0;
      });

      if (filterStatus) {
        filterStatus.textContent = q
          ? ("Showing " + shown + " of " + totalPosts + " posts")
          : initialStatusText;
      }
      if (emptyEl) emptyEl.hidden = shown > 0;
    }

    if (filterInput) {
      filterInput.addEventListener("input", runArchiveFilter);
      filterInput.addEventListener("search", runArchiveFilter);
      filterInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape") {
          filterInput.value = "";
          runArchiveFilter();
          filterInput.blur();
        }
      });
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          var active = document.activeElement;
          var tag = active ? active.tagName.toLowerCase() : "";
          if (tag !== "input" && tag !== "textarea" && !active?.isContentEditable) {
            ev.preventDefault();
            filterInput.focus();
            filterInput.select();
          }
        }
      });
      if (filterInput.value) runArchiveFilter();
      window.addEventListener("pageshow", function () {
        if (filterInput.value) runArchiveFilter();
      });
    }
  }

  /* Native <dialog> click-to-zoom lightbox for prose images & Mermaid SVGs */
  var lightboxDialog = null;
  var lightboxStage = null;
  var lightboxCaption = null;
  var lightboxTrigger = null;

  function ensureLightbox() {
    if (lightboxDialog) return lightboxDialog;
    lightboxDialog = document.createElement("dialog");
    lightboxDialog.className = "monograph-lightbox";
    lightboxDialog.setAttribute("aria-label", "Enlarged figure");

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lightbox-close";
    closeBtn.setAttribute("aria-label", "Close enlarged view");
    closeBtn.textContent = "× Close";
    closeBtn.addEventListener("click", function () { lightboxDialog.close(); });

    lightboxStage = document.createElement("div");
    lightboxStage.className = "lightbox-stage";

    lightboxCaption = document.createElement("p");
    lightboxCaption.className = "lightbox-caption";

    lightboxDialog.appendChild(closeBtn);
    lightboxDialog.appendChild(lightboxStage);
    lightboxDialog.appendChild(lightboxCaption);

    lightboxDialog.addEventListener("click", function (ev) {
      if (ev.target === lightboxDialog) lightboxDialog.close();
    });
    lightboxDialog.addEventListener("close", function () {
      lightboxStage.innerHTML = "";
      lightboxCaption.textContent = "";
      if (lightboxTrigger && typeof lightboxTrigger.focus === "function") {
        lightboxTrigger.focus();
      }
      lightboxTrigger = null;
    });

    document.body.appendChild(lightboxDialog);
    return lightboxDialog;
  }

  function openLightbox(targetEl, contentNode, captionText) {
    var dlg = ensureLightbox();
    if (typeof dlg.showModal !== "function") return;
    lightboxTrigger = targetEl;
    lightboxStage.innerHTML = "";
    lightboxStage.appendChild(contentNode);
    lightboxCaption.textContent = captionText || "";
    lightboxCaption.hidden = !captionText;
    dlg.showModal();
  }

  function bindZoomableImages() {
    document.querySelectorAll(".prose figure:not(.media-frame) img").forEach(function (img) {
      if (img.closest("a") || img.getAttribute("data-zoomable") === "true") return;
      img.setAttribute("data-zoomable", "true");
      img.setAttribute("tabindex", "0");
      img.setAttribute("role", "button");
      var alt = img.getAttribute("alt") || "figure";
      img.setAttribute("aria-label", "Zoom image: " + alt);

      function triggerZoom() {
        var clone = document.createElement("img");
        clone.src = img.currentSrc || img.src;
        clone.alt = alt;
        var fig = img.closest("figure");
        var cap = fig ? fig.querySelector("figcaption") : null;
        openLightbox(img, clone, cap ? cap.textContent.trim() : alt);
      }

      img.addEventListener("click", triggerZoom);
      img.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          triggerZoom();
        }
      });
    });
  }

  function bindZoomableMermaid() {
    document.querySelectorAll(".prose .mermaid-frame svg").forEach(function (svg) {
      if (svg.getAttribute("data-zoomable") === "true") return;
      svg.setAttribute("data-zoomable", "true");
      svg.setAttribute("tabindex", "0");
      svg.setAttribute("role", "button");
      svg.setAttribute("aria-label", "Zoom Mermaid diagram");

      function triggerZoom() {
        var clone = svg.cloneNode(true);
        clone.removeAttribute("data-zoomable");
        clone.removeAttribute("tabindex");
        clone.removeAttribute("role");
        clone.style.maxWidth = "none";
        clone.style.width = "100%";
        clone.style.height = "auto";
        openLightbox(svg, clone, "Diagram (press Esc to close)");
      }

      svg.addEventListener("click", triggerZoom);
      svg.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          triggerZoom();
        }
      });
    });
  }

  bindZoomableImages();
  bindZoomableMermaid();
  window.addEventListener("monograph:mermaid-rendered", bindZoomableMermaid);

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

  /* Monograph Slides controller (keyboard navigation, Present mode, print PDF) */
  var deck = document.querySelector('[data-slides-deck="true"]');
  if (deck) {
    var slides = Array.prototype.slice.call(deck.querySelectorAll(".slide-frame"));
    var prevBtn = deck.querySelector("[data-slide-prev]");
    var nextBtn = deck.querySelector("[data-slide-next]");
    var counterEl = deck.querySelector("[data-slide-counter]");
    var presentBtn = deck.querySelector("[data-slide-present]");
    var printBtn = deck.querySelector("[data-slide-print]");
    var currentIdx = 0;

    function clampIdx(i) {
      return Math.max(0, Math.min(slides.length - 1, i));
    }

    function updateDeckUI(idx, shouldScroll, updateHash) {
      currentIdx = clampIdx(idx);
      slides.forEach(function (el, i) {
        el.classList.toggle("is-active", i === currentIdx);
      });
      if (counterEl) {
        counterEl.textContent = (currentIdx + 1) + " / " + slides.length;
      }
      if (prevBtn) prevBtn.disabled = currentIdx === 0;
      if (nextBtn) nextBtn.disabled = currentIdx === slides.length - 1;
      if (updateHash !== false) {
        try {
          var targetHash = "#slide-" + (currentIdx + 1);
          if (window.location.hash !== targetHash) {
            window.history.replaceState(null, "", targetHash);
          }
        } catch (_) {}
      }
      if (shouldScroll && !deck.classList.contains("is-presenting") && slides[currentIdx]) {
        slides[currentIdx].scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

    function setPresenting(on) {
      var active = Boolean(on);
      deck.classList.toggle("is-presenting", active);
      if (presentBtn) {
        presentBtn.setAttribute("aria-pressed", active ? "true" : "false");
        presentBtn.textContent = active ? "Exit" : "Present";
      }
      updateDeckUI(currentIdx, false, Boolean(hashMatch));
    }

    var hashMatch = /^#slide-(\d+)$/.exec(window.location.hash || "");
    if (hashMatch) {
      var parsed = parseInt(hashMatch[1], 10);
      if (!isNaN(parsed) && parsed >= 1 && parsed <= slides.length) {
        currentIdx = parsed - 1;
      }
    }
    updateDeckUI(currentIdx, false, Boolean(hashMatch));

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        updateDeckUI(currentIdx - 1, true);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        updateDeckUI(currentIdx + 1, true);
      });
    }
    if (presentBtn) {
      presentBtn.addEventListener("click", function () {
        setPresenting(!deck.classList.contains("is-presenting"));
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }

    if ("IntersectionObserver" in window && slides.length > 0) {
      var observer = new IntersectionObserver(function (entries) {
        if (deck.classList.contains("is-presenting")) return;
        entries.forEach(function (entry) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            var idxAttr = parseInt(entry.target.getAttribute("data-slide-index"), 10);
            if (!isNaN(idxAttr) && idxAttr - 1 !== currentIdx) {
              updateDeckUI(idxAttr - 1, false);
            }
          }
        });
      }, { threshold: [0.55] });
      slides.forEach(function (el) { observer.observe(el); });
    }

    document.addEventListener("keydown", function (ev) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (ev.target && ev.target.isContentEditable)) {
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (ev.key === "ArrowRight" || ev.key === "PageDown" || (ev.key === " " && deck.classList.contains("is-presenting"))) {
        ev.preventDefault();
        updateDeckUI(currentIdx + 1, true);
      } else if (ev.key === "ArrowLeft" || ev.key === "PageUp") {
        ev.preventDefault();
        updateDeckUI(currentIdx - 1, true);
      } else if (ev.key === "Home") {
        ev.preventDefault();
        updateDeckUI(0, true);
      } else if (ev.key === "End") {
        ev.preventDefault();
        updateDeckUI(slides.length - 1, true);
      } else if (ev.key === "p" || ev.key === "P" || ev.key === "f" || ev.key === "F") {
        ev.preventDefault();
        setPresenting(!deck.classList.contains("is-presenting"));
      } else if (ev.key === "Escape" && deck.classList.contains("is-presenting")) {
        ev.preventDefault();
        setPresenting(false);
      }
    });
  }
})();
