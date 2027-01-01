/** @jsxImportSource hono/jsx */
import type { Child } from "hono/jsx";
import type { Config } from "../config.ts";
import { REPO_URL } from "./home.tsx";
import { Brand, Layout } from "./layout.tsx";

/** The day these texts last changed. Update it with every change to them. */
export const LEGAL_UPDATED = "1 January 2027";

const LEGAL_CSS = `.legal{max-width:720px;margin:0 auto;padding:28px 20px 72px}
.legal h1{margin:36px 0 6px}.legal h2{font-size:1.3rem;margin:36px 0 8px}
.legal p,.legal li{line-height:1.65;color:var(--body)}.legal ul{padding-left:22px}.legal li{margin:6px 0}
.legal .when{color:var(--muted);margin:0 0 20px}.legal a{overflow-wrap:anywhere}`;

type Operator = NonNullable<Config["operator"]>;
type Props = { operator: Operator; publicUrl: string; config: Pick<Config, "storage" | "email"> };

function Legal(props: { title: string; description: string; url: string; children: Child }) {
  return (
    <Layout title={`${props.title} · Laurels`} description={props.description} url={props.url} extraCss={LEGAL_CSS}>
      <main class="legal">
        <Brand />
        <h1>{props.title}</h1>
        <p class="when">Last updated {LEGAL_UPDATED}</p>
        {props.children}
      </main>
    </Layout>
  );
}

const Mail = (p: { to: string }) => <a href={`mailto:${p.to}`}>{p.to}</a>;

export function PrivacyPage({ operator, publicUrl, config }: Props) {
  const host = publicUrl.replace(/^https?:\/\//, "");
  return (
    <Legal title="Privacy" description="What Laurels stores, why, and how to have it deleted." url={`${publicUrl}/privacy`}>
      <p>
        This page is about the Laurels service at {host}, run by {operator.name}. Laurels is open source, and other people run their own copies; those have their own rules.
      </p>

      <h2>What's stored</h2>
      <ul>
        <li><strong>If you have an account:</strong> your name, email address and password (stored only as a hash), and your projects and settings. Each time you sign in, your IP address and browser type are saved with that session.</li>
        <li><strong>If you give a testimonial:</strong> what you typed into the form, your rating, and any photo or video you added. It goes to the business that asked you. They choose whether to show it; your email address isn't shown on their wall.</li>
        <li><strong>If a business asks you by email:</strong> your name and address as they entered them, and whether you unsubscribed.</li>
        <li><strong>If you joined the waitlist:</strong> your email address, and your name, note and where you came from if given.</li>
        <li><strong>Visits:</strong> only totals, like "42 wall views today". Nothing about who visited.</li>
        <li><strong>Errors:</strong> when something breaks, technical details of the error are kept so it can be fixed.</li>
      </ul>

      <h2>Cookies</h2>
      <p>Only the ones that keep you signed in. There are no advertising or tracking cookies, and your data isn't sold.</p>

      <h2>Who else handles it</h2>
      <ul>
        <li>The company that hosts this service stores the data and handles the traffic{operator.host ? ` (${operator.host})` : ""}.</li>
        {config.email && config.email.provider !== "log" && <li>{config.email.provider === "resend" ? "Resend" : "Amazon SES"} delivers the service's emails.</li>}
        <li>A project can connect its own storage, email, Slack, Discord, webhooks or AI app. Its data then also goes there.</li>
        <li>Walls can show YouTube and Loom videos. Those companies may set their own cookies when you watch.</li>
        <li>If a project turns on Gravatar photos, the server asks Gravatar for a picture using a scrambled form (a hash) of the customer's email address.</li>
      </ul>

      <h2>Seeing, changing or deleting your data</h2>
      <ul>
        <li><strong>Accounts:</strong> change your details, or delete your account, on the Account page. Deleting it also deletes the projects you own and the files uploaded to this service. Backups may keep copies for up to 30 days.</li>
        <li><strong>Testimonials:</strong> ask the business you gave it to, or write to us and we'll help.</li>
        <li><strong>Anything else:</strong> write to <Mail to={operator.email} />, including to get a copy of your data.</li>
      </ul>

      <h2>Changes</h2>
      <p>If this page changes, so does the date at the top. Account holders hear about big changes by email.</p>
    </Legal>
  );
}

export function TermsPage({ operator, publicUrl }: Props) {
  const host = publicUrl.replace(/^https?:\/\//, "");
  return (
    <Legal title="Terms" description="The rules for using the hosted Laurels service." url={`${publicUrl}/terms`}>
      <p>
        These are the rules for the Laurels service at {host}, run by {operator.name}. By making an account you agree to them. The software itself is open source under <a href={`${REPO_URL}/blob/main/LICENSE`}>its own license</a>.
      </p>

      <h2>Your account</h2>
      <p>Use a real email address and keep your password safe. You're responsible for what happens in your account. You must be old enough to agree to these terms where you live.</p>

      <h2>Your content</h2>
      <p>What you and your customers put into Laurels stays yours and theirs. You let us store it and show it where you ask us to, only to run the service. Have permission for everything you publish, including reviews you import from other sites.</p>

      <h2>What's not allowed</h2>
      <ul>
        <li>Made-up testimonials, or ones from people who didn't agree to them being shown</li>
        <li>Spam: only email people who know you and would expect to hear from you</li>
        <li>Anything illegal, hateful, or that breaks someone else's rights</li>
        <li>Trying to break into, overload or get around the limits of the service</li>
      </ul>
      <p>We can take down content or suspend an account that breaks these rules.</p>

      <h2>Price and limits</h2>
      <p>The service is free, and testimonials are unlimited. Things that cost us money, like uploaded videos and emails, have limits. Connect your own storage or email service to go past them.</p>

      <h2>No guarantee</h2>
      <p>Laurels is offered as it is. We work to keep it running and your data safe, but can't promise it will never fail. Export your wall from time to time. As far as the law allows, we aren't liable for losses from using a free service.</p>

      <h2>Stopping</h2>
      <p>Delete your account whenever you like. If we ever close the service, we'll email account holders first, with time to export their data.</p>

      <h2>Questions</h2>
      <p>Write to <Mail to={operator.email} />.</p>
    </Legal>
  );
}
