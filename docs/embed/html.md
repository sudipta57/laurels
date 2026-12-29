# Add a testimonial wall to any website

Paste this where you want the wall to appear. Replace `your-slug` with your project's link name and the URL with your Laurels address (both are pre-filled in **Collect & share**).

```html
<div data-laurels-wall="your-slug"></div>
<script src="https://laurels.codewithsudipta.com/widget.js" async></script>
```

- The wall loads inside Shadow DOM, so your site's CSS can't break it and its CSS can't leak into your site.
- It uses your site's font. The hero quote, pull quotes, single card, rating badge and company logos also load two small Laurels fonts from your Laurels server.
- Several walls on one page are fine: add one `div` per wall and the script once.
- Walls added after the page loads (single-page apps, page builders that add blocks later) appear on their own. A wall that failed to load (a wrong link name, say) isn't retried on its own; `window.Laurels.mount()` tries again.
- Loading the script twice is harmless: the first copy does the work.

## Widgets

Each project can have up to 20 widgets besides its wall, for example a rating badge by your pricing, a marquee under the hero and a toast popup. Make them in **Wall & widgets**; each one shows its own code there. It's the same snippet with the widget's id added:

```html
<div data-laurels-wall="your-slug" data-laurels-widget="abc123"></div>
<script src="https://laurels.codewithsudipta.com/widget.js" async></script>
```

- The **toast popup** floats in the bottom-left corner of the page wherever you put its `div`, shows one testimonial at a time, and stays closed for the rest of the visit once someone closes it.
- Animations (marquee, toast) stop for visitors who ask their device for less motion.
- The rating badge and avatar strip link to your public wall page.

## One testimonial

Every approved testimonial also has its own page, `/w/your-slug/t/<id>`, to link to from a post or an email. To show just that one on your site, use the same snippet with the testimonial's id. Find it under **Inbox → Share**, next to the testimonial:

```html
<div data-laurels-wall="your-slug" data-laurels-testimonial="9a085a98-…"></div>
<script src="https://laurels.codewithsudipta.com/widget.js" async></script>
```

For Notion and other iframes, use `/w/your-slug/t/<id>/embed`. It shows in your wall's colours and theme. If the testimonial is hidden or deleted later, the page and the embed go away too.

## Make it SEO-friendly

Search engines don't always run widget scripts. For the best of both:

1. Download the **HTML** export from **Collect & share → Own it**.
2. Paste its `<style>` block and wall markup *inside* the `div`:

```html
<div data-laurels-wall="your-slug">
  <!-- static export goes here: readable without JavaScript -->
</div>
<script src="https://laurels.codewithsudipta.com/widget.js" async></script>
```

Visitors with JavaScript see the live wall; search engines read the static copy.
