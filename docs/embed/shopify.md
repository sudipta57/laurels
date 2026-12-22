# Add a testimonial wall to Shopify

Shopify themes have a **Custom Liquid** section (and, in many themes, a Custom Liquid block) for code like this. You don't need to edit your theme's files.

1. In Laurels, open your project → **Collect & share**, choose **Shopify** under **Your site builder**, and copy the code.
2. In Shopify, go to **Online Store** → **Themes** and click **Customize** on your theme.
3. Choose the page at the top of the editor (for example **Home page**, or **Products → Default product**).
4. In the sidebar, click **Add section** and choose **Custom Liquid**. In some themes it's a block instead: open a section, click **Add block** and type "Custom" to find **Custom liquid** (it may be under **Show all**).
5. Paste the code into the **Liquid code** field.
6. Click **Save**.

## Tips

- **Testimonials about one product:** tag them in the Laurels inbox (for example `notebook`), make a widget in **Wall & widgets** that shows only that tag, and add its code to that product's template.
- A **Rating badge** widget fits well next to the price, and a **Marquee** or **Carousel** under the product description.
- If your theme has no Custom Liquid option, look for **Custom HTML** instead. Older themes may only allow it by editing theme code; then put the code in a section file, or ask your theme's support.
- The wall loads after the rest of the page, so it doesn't slow down your store's first paint.
