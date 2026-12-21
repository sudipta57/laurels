// Laurels collection page: record a video and pick a photo, upload them straight
// to storage, then submit the form. Without this script the form still works.
(() => {
  "use strict";
  const form = document.getElementById("collect");
  if (!form) return;
  const uploadsUrl = form.dataset.uploads;
  const maxSeconds = Number(form.dataset.maxSeconds || 90);
  const $ = (id) => document.getElementById(id);

  let videoBlob = null;
  let photoBlob = null;

  /* ---------- Upload helper ---------- */

  async function upload(kind, blob, contentType, onStatus) {
    onStatus("Preparing upload…");
    const slot = await fetch(uploadsUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, contentType, size: blob.size }),
    });
    const data = await slot.json().catch(() => ({}));
    if (!slot.ok) throw new Error(data.error || "Upload failed");
    onStatus("Uploading…");
    const put = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: blob });
    if (!put.ok) throw new Error("Upload failed. Please try again.");
    return data.key;
  }

  /* ---------- Video recorder ---------- */

  const recorder = $("recorder");
  const canRecord = recorder && navigator.mediaDevices?.getUserMedia && window.MediaRecorder;
  if (canRecord) {
    recorder.hidden = false;
    const preview = $("rec-preview");
    const start = $("rec-start");
    const stop = $("rec-stop");
    const redo = $("rec-redo");
    const status = $("rec-status");
    const keyInput = $("videoKey");
    const types = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
    let stream = null;
    let rec = null;
    let timer = null;

    const stopStream = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };

    start.addEventListener("click", async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: true,
        });
      } catch {
        status.textContent = "We couldn't use your camera. Check your browser's permission, or paste a video link instead.";
        return;
      }
      const chunks = [];
      rec = new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        clearInterval(timer);
        stopStream();
        const base = (rec.mimeType || mimeType || "video/webm").split(";")[0];
        videoBlob = new Blob(chunks, { type: base });
        keyInput.value = "";
        preview.srcObject = null;
        preview.src = URL.createObjectURL(videoBlob);
        preview.muted = false;
        preview.controls = true;
        stop.hidden = true;
        redo.hidden = false;
        status.className = "hint";
        status.textContent = "Video ready ✓ It uploads when you send.";
      };
      preview.hidden = false;
      preview.controls = false;
      preview.muted = true;
      preview.srcObject = stream;
      preview.play().catch(() => {});
      rec.start(1000);
      start.hidden = true;
      redo.hidden = true;
      stop.hidden = false;
      let left = maxSeconds;
      status.className = "rec-live";
      status.textContent = `Recording… ${left}s left`;
      timer = setInterval(() => {
        left -= 1;
        status.textContent = `Recording… ${left}s left`;
        if (left <= 0) rec.state === "recording" && rec.stop();
      }, 1000);
    });

    stop.addEventListener("click", () => rec?.state === "recording" && rec.stop());
    redo.addEventListener("click", () => {
      videoBlob = null;
      keyInput.value = "";
      start.click();
    });
  }

  /* ---------- Photo ---------- */

  const photoField = $("photo-field");
  if (photoField && window.createImageBitmap) {
    photoField.hidden = false;
    $("photo").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      photoBlob = null;
      $("photoKey").value = "";
      if (!file) return;
      try {
        // Shrink to a 256px square-ish JPEG: small, fast and private (drops photo metadata).
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        photoBlob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.85));
        $("photo-status").textContent = "Photo ready ✓";
      } catch {
        $("photo-status").textContent = "That image couldn't be read. Try a JPEG or PNG.";
      }
    });
  }

  /* ---------- Submit: upload first ---------- */

  let submitting = false;
  form.addEventListener("submit", async (e) => {
    if (submitting) return;
    const needVideo = videoBlob && !$("videoKey")?.value;
    const needPhoto = photoBlob && !$("photoKey")?.value;
    if (!needVideo && !needPhoto) return;
    e.preventDefault();
    const button = $("send");
    button.disabled = true;
    try {
      if (needVideo) {
        $("videoKey").value = await upload("video", videoBlob, videoBlob.type, (t) => ($("rec-status").textContent = t));
        $("rec-status").textContent = "Video uploaded ✓";
      }
      if (needPhoto) {
        $("photoKey").value = await upload("photo", photoBlob, "image/jpeg", (t) => ($("photo-status").textContent = t));
        $("photo-status").textContent = "Photo uploaded ✓";
      }
      submitting = true;
      // Native submit: a field named "submit" would otherwise shadow form.submit.
      HTMLFormElement.prototype.submit.call(form);
    } catch (err) {
      button.disabled = false;
      alert(err.message || "Upload failed. Please try again.");
    }
  });
})();
