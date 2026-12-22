# Add a testimonial wall to Bubble

1. In Laurels, open your project → **Collect & share**, choose **Bubble** under **Your site builder**, and copy the code.
2. In the Bubble editor, add an **HTML** element (under **Visual elements**) where you want the wall.
3. Paste the code into the element's HTML content.
4. Leave **Display as iframe** unchecked, so the wall sits in your page and can grow with its testimonials.
5. Let the element's height fit its content: **Fit** height in the new property editor, or **Stretch to fit content** in the older one.
6. Click **Preview**. Bubble runs scripts only in preview and on the live app, never in the editor, where the element stays empty.

## Tips

- Pages that show and hide groups, or move between pages without a full reload, are fine: the wall appears whenever its element appears.
- To show a wall for each of your users' own projects, put the slug in with **Insert dynamic data** (`data-laurels-wall="…"`).
- If you check **Display as iframe**, give the element a fixed height; the wall then scrolls inside it.
