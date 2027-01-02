=== Laurels Testimonial Wall ===
Contributors: laurels
Tags: testimonials, reviews, social proof, wall of love, shortcode
Requires at least: 6.3
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Show your Laurels testimonial wall on any page with one shortcode.

== Description ==

Laurels is an open-source testimonial wall: collect testimonials with one link, approve the best ones, and show them anywhere. Free forever, unlimited testimonials, your data.

This plugin adds a `[laurels]` shortcode that shows your wall. It works with laurels.codewithsudipta.com or your own self-hosted Laurels server.

* Grid, carousel or single-card layouts (set in your Laurels dashboard)
* The wall is isolated from your theme's CSS, so it always looks right
* The script loads once per page, asynchronously, and is under 1 KB

== Installation ==

1. Upload the `laurels` folder to `/wp-content/plugins/`, or install it from the Plugins screen.
2. Activate the plugin.
3. Go to Settings → Laurels and check the Laurels address (https://laurels.codewithsudipta.com by default).
4. Add `[laurels wall="your-slug"]` to any post or page. For a widget (a rating badge, marquee, toast popup and so on), copy its shortcode from "Wall & widgets", for example `[laurels wall="your-slug" widget="abc123"]`.

== Frequently Asked Questions ==

= Where do I find my wall name? =

In the Laurels dashboard, open your project and go to "Wall & widgets". Each widget shows its own shortcode there.

= Can I use my own Laurels server? =

Yes. Set its address in Settings → Laurels, or per wall: `[laurels wall="your-slug" url="https://reviews.example.com"]`. The `url` attribute counts only in posts by people who may add scripts to your site (administrators, on most sites); for everyone else the Settings address is used.

== External services ==

This plugin loads the wall from your Laurels server (https://laurels.codewithsudipta.com by default). When a page with the shortcode is viewed, the visitor's browser downloads `widget.js`, the wall's testimonials and, for some templates, two fonts from that server. If the wall's owner turns on Gravatar photos, the browser also loads those photos from gravatar.com (https://automattic.com/privacy/). No data about your site or visitors is sent by the plugin itself. Laurels terms: https://laurels.codewithsudipta.com/terms, privacy: https://laurels.codewithsudipta.com/privacy.

== Changelog ==

= 0.1.0 =
* First release: `[laurels]` shortcode for walls and widgets, and a settings page.
