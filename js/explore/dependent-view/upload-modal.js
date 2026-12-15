// The visualizer page's "Upload your data" dialog.
(() => {
    const modal = document.querySelector("[data-upload-modal]");
    const openButton = document.querySelector("[data-upload-open]");
    const closeButtons = document.querySelectorAll("[data-upload-close], [data-upload-cancel]");
    const input = document.getElementById("dv-file-upload");
    const dropzone = document.querySelector("[data-upload-dropzone]");
    const fileRow = document.querySelector("[data-upload-file-row]");
    const fileName = document.querySelector("[data-upload-file-name]");
    const removeButton = document.querySelector("[data-upload-remove]");
    if (!modal || !openButton || !input || !dropzone) return;

    const openModal = () => {
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
    };

    const closeModal = () => {
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
        openButton.focus();
    };

    const showFileName = () => {
        const file = input.files && input.files[0];
        if (!file || !fileRow || !fileName) return;
        fileName.textContent = file.name;
        fileRow.hidden = false;
        closeModal();
    };

    openButton.addEventListener("click", openModal);
    closeButtons.forEach(button => button.addEventListener("click", closeModal));
    modal.addEventListener("click", event => {
        if (event.target === modal) closeModal();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && modal.classList.contains("open")) closeModal();
    });

    input.addEventListener("change", showFileName);
    removeButton?.addEventListener("click", () => {
        input.value = "";
        if (fileRow) fileRow.hidden = true;
    });

    ["dragenter", "dragover"].forEach(type => {
        dropzone.addEventListener(type, event => {
            event.preventDefault();
            dropzone.classList.add("is-dragging");
        });
    });

    ["dragleave", "drop"].forEach(type => {
        dropzone.addEventListener(type, event => {
            event.preventDefault();
            dropzone.classList.remove("is-dragging");
        });
    });

    dropzone.addEventListener("drop", event => {
        const file = event.dataTransfer?.files?.[0];
        if (!file) return;
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    });
})();
