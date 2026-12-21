# Laurels WordPress plugin

Adds the `[laurels wall="your-slug"]` shortcode (and `[laurels wall="your-slug" widget="id"]` for widgets). License: GPL-2.0-or-later.

- Plugin code: [`laurels/`](laurels/)
- Tests (no WordPress needed, PHP stand-ins):

```bash
docker run --rm -v "$PWD":/w -w /w php:8.3-cli php tests/run.php
```

- Build a zip to upload in **Plugins → Add New → Upload**:

```bash
cd plugins/wordpress && zip -r laurels.zip laurels
```

Before submitting to wordpress.org: update "Tested up to" in `readme.txt` to the current WordPress version, and make sure the terms and privacy links in the "External services" section exist.
