(function () {
  var root = document.documentElement;
  var toggle = document.getElementById("theme-toggle");

  function currentPreference() {
    try {
      var q = new URLSearchParams(window.location.search).get("theme");
      if (q === "light" || q === "dark") return q;
      return localStorage.getItem("monograph-theme") || "auto";
    } catch (_) {
      return "auto";
    }
  }

  function applyTheme(pref) {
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

  applyTheme(currentPreference());

  if (toggle) {
    toggle.addEventListener("click", function () {
      var order = ["auto", "light", "dark"];
      var next = order[(order.indexOf(currentPreference()) + 1) % order.length];
      try {
        if (next === "auto") {
          localStorage.removeItem("monograph-theme");
        } else {
          localStorage.setItem("monograph-theme", next);
        }
      } catch (_) {}
      applyTheme(next);
      window.dispatchEvent(new CustomEvent("monograph:theme-change", { detail: { theme: next } }));
    });
  }

  document.querySelectorAll(".code-copy-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var frame = btn.closest(".code-frame");
      var code = frame ? frame.querySelector("code") : null;
      if (!code || !navigator.clipboard) return;
      navigator.clipboard.writeText(code.innerText).then(function () {
        var orig = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(function () {
          btn.textContent = orig;
        }, 1600);
      });
    });
  });
})();
