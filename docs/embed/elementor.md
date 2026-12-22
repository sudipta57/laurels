# Add a testimonial wall to Elementor

The **HTML** widget is part of free Elementor.

1. In Laurels, open your project → **Collect & share**, choose **Elementor** under **Your site builder**, and copy the code.
2. In Elementor, search the widget panel for **HTML** and drag the widget where you want the wall.
3. Paste the code into the widget's text area.
4. Click **Publish** (or **Update**), then check the page with **Preview** or on the live site.

## Tips

- **Using the Laurels WordPress plugin?** Drag a **Shortcode** widget instead and enter `[laurels wall="your-slug"]` (add `widget="id"` for a widget). See the [WordPress guide](wordpress.md).
- By default only administrators can use the HTML widget, because it runs code. Elementor's **Role Manager** can change that.
- Several walls on one page are fine: each HTML widget gets its own `<div …>`, and the script only loads once.
