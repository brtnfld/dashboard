// The dependents page's guide dialog.
(() => {
  const modal = document.querySelector("[data-guide-modal]");
  const openButton = document.querySelector("[data-guide-open]");
  const closeButton = document.querySelector("[data-guide-close]");
  if (!modal || !openButton || !closeButton) return;

  const closeGuide = () => {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    openButton.focus();
  };

  openButton.addEventListener("click", () => {
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    closeButton.focus();
  });

  closeButton.addEventListener("click", closeGuide);
  modal.addEventListener("click", event => {
    if (event.target === modal) closeGuide();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && modal.classList.contains("open")) closeGuide();
  });
})();
