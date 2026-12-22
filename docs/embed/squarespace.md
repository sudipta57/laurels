# Add a testimonial wall to Squarespace

**Plan:** Squarespace runs scripts in code blocks on the **Core**, **Plus** and **Advanced** plans (and some older plans such as Business and Commerce). On **Basic**, a code block keeps the code but doesn't run it; link to your public wall page with a button instead (`https://…/w/your-slug`).

1. In Laurels, open your project → **Collect & share**, choose **Squarespace** under **Your site builder**, and copy the code.
2. In Squarespace, open the page and click **Edit**.
3. Hover over a section, click **Add block** (or **+**) and choose **Code**.
4. Click the pencil icon on the block. Set **Mode** to **HTML**, paste the code, and leave **Display Source** off.
5. Save and publish.

## Things to know

- Squarespace doesn't run scripts while you're signed in and editing, so the block can look empty there. Open the page in a private window to see the wall.
- **Several pages, or a template with Ajax loading:** put the `<script …>` line once in Squarespace's site-wide **Code Injection** (footer), and only the `<div …>` line in each code block. The wall then shows even when Squarespace changes pages without a full reload.
- Pick the look in Laurels (**Wall & widgets**), not in Squarespace. The wall uses your site's font automatically.
