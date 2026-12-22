# Add a testimonial wall to Ghost

1. In Laurels, open your project → **Collect & share**, choose **Ghost** under **Your site builder**, and copy the code.
2. In the Ghost editor, open the page or post. On a new line, click **+** (or type `/html`) and choose **HTML**.
3. Paste the code into the HTML card.
4. Publish or update. The editor shows the code, not the wall; check the live page.

## Tips

- **Newsletters:** email can't run scripts, so the wall won't show in emails. Use the card's visibility settings (the eye icon) to keep it out of emails, and add a link to your public wall page (`https://…/w/your-slug`) for email readers.
- **On many pages:** put the `<script …>` line once in Ghost's **Code injection** settings (**Site footer**), and only the `<div …>` line in each HTML card.
- A **Wall of love** page works well in Ghost: make a page called "What readers say" with one HTML card.
