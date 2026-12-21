# Add a testimonial wall to any website

Paste this where you want the wall to appear. Replace `your-slug` with your project's link name and the URL with your Laurels address (both are pre-filled in **Collect & share**).

```html
<div data-laurels-wall="your-slug"></div>
<script src="https://laurels.dev/widget.js" async></script>
```

- The wall loads inside Shadow DOM, so your site's CSS can't break it and its CSS can't leak into your site.
- Several walls on one page are fine: add one `div` per wall and the script once.
- Pages that add walls after load (single-page apps) can call `window.Laurels.mount()`.

## Make it SEO-friendly

Search engines don't always run widget scripts. For the best of both:

1. Download the **HTML** export from **Collect & share → Own it**.
2. Paste its `<style>` block and wall markup *inside* the `div`:

```html
<div data-laurels-wall="your-slug">
  <!-- static export goes here: readable without JavaScript -->
</div>
<script src="https://laurels.dev/widget.js" async></script>
```

Visitors with JavaScript see the live wall; search engines read the static copy.
