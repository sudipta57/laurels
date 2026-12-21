import { Layout } from "./layout.tsx";

export function HomePage() {
  return (
    <Layout title="Laurels: open-source testimonial wall" description="Collect testimonials and show them on your site. Free forever, no caps, your data.">
      <main class="page narrow" style="padding-top:96px">
        <div style="font-size:48px" aria-hidden="true">🌿</div>
        <h1>Show off your laurels.</h1>
        <p class="lead">Collect testimonials with one link and put them on your site with one snippet. Open source, free forever, no caps, your data.</p>
        <a class="btn" href="/app/">Open dashboard</a>
      </main>
    </Layout>
  );
}
