import { MAX_VIDEO_SECONDS, type FormSettings } from "@laurels/shared";
import { Layout } from "./layout.tsx";

export type FormValues = Partial<Record<string, string>>;
export type FormErrors = Partial<Record<string, string>>;

export function CollectPage(props: {
  name: string;
  slug: string;
  form: FormSettings;
  accent: string;
  values?: FormValues;
  errors?: FormErrors;
  uploads?: { photo: boolean; video: boolean };
}) {
  const uploads = props.uploads ?? { photo: false, video: false };
  const v = props.values ?? {};
  const e = props.errors ?? {};
  const hasErrors = Object.keys(e).length > 0;
  const err = (k: string) => (e[k] ? <div class="error" id={`${k}-error`}>{e[k]}</div> : null);

  return (
    <Layout title={`${props.form.heading} · ${props.name}`} accent={props.accent} noindex>
      <main class="page narrow">
        <h1>{props.form.heading}</h1>
        <p class="lead">
          for <strong>{props.name}</strong>. {props.form.prompt}
        </p>
        <form
          class="card"
          id="collect"
          method="post"
          action={`/c/${props.slug}`}
          novalidate
          data-uploads={`/c/${props.slug}/uploads`}
          data-max-seconds={String(MAX_VIDEO_SECONDS)}
        >
          {hasErrors && <div class="alert" role="alert">Please check the highlighted fields.</div>}

          {props.form.askRating && (
            <div class="field">
              <label id="rating-label">Rating <span class="hint">(optional)</span></label>
              <div class="stars" role="radiogroup" aria-labelledby="rating-label">
                {[5, 4, 3, 2, 1].map((n) => (
                  <>
                    <input type="radio" id={`r${n}`} name="rating" value={String(n)} checked={v.rating === String(n)} />
                    <label for={`r${n}`} title={`${n} star${n > 1 ? "s" : ""}`} aria-label={`${n} star${n > 1 ? "s" : ""}`}>★</label>
                  </>
                ))}
              </div>
            </div>
          )}

          <div class="field">
            <label for="text">Your testimonial</label>
            <textarea id="text" name="text" required maxlength={2000} aria-describedby="text-error">{v.text ?? ""}</textarea>
            {err("text")}
          </div>

          {uploads.video && (
            <div class="field recorder" id="recorder" hidden>
              <label>Video <span class="hint">(optional, up to {MAX_VIDEO_SECONDS} seconds)</span></label>
              <video id="rec-preview" playsinline muted hidden></video>
              <div class="rec-controls">
                <button type="button" class="btn secondary" id="rec-start">● Record a video</button>
                <button type="button" class="btn secondary" id="rec-stop" hidden>■ Stop</button>
                <button type="button" class="btn secondary" id="rec-redo" hidden>Record again</button>
                <span class="hint" id="rec-status" aria-live="polite">
                  {v.videoKey ? "Video attached ✓" : ""}
                </span>
              </div>
              <input type="hidden" name="videoKey" id="videoKey" value={v.videoKey ?? ""} />
            </div>
          )}

          {props.form.askVideo && (
            <div class="field">
              <label for="videoUrl">{uploads.video ? "Or paste a video link" : "Video link"} <span class="hint">(optional, YouTube or Loom)</span></label>
              <input type="url" id="videoUrl" name="videoUrl" value={v.videoUrl ?? ""} placeholder="https://www.loom.com/share/…" />
              {err("videoUrl")}
            </div>
          )}

          <div class="row">
            <div class="field">
              <label for="authorName">Your name</label>
              <input type="text" id="authorName" name="authorName" required maxlength={80} value={v.authorName ?? ""} autocomplete="name" />
              {err("authorName")}
            </div>
            <div class="field">
              <label for="authorEmail">Email <span class="hint">(private)</span></label>
              <input type="email" id="authorEmail" name="authorEmail" maxlength={200} value={v.authorEmail ?? ""} autocomplete="email" />
              {err("authorEmail")}
            </div>
          </div>
          {uploads.photo && (
            <div class="field" id="photo-field" hidden>
              <label for="photo">Your photo <span class="hint">(optional)</span></label>
              <input type="file" id="photo" accept="image/jpeg,image/png,image/webp" />
              <span class="hint" id="photo-status" aria-live="polite">{v.photoKey ? "Photo attached ✓" : ""}</span>
              <input type="hidden" name="photoKey" id="photoKey" value={v.photoKey ?? ""} />
            </div>
          )}

          <div class="row">
            <div class="field">
              <label for="authorRole">Role <span class="hint">(optional)</span></label>
              <input type="text" id="authorRole" name="authorRole" maxlength={80} value={v.authorRole ?? ""} placeholder="Founder" />
            </div>
            <div class="field">
              <label for="authorCompany">Company <span class="hint">(optional)</span></label>
              <input type="text" id="authorCompany" name="authorCompany" maxlength={80} value={v.authorCompany ?? ""} autocomplete="organization" />
            </div>
          </div>

          <div class="hp" aria-hidden="true">
            <label for="website">Leave this empty</label>
            <input type="text" id="website" name="website" tabindex={-1} autocomplete="off" />
          </div>

          <div class="field">
            <label class="check">
              <input type="checkbox" name="consent" value="true" checked={v.consent === "true"} />
              <span>{props.name} may share my testimonial, name, role and company publicly. My email stays private.</span>
            </label>
            {err("consent")}
          </div>

          <button class="btn" type="submit" id="submit">Send testimonial</button>
        </form>
        {(uploads.photo || uploads.video) && <script src="/assets/collect.js" defer></script>}
        <p class="foot">Powered by <a href="https://laurels.dev" rel="noopener">Laurels</a></p>
      </main>
    </Layout>
  );
}

export function ThanksPage(props: { name: string; slug: string; message: string; accent: string }) {
  return (
    <Layout title={`Thank you · ${props.name}`} accent={props.accent} noindex>
      <main class="page narrow" style="text-align:center;padding-top:96px">
        <div style="font-size:48px" aria-hidden="true">🌿</div>
        <h1>{props.message}</h1>
        <p class="lead">{props.name} will review it soon.</p>
        <p><a href={`/w/${props.slug}`}>See what others said</a></p>
      </main>
    </Layout>
  );
}

export function NotFoundPage() {
  return (
    <Layout title="Not found · Laurels" noindex>
      <main class="page narrow" style="text-align:center;padding-top:96px">
        <h1>Nothing here</h1>
        <p class="lead">This link doesn't exist, or it was removed.</p>
      </main>
    </Layout>
  );
}
