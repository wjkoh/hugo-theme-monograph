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
