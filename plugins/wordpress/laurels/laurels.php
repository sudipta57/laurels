<?php
/**
 * Plugin Name:       Laurels Testimonial Wall
 * Plugin URI:        https://laurels.codewithsudipta.com
 * Description:       Show your Laurels testimonial wall or widgets anywhere with the [laurels wall="your-slug"] shortcode.
 * Version:           0.1.0
 * Requires at least: 6.3
 * Requires PHP:      7.4
 * Author:            Laurels contributors
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       laurels
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const LAURELS_OPTION      = 'laurels_base_url';
const LAURELS_DEFAULT_URL = 'https://laurels.codewithsudipta.com';

/**
 * The Laurels address to load walls from, without a trailing slash.
 */
function laurels_base_url() {
	$url = get_option( LAURELS_OPTION, LAURELS_DEFAULT_URL );
	$url = is_string( $url ) ? untrailingslashit( trim( $url ) ) : '';
	return laurels_is_http_url( $url ) ? $url : LAURELS_DEFAULT_URL;
}

function laurels_is_http_url( $url ) {
	$scheme = wp_parse_url( $url, PHP_URL_SCHEME );
	return in_array( $scheme, array( 'http', 'https' ), true ) && (bool) wp_parse_url( $url, PHP_URL_HOST );
}

/**
 * Project link names are 3–40 lowercase letters, numbers or dashes.
 */
function laurels_clean_slug( $slug ) {
	$slug = strtolower( trim( (string) $slug ) );
	return preg_match( '/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/', $slug ) ? $slug : '';
}

/**
 * Widget ids are 1–16 lowercase letters or numbers.
 */
function laurels_clean_widget( $id ) {
	$id = strtolower( trim( (string) $id ) );
	return preg_match( '/^[a-z0-9]{1,16}$/', $id ) ? $id : '';
}

/**
 * [laurels wall="your-slug"], [laurels wall="your-slug" widget="widget-id"]
 * or [laurels wall="your-slug" url="https://your-laurels.example"]
 */
function laurels_shortcode( $atts ) {
	$atts = shortcode_atts(
		array(
			'wall'   => '',
			'widget' => '',
			'url'    => '',
		),
		$atts,
		'laurels'
	);

	$slug = laurels_clean_slug( $atts['wall'] );
	if ( '' === $slug ) {
		return current_user_can( 'edit_posts' )
			? '<p><em>' . esc_html__( 'Laurels: add your wall name, for example [laurels wall="your-slug"].', 'laurels' ) . '</em></p>'
			: '';
	}

	// A widget that can't be right shows nothing, rather than the whole wall in its place.
	$widget = laurels_clean_widget( $atts['widget'] );
	if ( '' !== trim( (string) $atts['widget'] ) && '' === $widget ) {
		return current_user_can( 'edit_posts' )
			? '<p><em>' . esc_html__( 'Laurels: that widget id looks wrong. Copy the shortcode again from Wall & widgets.', 'laurels' ) . '</em></p>'
			: '';
	}

	$base = laurels_base_url();
	// The url attribute loads a script from that address, so only people who may add
	// scripts to the site anyway (unfiltered_html) can use it. Others get the settings address.
	if ( '' !== $atts['url'] && laurels_is_http_url( $atts['url'] ) && laurels_author_can_set_url() ) {
		$base = untrailingslashit( esc_url_raw( $atts['url'] ) );
	}

	wp_enqueue_script(
		'laurels-widget-' . md5( $base ),
		$base . '/widget.js',
		array(),
		null, // The widget is versioned on the Laurels side.
		array(
			'in_footer' => true,
			'strategy'  => 'async',
		)
	);

	$fallback = sprintf(
		'<a href="%1$s">%2$s</a>',
		esc_url( $base . '/w/' . $slug ),
		esc_html__( 'See what people say', 'laurels' )
	);

	$widget_attr = '' === $widget ? '' : sprintf( ' data-laurels-widget="%s"', esc_attr( $widget ) );
	return sprintf( '<div class="laurels-wall" data-laurels-wall="%1$s"%3$s>%2$s</div>', esc_attr( $slug ), $fallback, $widget_attr );
}
add_shortcode( 'laurels', 'laurels_shortcode' );

/**
 * Whether the post the shortcode sits in was written by someone allowed to add scripts.
 * Outside a post (a widget area, say), only an admin's own settings count, so no.
 */
function laurels_author_can_set_url() {
	$post = get_post();
	if ( ! $post || empty( $post->post_author ) ) {
		return false;
	}
	return user_can( (int) $post->post_author, 'unfiltered_html' );
}

/* ---------- Settings ---------- */

function laurels_sanitize_base_url( $value ) {
	$value = untrailingslashit( esc_url_raw( trim( (string) $value ) ) );
	if ( ! laurels_is_http_url( $value ) ) {
		add_settings_error( LAURELS_OPTION, 'laurels_bad_url', __( 'Please enter a full address starting with https://', 'laurels' ) );
		return laurels_base_url();
	}
	return $value;
}

function laurels_register_settings() {
	register_setting(
		'laurels',
		LAURELS_OPTION,
		array(
			'type'              => 'string',
			'sanitize_callback' => 'laurels_sanitize_base_url',
			'default'           => LAURELS_DEFAULT_URL,
		)
	);
}
add_action( 'admin_init', 'laurels_register_settings' );

function laurels_add_settings_page() {
	add_options_page( 'Laurels', 'Laurels', 'manage_options', 'laurels', 'laurels_render_settings_page' );
}
add_action( 'admin_menu', 'laurels_add_settings_page' );

function laurels_render_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	?>
	<div class="wrap">
		<h1><?php esc_html_e( 'Laurels Testimonial Wall', 'laurels' ); ?></h1>
		<form action="options.php" method="post">
			<?php settings_fields( 'laurels' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="laurels_base_url"><?php esc_html_e( 'Laurels address', 'laurels' ); ?></label></th>
					<td>
						<input type="url" id="laurels_base_url" name="<?php echo esc_attr( LAURELS_OPTION ); ?>" class="regular-text" value="<?php echo esc_attr( laurels_base_url() ); ?>" />
						<p class="description"><?php esc_html_e( 'Use https://laurels.codewithsudipta.com, or the address of your own Laurels server.', 'laurels' ); ?></p>
					</td>
				</tr>
			</table>
			<?php submit_button(); ?>
		</form>
		<h2><?php esc_html_e( 'How to use', 'laurels' ); ?></h2>
		<p><?php esc_html_e( 'Add this shortcode to any post, page or Shortcode block:', 'laurels' ); ?></p>
		<p><code>[laurels wall="your-slug"]</code></p>
		<p><?php esc_html_e( 'Find your wall name in the Laurels dashboard under "Collect & share".', 'laurels' ); ?></p>
	</div>
	<?php
}

function laurels_settings_link( $links ) {
	$links[] = '<a href="' . esc_url( admin_url( 'options-general.php?page=laurels' ) ) . '">' . esc_html__( 'Settings', 'laurels' ) . '</a>';
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'laurels_settings_link' );
