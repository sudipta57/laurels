# Add a testimonial wall to WordPress

## Option 1: the Laurels plugin

1. Install the **Laurels** plugin (from this repo's `plugins/wordpress/laurels` folder for now; it will be on wordpress.org later).
2. Go to **Settings → Laurels** and enter your Laurels address (for example `https://laurels.codewithsudipta.com`).
3. Add the shortcode wherever you want the wall:

```
[laurels wall="your-slug"]
```

The plugin loads the script once per page, even with several walls.

## Option 2: no plugin

Add a **Custom HTML** block and paste the code from **Collect & share** (choose **WordPress** under **Your site builder**):

```html
<div data-laurels-wall="your-slug"></div>
<script src="https://laurels.codewithsudipta.com/widget.js" async></script>
```
