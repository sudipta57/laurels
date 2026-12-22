// Laurels collection page: one step at a time, video recording and photo
// picking with direct uploads to storage. Without this script every step shows
// at once and the form still works.
(() => {
  "use strict";
  const form = document.getElementById("collect");
  if (!form) return;
  const uploadsUrl = form.dataset.uploads;
  const maxSeconds = Number(form.dataset.maxSeconds || 90);
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let videoBlob = null;
  let photoBlob = null;

  /* ---------- Steps ---------- */

  const all = [...form.querySelectorAll(".step")];
  const count = $("step-count");
  const bar = $("progress");
  const privateBelow = Number(form.dataset.privateBelow || 0);
  let current = all[0];

  /** The steps this person will see: a low rating leads to private feedback instead of the testimonial. */
  function path() {
    const rating = Number(form.querySelector('input[name="rating"]:checked')?.value || 0);
    const low = privateBelow && rating && rating <= privateBelow;
    if (!low) return all.filter((s) => !s.hasAttribute("data-private"));
    const upToRating = all.slice(0, all.findIndex((s) => s.dataset.step === "rating") + 1);
    return [...upToRating, ...all.filter((s) => s.hasAttribute("data-private"))];
  }

  function show(step, focus) {
    const steps = path();
    current = steps.includes(step) ? step : steps[0];
    const i = steps.indexOf(current);
    all.forEach((s) => s.classList.toggle("current", s === current));
    current.querySelectorAll("[data-back]").forEach((b) => (b.hidden = i === 0));
    if (count) count.textContent = `Step ${i + 1} of ${steps.length}`;
    if (bar) bar.firstElementChild.style.width = `${((i + 1) / steps.length) * 100}%`;
    if (focus) {
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      current.querySelector("h1,h2")?.focus({ preventScroll: true });
    }
  }

  const move = (by) => {
    const steps = path();
    show(steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(current) + by))], true);
  };
  const isLast = () => {
    const steps = path();
    return steps.indexOf(current) === steps.length - 1;
  };

  /** Checks the required fields of the current step; shows the browser's message on the first bad one. */
  function stepValid() {
    const needed = [...current.querySelectorAll("input[required],textarea[required]")];
    if (current.hasAttribute("data-private")) needed.push($("feedback"));
    for (const el of needed) {
      if (!el.value.trim()) {
        el.setCustomValidity(el.tagName === "TEXTAREA" ? "Please write a few words." : "Please fill this in.");
        el.reportValidity();
        el.addEventListener("input", () => el.setCustomValidity(""), { once: true });
        return false;
      }
    }
    // The permission to share: the server would refuse without it, after a full page reload.
    const box = current.querySelector('input[type="checkbox"][name="consent"]');
    if (box && !box.checked) return nudge(box, "Please tick this box so they can share your words.", box);
    const choice = current.querySelector('input[type="radio"][name="share"]');
    if (choice && !current.querySelector('input[name="share"]:checked')) return nudge(choice, "Please choose one.", choice.closest("fieldset"));
    return true;
  }

  /** Shows the browser's message on `el` until `watch` changes. */
  function nudge(el, message, watch) {
    el.setCustomValidity(message);
    el.reportValidity();
    watch.addEventListener("change", () => el.setCustomValidity(""), { once: true });
    return false;
  }

  if (all.length > 1) {
    form.classList.add("stepped");
    count && (count.hidden = false);
    bar && (bar.hidden = false);
    form.querySelectorAll(".step-nav[hidden]").forEach((el) => (el.hidden = false));
    form.addEventListener("click", (e) => {
      const t = e.target.closest("[data-next],[data-back]");
      if (!t) return;
      if (t.hasAttribute("data-back")) return move(-1);
      if (stepValid()) move(1);
    });
    // Enter in a field moves on instead of sending early.
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !isLast() && e.target.tagName === "INPUT" && e.target.type !== "radio") {
        e.preventDefault();
        if (stepValid()) move(1);
      }
    });
    // Picking a rating moves on by itself.
    form.querySelectorAll('input[name="rating"]').forEach((r) =>
      r.addEventListener("change", () => setTimeout(() => current.dataset.step === "rating" && move(1), reduceMotion ? 0 : 280)),
    );
    // After a server-side error, open the first step that has one.
    show(path().find((s) => s.querySelector(".error")) ?? path()[0], false);
  }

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
    const modes = $("modes");
    const textLabel = $("text-label");
    const setMode = (mode) => {
      recorder.hidden = mode !== "video";
      modes?.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      if (textLabel) textLabel.textContent = mode === "video" ? "A line or two to go with your video" : "Your testimonial";
    };
    if (modes) {
      modes.hidden = false;
      modes.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-mode]");
        if (b) setMode(b.dataset.mode);
      });
    }
    setMode(modes && !$("videoKey").value ? "write" : "video");

    const preview = $("rec-preview");
    const empty = $("rec-empty");
    const badge = $("rec-badge");
    const start = $("rec-start");
    const stop = $("rec-stop");
    const redo = $("rec-redo");
    const status = $("rec-status");
    const keyInput = $("videoKey");
    const types = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
    const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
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
        badge.hidden = true;
        stop.hidden = true;
        redo.hidden = false;
        status.className = "hint done";
        status.textContent = "Video ready. It uploads when you send.";
      };
      empty.hidden = true;
      preview.hidden = false;
      preview.controls = false;
      preview.muted = true;
      preview.srcObject = stream;
      preview.play().catch(() => {});
      rec.start(1000);
      start.hidden = true;
      redo.hidden = true;
      stop.hidden = false;
      let used = 0;
      badge.hidden = false;
      badge.textContent = `${clock(0)} / ${clock(maxSeconds)}`;
      status.className = "rec-live";
      status.textContent = "Recording…";
      timer = setInterval(() => {
        used += 1;
        badge.textContent = `${clock(used)} / ${clock(maxSeconds)}`;
        if (used >= maxSeconds) rec.state === "recording" && rec.stop();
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
        // Shrink to a 256px JPEG: small, fast and private (drops photo metadata).
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        photoBlob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.85));
        const img = new Image();
        img.alt = "";
        img.src = URL.createObjectURL(photoBlob);
        $("photo-preview").replaceChildren(img);
        $("photo-status").className = "hint done";
        $("photo-status").textContent = "Photo ready";
      } catch {
        $("photo-status").className = "hint";
        $("photo-status").textContent = "That image couldn't be read. Try a JPEG or PNG.";
      }
    });
  }

  /* ---------- Submit: upload first ---------- */

  /** A status line under the recorder or photo; `done` adds a tick. */
  const say = (id, text, done = false) => {
    $(id).className = done ? "hint done" : "hint";
    $(id).textContent = text;
  };

  let submitting = false;
  form.addEventListener("submit", async (e) => {
    if (submitting) return;
    if (all.length > 1 && (!isLast() || !stepValid())) {
      e.preventDefault();
      if (!isLast() && stepValid()) move(1);
      return;
    }
    if (current.hasAttribute("data-private")) return; // private feedback has no uploads
    const needVideo = videoBlob && !$("videoKey")?.value;
    const needPhoto = photoBlob && !$("photoKey")?.value;
    if (!needVideo && !needPhoto) return;
    e.preventDefault();
    const button = $("send");
    button.disabled = true;
    try {
      if (needVideo) {
        $("videoKey").value = await upload("video", videoBlob, videoBlob.type, (t) => say("rec-status", t));
        say("rec-status", "Video uploaded", true);
      }
      if (needPhoto) {
        $("photoKey").value = await upload("photo", photoBlob, "image/jpeg", (t) => say("photo-status", t));
        say("photo-status", "Photo uploaded", true);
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
