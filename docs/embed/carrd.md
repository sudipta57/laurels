# Add a testimonial wall to Carrd

**Plan:** Carrd's **Embed** element needs **Pro Standard** or higher. On other plans, add a button that links to your public wall page (`https://…/w/your-slug`).

1. In Laurels, open your project → **Collect & share**, choose **Carrd** under **Your site builder**, and copy the code.
2. In Carrd, click **+** (Add Element) and choose **Embed**.
3. Set **Type** to **Code** and **Style** to **Inline**, then paste the code into **Code**.
4. Publish. The builder shows an empty placeholder for embeds; the wall appears on the published site.

## Tips

- Carrd pages are narrow, so the **Carousel**, **Hero quote**, **Marquee** and **Rating badge** templates fit them well. Make a widget for each spot in **Wall & widgets**.
- **Several walls on one page:** add one more Embed with **Style** set to **Hidden** and its location to **Body End**, holding only the `<script …>` line. The inline embeds then need only their `<div …>` lines.
