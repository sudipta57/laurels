<?php
// Minimal WordPress stand-ins so the shortcode can be tested with plain PHP.
define( 'ABSPATH', __DIR__ );
$GLOBALS['options'] = array();
$GLOBALS['scripts'] = array();
$GLOBALS['can_edit'] = false;
function add_shortcode( $t, $c ) {}
function add_action( $h, $c ) {}
function add_filter( $h, $c ) {}
function plugin_basename( $f ) { return basename( $f ); }
function get_option( $k, $d = false ) { return $GLOBALS['options'][ $k ] ?? $d; }
function untrailingslashit( $s ) { return rtrim( $s, '/\\' ); }
function wp_parse_url( $u, $c = -1 ) { return parse_url( $u, $c ); }
function shortcode_atts( $pairs, $atts ) { $out = array(); foreach ( $pairs as $k => $v ) { $out[ $k ] = $atts[ $k ] ?? $v; } return $out; }
function esc_attr( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_html( $s ) { return htmlspecialchars( (string) $s, ENT_QUOTES ); }
function esc_url( $s ) { return preg_match( '#^https?://#', $s ) ? htmlspecialchars( $s, ENT_QUOTES ) : ''; }
function esc_url_raw( $s ) { return preg_match( '#^https?://#', $s ) ? $s : ''; }
function __( $s, $d = null ) { return $s; }
function esc_html__( $s, $d = null ) { return esc_html( $s ); }
function current_user_can( $c ) { return $GLOBALS['can_edit']; }
function wp_enqueue_script( $h, $src, $deps = array(), $ver = false, $args = array() ) { $GLOBALS['scripts'][ $h ] = array( $src, $args ); }

require __DIR__ . '/../laurels/laurels.php';

$failures = 0;
function check( $name, $cond ) {
	global $failures;
	echo ( $cond ? 'ok   ' : 'FAIL ' ) . $name . PHP_EOL;
	if ( ! $cond ) { $failures++; }
}

$out = laurels_shortcode( array( 'wall' => 'acme-notes' ) );
check( 'renders the wall div', str_contains( $out, 'data-laurels-wall="acme-notes"' ) );
check( 'has a no-JS fallback link', str_contains( $out, 'href="https://laurels.codewithsudipta.com/w/acme-notes"' ) );
check( 'enqueues the default widget async in footer', ( $GLOBALS['scripts'] ? reset( $GLOBALS['scripts'] ) : null ) === array( 'https://laurels.codewithsudipta.com/widget.js', array( 'in_footer' => true, 'strategy' => 'async' ) ) );

$GLOBALS['scripts'] = array();
laurels_shortcode( array( 'wall' => 'a-b-c' ) );
laurels_shortcode( array( 'wall' => 'x-y-z' ) );
check( 'loads the script once for several walls', count( $GLOBALS['scripts'] ) === 1 );

check( 'rejects an unsafe slug', laurels_shortcode( array( 'wall' => '"><script>alert(1)</script>' ) ) === '' );
$GLOBALS['can_edit'] = true;
check( 'explains a missing slug to editors', str_contains( laurels_shortcode( array() ), 'add your wall name' ) );
$GLOBALS['can_edit'] = false;

$GLOBALS['options']['laurels_base_url'] = 'https://reviews.example.com/';
$GLOBALS['scripts'] = array();
$out = laurels_shortcode( array( 'wall' => 'acme-notes' ) );
check( 'uses the configured server', str_contains( $out, 'https://reviews.example.com/w/acme-notes' ) && reset( $GLOBALS['scripts'] )[0] === 'https://reviews.example.com/widget.js' );

$GLOBALS['options']['laurels_base_url'] = 'javascript:alert(1)';
check( 'ignores an unsafe configured server', laurels_base_url() === 'https://laurels.codewithsudipta.com' );

$GLOBALS['scripts'] = array();
laurels_shortcode( array( 'wall' => 'acme-notes', 'url' => 'javascript:alert(1)' ) );
check( 'ignores an unsafe per-wall url', reset( $GLOBALS['scripts'] )[0] === 'https://laurels.codewithsudipta.com/widget.js' );

$out = laurels_shortcode( array( 'wall' => 'acme-notes', 'widget' => 'hero1' ) );
check( 'renders a widget', str_contains( $out, 'data-laurels-wall="acme-notes" data-laurels-widget="hero1"' ) );
check( 'the wall has no widget attribute', ! str_contains( laurels_shortcode( array( 'wall' => 'acme-notes' ) ), 'data-laurels-widget' ) );
check( 'shows nothing for a bad widget id', laurels_shortcode( array( 'wall' => 'acme-notes', 'widget' => '"><b>x' ) ) === '' );

echo $failures ? "\n$failures failed\n" : "\nall passed\n";
exit( $failures ? 1 : 0 );
