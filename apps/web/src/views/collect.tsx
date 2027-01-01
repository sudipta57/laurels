import { LAURELS_HOME, MAX_VIDEO_SECONDS, iconCssUrl, iconSvg, logoSvg, type FormSettings } from "@laurels/shared";
import { raw } from "hono/html";
import { Layout } from "./layout.tsx";

export type FormValues = Partial<Record<string, string>>;
export type FormErrors = Partial<Record<string, string>>;

/** A tick before "Photo ready" and the like. */
const CHECK = iconCssUrl("check", { strokeWidth: 2.5 });

const COLLECT_CSS = `
.collect{max-width:560px;margin:0 auto;padding:28px 20px 48px;min-height:100vh;display:flex;flex-direction:column}
.c-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
.c-proj{display:flex;align-items:center;gap:10px;font-weight:600;min-width:0}
.c-proj span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.c-mark{width:40px;height:40px;flex:none;border-radius:12px;background:var(--accent);color:var(--accent-ink);display:flex;align-items:center;justify-content:center;font-family:var(--display);font-weight:800;font-size:1.15rem}
.c-count{font-size:.85rem;color:var(--muted);white-space:nowrap}
.progress{height:6px;border-radius:99px;background:var(--line);overflow:hidden;margin-bottom:32px}
.progress span{display:block;height:100%;width:0;border-radius:99px;background:var(--accent);transition:width .3s ease}
.step{display:flex;flex-direction:column;gap:4px;margin-bottom:40px}
.reward-note{margin:0 0 24px;padding:12px 16px;border-radius:14px;background:var(--coral-soft);color:var(--text);font-size:.95rem}
.stepped .step{margin-bottom:0}
.stepped .step:not(.current){display:none}
.step h1,.step h2{font-size:clamp(1.8rem,6vw,2.4rem);font-weight:800;letter-spacing:-.03em;margin:0 0 8px;outline:none}
.step .lead{margin:0 0 22px}
.step-nav{display:flex;gap:10px;margin-top:12px;align-items:center}
.step-nav .grow{flex:1}
.back{width:52px;height:52px;flex:none;display:inline-flex;align-items:center;justify-content:center;padding:0;border-radius:50%;border:1.5px solid var(--line-control);background:transparent;color:var(--text);cursor:pointer}
.back:hover{background:rgba(16,22,20,.05)}
.modes{display:flex;background:var(--line);border-radius:999px;padding:4px;margin:0 0 18px}
.modes button{flex:1;min-height:44px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;background:transparent;color:var(--text);font:inherit;font-weight:600;cursor:pointer}
.modes button[aria-pressed=true]{background:var(--text);color:#fff}
.recorder{margin:0 0 18px}
.rec-stage{position:relative;border-radius:24px;background:var(--text);overflow:hidden;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center}
.rec-stage video{width:100%;height:100%;object-fit:cover;background:var(--text)}
.rec-empty{color:#C9CFCC;text-align:center;padding:24px;font-size:.95rem}
.rec-badge{position:absolute;top:14px;left:14px;display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:99px;background:var(--coral);color:var(--text);font-size:.85rem;font-weight:700}
.rec-badge::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;animation:rec-blink 1s steps(2,start) infinite}
@keyframes rec-blink{to{visibility:hidden}}
@media (prefers-reduced-motion:reduce){.rec-badge::before{animation:none}}
.rec-dot{width:12px;height:12px;border-radius:50%;background:var(--coral);flex:none}
.hint.done{display:inline-flex;align-items:center;gap:6px}
.hint.done::before{content:"";flex:none;width:16px;height:16px;background:currentColor;-webkit-mask:${CHECK} center/contain no-repeat;mask:${CHECK} center/contain no-repeat}
.rec-controls{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.rec-live{color:var(--danger);font-weight:600}
.tips{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:14px 16px;font-size:.9rem;color:var(--body);margin:0 0 18px}
.tips b{color:var(--accent)}
.photo-pick{display:flex;align-items:center;gap:14px}
.photo-pick .avatar{width:56px;height:56px;border-radius:50%;background:var(--line);display:flex;align-items:center;justify-content:center;color:var(--muted);flex:none;overflow:hidden}
.photo-pick .avatar img{width:100%;height:100%;object-fit:cover}
.photo-pick input[type=file]{position:absolute;opacity:0;width:1px;height:1px}
.photo-pick label.btn{margin:0;min-height:44px;padding:0 18px;font-weight:600}
.consent{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:14px 16px}
.consent.choice{display:flex;flex-direction:column;gap:10px;margin:0 0 18px}
.consent legend{font-weight:600;padding:0 4px}
.c-foot{margin-top:auto;padding-top:32px;text-align:center;font-size:.8rem;color:var(--muted)}
.c-foot a{color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
.c-foot a:hover{color:var(--text)}
`;

