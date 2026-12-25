// Choosing photos in a form: shrink, preview, remove and upload.
// Used by the "add a place" form and the "tell us more" form.
(function () {
  "use strict";
  const MAX_PHOTOS = 4;
  const MAX_SIDE = 1600;          // photos are shrunk to at most 1600px on the long side
  const JPEG_QUALITY = 0.82;

  // Each photo is redrawn into a new, smaller JPEG. This also removes hidden
  // information stored in the original file, such as the GPS location it was taken at.
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", JPEG_QUALITY));
  }

  /** input: the file input; box: where previews go; showError(text): shows or clears the form's error. */
  function picker(input, box, showError) {
    let photos = [];              // [{blob, url, path}]; path is set once uploaded
    let round = 0;                // goes up on reset, so photos still being prepared are dropped
    let preparing = 0;            // batches still being shrunk; the forms wait for them before sending

    input.addEventListener("change", async e => {
      const files = [...e.target.files], mine = round;
      e.target.value = "";
      if (!files.length) return;
      showError("");
      preparing++;
      let problem = "";
      for (const f of files) {
        if (photos.length >= MAX_PHOTOS) { problem = "אפשר להוסיף עד " + MAX_PHOTOS + " תמונות."; break; }
        try {
          const blob = await shrink(f);
          if (mine !== round) return;
          if (photos.length < MAX_PHOTOS) photos.push({ blob, url: URL.createObjectURL(blob), path: null });
        } catch (err) {
          console.warn(err);
          if (mine !== round) return;
          // also reached for files the browser can't read, such as iPhone HEIC photos on Windows
          problem = "לא הצלחנו לפתוח את התמונה " + f.name + ". נסו תמונה בפורמט JPG או PNG.";
        }
      }
      preparing--;
      showError(problem);
      draw();
    });

    function draw() {
      box.replaceChildren(...photos.map((p, i) => {
        const img = document.createElement("img");
        img.src = p.url;
        img.alt = "תמונה " + (i + 1);
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "preview-remove";
        rm.textContent = "✕";
        rm.setAttribute("aria-label", "הסרת תמונה " + (i + 1));
        rm.addEventListener("click", () => {
          URL.revokeObjectURL(p.url);
          photos = photos.filter(o => o !== p);
          draw();
        });
        const wrap = document.createElement("div");
        wrap.className = "preview";
        wrap.append(img, rm);
        return wrap;
      }));
    }

    return {
      count: () => photos.length,
      busy: () => preparing > 0,
      reset() {
        round++;
        preparing = 0;
        photos.forEach(p => URL.revokeObjectURL(p.url));
        photos = [];
        draw();
      },
      /** Uploads whatever isn't uploaded yet (so trying again is safe). Returns the storage paths. */
      async upload() {
        const list = photos.slice();
        for (const p of list) if (!p.path) p.path = await window.MDB.uploadPhoto(p.blob);
        return list.map(p => p.path);
      }
    };
  }

  window.MPhotos = { picker };
})();
