// Tabs on the project metrics getting-started page.
(function () {
  document.querySelectorAll('.gs-tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var tabId = btn.dataset.tab;
      document.querySelectorAll('.gs-tab-btn').forEach(function (b) {
        b.classList.remove('gs-tab-btn--active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.gs-tab-panel').forEach(function (p) {
        p.classList.add('gs-tab-panel--hidden');
      });
      btn.classList.add('gs-tab-btn--active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById(tabId).classList.remove('gs-tab-panel--hidden');
    });
  });
}());