function ProjectMark(props: { name: string }) {
  const letter = props.name.trim().charAt(0).toUpperCase() || "•";
  return (
    <div class="c-proj">
      <span class="c-mark" aria-hidden="true">{letter}</span>
      <span>{props.name}</span>
    </div>
  );
}

function PoweredBy() {
  return (
    <p class="c-foot">
      <a href={LAURELS_HOME} rel="noopener">
        {raw(logoSvg({ size: 16 }))} Collect testimonials with Laurels
      </a>
    </p>
  );
}

function Nav(props: { back: boolean; next?: string }) {
  return (
    <div class="step-nav" hidden>
      {props.back && <button type="button" class="back" data-back aria-label="Back">{raw(iconSvg("arrowLeft", { size: "22px" }))}</button>}
      <button type="button" class="btn big grow" data-next>{props.next ?? "Continue"}</button>
    </div>
  );
}

export function CollectPage(props: {
  name: string;
  slug: string;
  /** Set for an extra form at /c/<slug>/<formSlug>. */
  formSlug?: string | null;
  form: FormSettings;
  accent: string;
  values?: FormValues;
  errors?: FormErrors;
  uploads?: { photo: boolean; video: boolean };
}) {
  const f = props.form;
  const uploads = props.uploads ?? { photo: false, video: false };
  const v = props.values ?? {};
  const e = props.errors ?? {};
  const hasErrors = Object.keys(e).length > 0;
  const err = (k: string) => (e[k] ? <div class="error" id={`${k}-error`}>{e[k]}</div> : null);
  const feedbackStep = f.askRating && f.privateFeedback.enabled;
  // The first visible heading is the page's h1; later ones are h2.
  let first = true;
  const H = (props2: { id: string; children: any }) => {
    const h = first ? <h1 id={props2.id} tabindex={-1}>{props2.children}</h1> : <h2 id={props2.id} tabindex={-1}>{props2.children}</h2>;
    first = false;
    return h;
  };
  let index = 0;
  const back = () => index++ > 0;

  return (
    <Layout title={`${f.heading} · ${props.name}`} accent={props.accent} extraCss={COLLECT_CSS} noindex>
      <main class="collect">
        <div class="c-head">
          <ProjectMark name={props.name} />
          <span class="c-count" id="step-count" aria-live="polite" hidden></span>
        </div>
        <div class="progress" id="progress" hidden>
          <span></span>
        </div>

        <form
          id="collect"
          method="post"
          action={props.formSlug ? `/c/${props.slug}/${props.formSlug}` : `/c/${props.slug}`}
          novalidate
          data-uploads={`/c/${props.slug}/uploads`}
          data-max-seconds={String(MAX_VIDEO_SECONDS)}
          data-private-below={feedbackStep ? String(f.privateFeedback.below) : ""}
        >
          {hasErrors && <div class="alert" role="alert">Please check the highlighted fields.</div>}
          {f.reward.enabled && (
            <p class="reward-note">
              <strong>Everyone who answers gets a thank-you:</strong> {f.reward.message}
              {f.reward.delivery === "email" ? " Leave your email address to get it." : ""}
            </p>
          )}

          {f.welcome.enabled && (
            <section class="step" data-step="welcome" aria-labelledby="sw-title">
              <H id="sw-title">{f.welcome.title}</H>
              <p class="lead" style="white-space:pre-line">{f.welcome.message}</p>
              <Nav back={back()} next="Let's go" />
            </section>
          )}

          {f.askRating && (
            <section class="step" data-step="rating" aria-labelledby="s1-title">
              <H id="s1-title">How was your experience with {props.name}?</H>
              <p class="lead">On a scale of 1 to 5.</p>
              <div class="field">
                <div class="stars" role="radiogroup" aria-labelledby="s1-title">
                  {[5, 4, 3, 2, 1].map((r) => (
                    <>
                      <input type="radio" id={`r${r}`} name="rating" value={String(r)} checked={v.rating === String(r)} />
                      <label for={`r${r}`} title={`${r} star${r > 1 ? "s" : ""}`} aria-label={`${r} star${r > 1 ? "s" : ""}`}>{raw(iconSvg("star", { filled: true, strokeWidth: 1.5 }))}</label>
                    </>
                  ))}
                </div>
              </div>
              <Nav back={back()} />
            </section>
          )}

          {feedbackStep && (
            <section class="step" data-step="feedback" data-private aria-labelledby="sf-title">
              <h2 id="sf-title" tabindex={-1}>{f.privateFeedback.title}</h2>
              <p class="lead">{f.privateFeedback.message}</p>
              <div class="field">
                <label for="feedback">Your feedback</label>
                <textarea id="feedback" name="feedback" maxlength={2000} aria-describedby="feedback-error">{v.feedback ?? ""}</textarea>
                {err("feedback")}
              </div>
              <div class="row">
                <div class="field">
                  <label for="fbName">Name <span class="hint">(optional)</span></label>
                  <input type="text" id="fbName" name="fbName" maxlength={80} value={v.fbName ?? ""} autocomplete="name" />
                </div>
                <div class="field">
                  <label for="fbEmail">Email <span class="hint">(if you'd like a reply)</span></label>
                  <input type="email" id="fbEmail" name="fbEmail" maxlength={200} value={v.fbEmail ?? ""} autocomplete="email" aria-describedby="fbEmail-error" />
                  {err("fbEmail")}
                </div>
              </div>
              <div class="step-nav">
                <button type="button" class="back" data-back aria-label="Back" hidden>{raw(iconSvg("arrowLeft", { size: "22px" }))}</button>
                <button class="btn big grow" type="submit" name="mode" value="feedback" id="send-feedback">Send privately</button>
              </div>
            </section>
          )}

          <section class="step" data-step="story" aria-labelledby="s2-title">
            <H id="s2-title">{f.heading}</H>
            <p class="lead">{f.prompt}</p>

            {uploads.video && (
              <div class="modes" id="modes" role="group" aria-label="How do you want to answer?" hidden>
                <button type="button" aria-pressed="true" data-mode="write">Write it</button>
                <button type="button" aria-pressed="false" data-mode="video">{raw(iconSvg("video", { size: "18px" }))}Record a video</button>
              </div>
            )}

            {uploads.video && (
              <div class="recorder" id="recorder" hidden>
                <div class="rec-stage">
                  <video id="rec-preview" playsinline muted hidden></video>
                  <p class="rec-empty" id="rec-empty">Up to {MAX_VIDEO_SECONDS} seconds. Your camera turns on when you press record.</p>
                  <span class="rec-badge" id="rec-badge" hidden></span>
                </div>
                <div class="rec-controls">
                  <button type="button" class="btn" id="rec-start"><span class="rec-dot" aria-hidden="true"></span>Start recording</button>
                  <button type="button" class="btn coral" id="rec-stop" hidden>{raw(iconSvg("stop", { filled: true, size: "14px" }))}Stop</button>
                  <button type="button" class="btn outline" id="rec-redo" hidden>Record again</button>
                  <span class={`hint${v.videoKey ? " done" : ""}`} id="rec-status" aria-live="polite">{v.videoKey ? "Video attached" : ""}</span>
                </div>
                <input type="hidden" name="videoKey" id="videoKey" value={v.videoKey ?? ""} />
              </div>
            )}

            <div class="field">
              <label for="text" id="text-label">Your testimonial</label>
              <textarea id="text" name="text" required maxlength={2000} aria-describedby="text-error" placeholder="What was it like before? What changed?">{v.text ?? ""}</textarea>
              {err("text")}
            </div>
            {f.tip && <p class="tips"><b>Tip:</b> {f.tip}</p>}

            {f.askVideo && (
              <div class="field" id="link-field">
                <label for="videoUrl">{uploads.video ? "Or paste a video link" : "Video link"} <span class="hint">(optional, YouTube or Loom)</span></label>
                <input type="url" id="videoUrl" name="videoUrl" value={v.videoUrl ?? ""} placeholder="https://www.loom.com/share/…" />
                {err("videoUrl")}
              </div>
            )}

            <Nav back={back()} />
          </section>

          {f.questions.map((q, i) => (
            <section class="step" data-step={`q-${q.id}`} aria-labelledby={`sq-${q.id}`}>
              <h2 id={`sq-${q.id}`} tabindex={-1}>{q.prompt}</h2>
              <p class="lead">{q.required ? `Question ${i + 2}` : `Question ${i + 2} · optional, skip it if you like`}</p>
              <div class="field">
                <label for={`q_${q.id}`} class="sr">{q.prompt}</label>
                <textarea id={`q_${q.id}`} name={`q_${q.id}`} required={q.required} maxlength={1000} aria-describedby={`q_${q.id}-error`}>{v[`q_${q.id}`] ?? ""}</textarea>
                {err(`q_${q.id}`)}
              </div>
              {q.tip && <p class="tips"><b>Tip:</b> {q.tip}</p>}
              <Nav back={back()} next={q.required ? "Continue" : "Continue or skip"} />
            </section>
          ))}

          <section class="step" data-step="about" aria-labelledby="s3-title">
            <H id="s3-title">A little about you</H>
            <p class="lead">So people know who's talking. Your email stays private.</p>

            <div class="row">
              <div class="field">
                <label for="authorName">Your name</label>
                <input type="text" id="authorName" name="authorName" required maxlength={80} value={v.authorName ?? ""} autocomplete="name" aria-describedby="authorName-error" />
                {err("authorName")}
              </div>
              <div class="field">
                <label for="authorEmail">Email <span class="hint">(private)</span></label>
                <input type="email" id="authorEmail" name="authorEmail" maxlength={200} value={v.authorEmail ?? ""} autocomplete="email" aria-describedby="authorEmail-error" />
                {err("authorEmail")}
              </div>
            </div>

            {(f.fields.role || f.fields.company) && (
              <div class="row">
                {f.fields.role && (
                  <div class="field">
                    <label for="authorRole">Role <span class="hint">(optional)</span></label>
                    <input type="text" id="authorRole" name="authorRole" maxlength={80} value={v.authorRole ?? ""} placeholder="Founder" autocomplete="organization-title" />
                  </div>
                )}
                {f.fields.company && (
                  <div class="field">
                    <label for="authorCompany">Company <span class="hint">(optional)</span></label>
                    <input type="text" id="authorCompany" name="authorCompany" maxlength={80} value={v.authorCompany ?? ""} autocomplete="organization" />
                  </div>
                )}
              </div>
            )}

            {f.fields.website && (
              <div class="field">
                <label for="authorWebsite">Website <span class="hint">(optional)</span></label>
                <input type="url" id="authorWebsite" name="authorWebsite" maxlength={200} value={v.authorWebsite ?? ""} placeholder="https://" autocomplete="url" aria-describedby="authorWebsite-error" />
                {err("authorWebsite")}
              </div>
            )}

            {(f.fields.x || f.fields.linkedin) && (
              <div class="row">
                {f.fields.x && (
                  <div class="field">
                    <label for="authorX">X username <span class="hint">(optional)</span></label>
                    <input type="text" id="authorX" name="authorX" maxlength={40} value={v.authorX ?? ""} placeholder="@you" aria-describedby="authorX-error" />
                    {err("authorX")}
                  </div>
                )}
                {f.fields.linkedin && (
                  <div class="field">
                    <label for="authorLinkedin">LinkedIn profile <span class="hint">(optional)</span></label>
                    <input type="url" id="authorLinkedin" name="authorLinkedin" maxlength={200} value={v.authorLinkedin ?? ""} placeholder="https://www.linkedin.com/in/…" aria-describedby="authorLinkedin-error" />
                    {err("authorLinkedin")}
                  </div>
                )}
              </div>
            )}

            {uploads.photo && f.fields.photo && (
              <div class="field" id="photo-field" hidden>
                <span class="sr" id="photo-label">Your photo</span>
                <div class="photo-pick">
                  <span class="avatar" id="photo-preview" aria-hidden="true">{raw(iconSvg("person", { size: "26px", strokeWidth: 1.75 }))}</span>
                  <input type="file" id="photo" accept="image/jpeg,image/png,image/webp" aria-labelledby="photo-label" />
                  <label class="btn outline" for="photo">Add your photo</label>
                  <span class={`hint${v.photoKey ? " done" : ""}`} id="photo-status" aria-live="polite">{v.photoKey ? "Photo attached" : "Optional"}</span>
                </div>
                <input type="hidden" name="photoKey" id="photoKey" value={v.photoKey ?? ""} />
              </div>
            )}

            <div class="hp" aria-hidden="true">
              <label for="website">Leave this empty</label>
              <input type="text" id="website" name="website" tabindex={-1} autocomplete="off" />
            </div>

            {f.consent === "choice" ? (
              <fieldset class="field consent choice" aria-describedby="share-error">
                <legend>Can {props.name} share this?</legend>
                {(
                  [
                    ["public", "Yes, with my name"],
                    ["anonymous", "Yes, but without my name, photo or video"],
                    ["private", "No, it's just for the team"],
                  ] as const
                ).map(([value, label]) => (
                  <label class="check">
                    <input type="radio" name="share" value={value} checked={(v.share ?? "") === value} />
                    <span>{label}</span>
                  </label>
                ))}
                {err("share")}
              </fieldset>
            ) : (
              <div class="field consent">
                <label class="check">
                  <input type="checkbox" name="consent" value="true" checked={v.consent === "true"} aria-describedby="consent-error" />
                  <span>{props.name} may share my testimonial, name, role and company publicly.</span>
                </label>
                {err("consent")}
              </div>
            )}

            <div class="step-nav">
              <button type="button" class="back" data-back aria-label="Back" hidden>{raw(iconSvg("arrowLeft", { size: "22px" }))}</button>
              <button class="btn big grow" type="submit" id="send">Send testimonial</button>
            </div>
          </section>
        </form>
        <script src="/assets/collect.js" defer></script>
        <PoweredBy />
      </main>
    </Layout>
  );
}

export function PausedPage(props: { name: string; accent: string }) {
  return (
    <Layout title={`Paused · ${props.name}`} accent={props.accent} extraCss={COLLECT_CSS} noindex>
      <main class="collect">
        <div class="c-head">
          <ProjectMark name={props.name} />
        </div>
        <h1>This form is taking a break</h1>
        <p class="lead">{props.name} isn't collecting testimonials right now. Please check back later.</p>
        <PoweredBy />
      </main>
    </Layout>
  );
}

const THANKS_CSS = `
body{background:var(--accent);color:var(--accent-ink)}
.thanks{max-width:560px;margin:0 auto;padding:64px 24px 40px;min-height:100vh;display:flex;flex-direction:column;gap:20px}
.thanks h1{font-size:clamp(2.4rem,8vw,3.4rem);margin:0}
.thanks p{margin:0;font-size:1.1rem;opacity:.9}
.share{margin-top:24px;display:flex;flex-direction:column;gap:10px}
.share .label{font-size:.9rem;opacity:.8}
.share .btn{background:var(--accent-ink);color:var(--accent)}
.share .btn:hover{color:var(--accent)}
.share .btn.outline{background:transparent;color:var(--accent-ink);border-color:currentColor}
.share .btn.outline:hover{background:rgba(255,255,255,.08);color:var(--accent-ink)}
.thanks .c-foot{color:inherit;opacity:.75}
.reward{background:#fff;color:#101614;border-radius:20px;padding:20px 22px;display:flex;flex-direction:column;gap:10px}
.reward .label{font-size:.85rem;font-weight:600;color:#545B58;text-transform:uppercase;letter-spacing:.06em}
.thanks .reward p{opacity:1;font-size:1.05rem}
.reward .code{font:600 1.4rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.04em;padding:12px 16px;border:2px dashed #D9D0C4;border-radius:14px;
  text-align:center;user-select:all;overflow-wrap:anywhere}
`;

/** The thank-you itself: the note, and the code to copy. */
function RewardBox(props: { reward: { message: string; code: string } }) {
  return (
    <section class="reward" aria-label="Your thank-you">
      <span class="label">Your thank-you</span>
      <p>{props.reward.message}</p>
      {props.reward.code && <div class="code">{props.reward.code}</div>}
    </section>
  );
}

function RewardByEmail() {
  return <p>Your thank-you is on its way to your inbox.</p>;
}

export function ThanksPage(props: {
  name: string;
  slug: string;
  message: string;
  accent: string;
  wallUrl: string;
  isPrivate?: boolean;
  /** Shown only to the person who just answered. */
  reward?: { message: string; code: string } | null;
  rewardByEmail?: boolean;
  /** False while the wall has nothing on it, so there's nothing to "see what others said" on yet. */
  wallHasTestimonials?: boolean;
}) {
  if (props.isPrivate) {
    return (
      <Layout title={`Thank you · ${props.name}`} accent={props.accent} extraCss={COLLECT_CSS + THANKS_CSS} noindex>
        <main class="thanks">
          <div>{raw(logoSvg({ size: 88, bg: false, leaf: "currentColor" }))}</div>
          <h1>Thanks for telling us.</h1>
          <p>Only the {props.name} team will see this. Honest feedback is how things get better.</p>
          {props.reward && <RewardBox reward={props.reward} />}
          {props.rewardByEmail && <RewardByEmail />}
          <PoweredBy />
        </main>
      </Layout>
    );
  }
  const filled = props.wallHasTestimonials !== false;
  const text = filled ? `I just shared how ${props.name} helped me. See what others say:` : `I just shared how ${props.name} helped me.`;
  const x = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(props.wallUrl)}`;
  const li = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(props.wallUrl)}`;
  return (
    <Layout title={`Thank you · ${props.name}`} accent={props.accent} extraCss={COLLECT_CSS + THANKS_CSS} noindex>
      <main class="thanks">
        <div>{raw(logoSvg({ size: 88, bg: false, leaf: "currentColor" }))}</div>
        <h1>{props.message}</h1>
        <p>{props.name} will read it soon. It goes on their wall once they approve it.</p>
        {props.reward && <RewardBox reward={props.reward} />}
        {props.rewardByEmail && <RewardByEmail />}
        <div class="share">
          <span class="label">Tell others about {props.name}</span>
          <a class="btn big" href={x} target="_blank" rel="noopener">Post on X</a>
          <a class="btn big outline" href={li} target="_blank" rel="noopener">Share on LinkedIn</a>
          {filled && <a class="btn big outline" href={`/w/${props.slug}`}>See what others said</a>}
        </div>
        <PoweredBy />
      </main>
    </Layout>
  );
}

export function NotFoundPage() {
  return (
    <Layout title="Not found · Laurels" noindex>
      <main class="page narrow" style="text-align:center;padding-top:96px">
        <div>{raw(logoSvg({ size: 64 }))}</div>
        <h1>Nothing here</h1>
        <p class="lead">This link doesn't exist, or it was removed.</p>
        <p><a href="/">Go to the home page</a></p>
      </main>
    </Layout>
  );
}
