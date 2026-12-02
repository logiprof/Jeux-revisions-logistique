<?php
/*
 * Questions modifiables (menu LogiPlay > Questions), depuis la version 2.31.0.
 *
 * - L'administration modifie l'énoncé, les réponses, l'explication et la référence d'une question, ou la désactive.
 * - Les fichiers des jeux ne changent jamais : les modifications sont enregistrées dans la base (une option par jeu,
 *   jrl_q_<jeu>, non chargée automatiquement) et ajoutées à la page du jeu au moment où le site l'envoie (filtre
 *   jdr_page_jeu du moteur commun 1.11.0). Elles restent donc après chaque mise à jour de l'extension.
 * - Chaque question garde son identifiant (objectif-position) : la progression des élèves ne bouge pas. Une question
 *   désactivée n'est plus tirée (entraînement, examen blanc, révision ciblée) et ne compte plus dans la maîtrise.
 * - Une modification en français marque la même question « à revoir » en allemand et en italien.
 * - Empreinte de la question d'origine enregistrée avec chaque modification : si une mise à jour change la question
 *   d'origine, l'écran le signale.
 * - Export et import (JSON) de toutes les modifications. Réservé aux administrateurs (manage_options).
 *
 * Option jrl_q_<jeu> = array( 'fr' => array( '<objectif>-<position>' => entrée ), 'de' => …, 'it' => … )
 * entrée = array( 'd' => champs modifiés, 'off' => désactivée, 'h' => empreinte de l'original, 't' => date du dernier
 *          changement, 'u' => identifiant de l'auteur, 'rv' => date « traduction à jour » (allemand, italien) )
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

function jrl_q_langues() { return array( 'fr', 'de', 'it' ); }
function jrl_q_get( $slug ) { $v = get_option( 'jrl_q_' . $slug, array() ); return is_array( $v ) ? $v : array(); }
function jrl_q_put( $slug, $v ) {
	foreach ( $v as $lg => $e ) { if ( ! in_array( $lg, jrl_q_langues(), true ) || ! is_array( $e ) || ! $e ) { unset( $v[ $lg ] ); } }
	if ( ! $v ) { delete_option( 'jrl_q_' . $slug ); return; }
	update_option( 'jrl_q_' . $slug, $v, false );
}
/** Une entrée compte comme modification si elle change un champ ou désactive la question. */
function jrl_q_modifiee( $x ) { return is_array( $x ) && ( ! empty( $x['d'] ) || ! empty( $x['off'] ) ); }
/** Fichiers de données d'un jeu par langue (le français existe toujours). */
function jrl_q_fichiers( $slug ) {
	$f = array();
	foreach ( jrl_q_langues() as $lg ) {
		$nom = 'fr' === $lg ? 'data.js' : 'data.' . $lg . '.js';
		if ( 'fr' !== $lg && ! file_exists( JRL_DIR . '/jeux/' . $slug . '/index.' . $lg . '.html' ) ) { continue; }
		if ( file_exists( JRL_DIR . '/jeux/' . $slug . '/' . $nom ) ) { $f[ $lg ] = plugins_url( 'jeux/' . $slug . '/' . $nom, JRL_FILE ) . '?ver=' . JRL_VERSION; }
	}
	return $f;
}

/* ---------- dans le jeu : modifications ajoutées juste après le fichier de données ---------- */
add_filter( 'jdr_page_jeu', function ( $html, $id, $lg ) {
	if ( ! isset( jrl_jeux()[ $id ] ) ) { return $html; }
	$q = jrl_q_get( $id ); $e = isset( $q[ $lg ] ) && is_array( $q[ $lg ] ) ? $q[ $lg ] : array();
	$v = array();
	foreach ( $e as $qid => $x ) {
		if ( ! jrl_q_modifiee( $x ) ) { continue; }
		$o = array(); if ( ! empty( $x['d'] ) ) { $o['d'] = $x['d']; } if ( ! empty( $x['off'] ) ) { $o['off'] = 1; }
		$v[ $qid ] = $o;
	}
	if ( ! $v ) { return $html; }
	$tag = '<script src="' . ( 'fr' === $lg ? 'data.js' : 'data.' . $lg . '.js' ) . '"></script>';
	$pos = strpos( $html, $tag ); if ( false === $pos ) { return $html; }
	/* l'identifiant de chaque question est posé AVANT de retirer les questions désactivées : la progression ne se décale pas ;
	   un objectif garde toujours au moins une question */
	$js = '<script>/* LogiPlay : questions modifiées dans l’administration */(function(V){try{var O=window.OBJ;if(!O)return;O.forEach(function(o,oi){o.ch.forEach(function(c,ci){c.id=oi+"-"+ci;var m=V[c.id];if(m&&m.d){for(var k in m.d)c[k]=m.d[k]}});var a=o.ch.filter(function(c){return!(V[c.id]&&V[c.id].off)});if(a.length)o.ch=a})}catch(e){}})('
		. wp_json_encode( $v, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE ) . ');</script>';
	return substr_replace( $html, $tag . $js, $pos, strlen( $tag ) );
}, 10, 3 );

/* ---------- nettoyage des champs envoyés par l'écran d'administration ---------- */
function jrl_q_txt( $s, $max = 3000 ) {
	$s = wp_check_invalid_utf8( (string) $s );
	$s = preg_replace( '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', str_replace( array( "\r\n", "\r" ), "\n", $s ) );
	return mb_substr( trim( $s ), 0, $max );
}
function jrl_q_liste( $a, $max = 12 ) {
	if ( ! is_array( $a ) ) { return array(); }
	$o = array(); foreach ( array_slice( array_values( $a ), 0, $max ) as $t ) { if ( is_scalar( $t ) ) { $t = jrl_q_txt( $t, 600 ); if ( '' !== $t ) { $o[] = $t; } } }
	return $o;
}
function jrl_q_nettoie( $d ) {
	if ( ! is_array( $d ) ) { return array(); }
	$o = array();
	foreach ( array( 'q', 's', 'ex', 'ref', 'u' ) as $k ) { if ( isset( $d[ $k ] ) && is_scalar( $d[ $k ] ) ) { $o[ $k ] = jrl_q_txt( $d[ $k ] ); } }
	foreach ( array( 'a', 'good', 'bad', 'c' ) as $k ) { if ( isset( $d[ $k ] ) ) { $o[ $k ] = jrl_q_liste( $d[ $k ] ); } }
	if ( isset( $d['v'] ) ) { $o['v'] = (bool) $d['v']; }
	foreach ( array( 'n', 'tol' ) as $k ) { if ( isset( $d[ $k ] ) && is_numeric( $d[ $k ] ) ) { $o[ $k ] = 0 + $d[ $k ]; } }
	if ( isset( $d['p'] ) && is_array( $d['p'] ) ) {
		$o['p'] = array();
		foreach ( array_slice( $d['p'], 0, 8 ) as $p ) { if ( is_array( $p ) && 2 === count( $p ) ) { $g = jrl_q_txt( $p[0], 600 ); $r = jrl_q_txt( $p[1], 600 ); if ( '' !== $g && '' !== $r ) { $o['p'][] = array( $g, $r ); } } }
	}
	if ( isset( $d['it'] ) && is_array( $d['it'] ) ) {
		$o['it'] = array();
		foreach ( array_slice( $d['it'], 0, 12 ) as $p ) { if ( is_array( $p ) && 2 === count( $p ) && is_numeric( $p[1] ) ) { $t = jrl_q_txt( $p[0], 600 ); if ( '' !== $t ) { $o['it'][] = array( $t, (int) $p[1] ); } } }
	}
	return $o;
}

/* ---------- actions de l'écran (admin-ajax) ---------- */
add_action( 'wp_ajax_jrl_q', function () {
	if ( ! current_user_can( 'manage_options' ) ) { wp_send_json_error( 'Accès refusé.', 403 ); }
	check_ajax_referer( 'jrl_q' );
	$slug = isset( $_POST['jeu'] ) ? sanitize_key( wp_unslash( $_POST['jeu'] ) ) : '';
	if ( ! isset( jrl_jeux()[ $slug ] ) ) { wp_send_json_error( 'Jeu introuvable.' ); }
	$op = isset( $_POST['op'] ) ? sanitize_key( wp_unslash( $_POST['op'] ) ) : '';
	$q  = jrl_q_get( $slug );
	if ( 'charger' === $op ) { wp_send_json_success( (object) $q ); }
	$lg  = isset( $_POST['lg'] ) ? sanitize_key( wp_unslash( $_POST['lg'] ) ) : '';
	$qid = isset( $_POST['id'] ) ? (string) wp_unslash( $_POST['id'] ) : '';
	if ( ! in_array( $lg, jrl_q_langues(), true ) || ! preg_match( '/^\d{1,2}-\d{1,3}$/', $qid ) ) { wp_send_json_error( 'Question inconnue.' ); }
	$x = isset( $q[ $lg ][ $qid ] ) && is_array( $q[ $lg ][ $qid ] ) ? $q[ $lg ][ $qid ] : array();
	$u = wp_get_current_user(); $now = time();
	if ( 'enregistrer' === $op ) {
		$d = isset( $_POST['d'] ) ? json_decode( wp_unslash( $_POST['d'] ), true ) : array(); // phpcs:ignore -- nettoyé par jrl_q_nettoie
		$d = jrl_q_nettoie( $d ); $off = ! empty( $_POST['off'] );
		$h = isset( $_POST['h'] ) ? preg_replace( '/[^a-z0-9]/', '', strtolower( (string) wp_unslash( $_POST['h'] ) ) ) : '';
		$x = array_merge( $x, array( 't' => $now, 'u' => $u->user_login ) ); unset( $x['d'], $x['off'] );
		if ( $d ) { $x['d'] = $d; } if ( $off ) { $x['off'] = 1; }
		if ( $h ) { $x['h'] = substr( $h, 0, 16 ); }
		if ( 'fr' !== $lg ) { $x['rv'] = $now; } /* une traduction enregistrée est à jour */
	} elseif ( 'retablir' === $op ) {
		$x = array( 't' => $now, 'u' => $u->user_login ); if ( 'fr' !== $lg ) { $x['rv'] = $now; }
	} elseif ( 'revu' === $op ) {
		if ( 'fr' === $lg ) { wp_send_json_error( 'Action réservée à l’allemand et à l’italien.' ); }
		$x['rv'] = $now;
	} else { wp_send_json_error( 'Action inconnue.' ); }
	$q[ $lg ][ $qid ] = $x; jrl_q_put( $slug, $q );
	wp_send_json_success( (object) jrl_q_get( $slug ) );
} );

/* ---------- export et import ---------- */
add_action( 'admin_post_jrl_q_export', function () {
	if ( ! current_user_can( 'manage_options' ) ) { wp_die( 'Accès refusé.' ); }
	check_admin_referer( 'jrl_q_export' );
	$jeux = array(); foreach ( array_keys( jrl_jeux() ) as $slug ) { $q = jrl_q_get( $slug ); if ( $q ) { $jeux[ $slug ] = $q; } }
	nocache_headers(); header( 'Content-Type: application/json; charset=utf-8' );
	header( 'Content-Disposition: attachment; filename="logiplay-questions-' . gmdate( 'Y-m-d' ) . '.json"' );
	echo wp_json_encode( array( 'logiplay' => 'questions', 'version' => JRL_VERSION, 'site' => home_url( '/' ), 'date' => gmdate( 'c' ), 'jeux' => (object) $jeux ), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ); // phpcs:ignore
	exit;
} );
add_action( 'admin_post_jrl_q_import', function () {
	if ( ! current_user_can( 'manage_options' ) ) { wp_die( 'Accès refusé.' ); }
	check_admin_referer( 'jrl_q_import' );
	$back = admin_url( 'admin.php?page=jeux-logistique-questions' );
	$f = isset( $_FILES['fichier']['tmp_name'] ) ? $_FILES['fichier']['tmp_name'] : ''; // phpcs:ignore
	$j = ( $f && is_uploaded_file( $f ) ) ? json_decode( (string) file_get_contents( $f ), true ) : null;
	if ( ! is_array( $j ) || 'questions' !== ( $j['logiplay'] ?? '' ) || ! is_array( $j['jeux'] ?? null ) ) { wp_safe_redirect( add_query_arg( 'jrlq', 'erreur', $back ) ); exit; }
	$tous = jrl_jeux(); $n = 0;
	foreach ( $j['jeux'] as $slug => $langues ) {
		$slug = sanitize_key( $slug ); if ( ! isset( $tous[ $slug ] ) || ! is_array( $langues ) ) { continue; }
		$q = jrl_q_get( $slug );
		foreach ( $langues as $lg => $e ) {
			if ( ! in_array( $lg, jrl_q_langues(), true ) || ! is_array( $e ) ) { continue; }
			foreach ( $e as $qid => $x ) {
				if ( ! preg_match( '/^\d{1,2}-\d{1,3}$/', (string) $qid ) || ! is_array( $x ) ) { continue; }
				$y = array( 't' => (int) ( $x['t'] ?? time() ), 'u' => sanitize_user( (string) ( $x['u'] ?? '' ) ) );
				$d = jrl_q_nettoie( $x['d'] ?? array() ); if ( $d ) { $y['d'] = $d; }
				if ( ! empty( $x['off'] ) ) { $y['off'] = 1; }
				if ( ! empty( $x['h'] ) ) { $y['h'] = substr( preg_replace( '/[^a-z0-9]/', '', strtolower( (string) $x['h'] ) ), 0, 16 ); }
				if ( ! empty( $x['rv'] ) ) { $y['rv'] = (int) $x['rv']; }
				$q[ $lg ][ (string) $qid ] = $y; if ( jrl_q_modifiee( $y ) ) { $n++; }
			}
		}
		jrl_q_put( $slug, $q );
	}
	wp_safe_redirect( add_query_arg( array( 'jrlq' => 'import', 'n' => $n ), $back ) ); exit;
} );

/* ---------- menu et écran ---------- */
add_action( 'admin_menu', function () {
	add_submenu_page( 'jeux-logistique', 'Questions des jeux', 'Questions', 'manage_options', 'jeux-logistique-questions', 'jrl_q_page', 2 );
}, 22 );

add_action( 'admin_enqueue_scripts', function ( $hook ) {
	if ( false === strpos( (string) $hook, 'jeux-logistique-questions' ) ) { return; }
	wp_enqueue_style( 'jrl-questions', plugins_url( 'assets/questions-admin.css', JRL_FILE ), array(), JRL_VERSION );
	wp_enqueue_script( 'jrl-questions', plugins_url( 'assets/questions-admin.js', JRL_FILE ), array(), JRL_VERSION, true );
	$jeux = array();
	foreach ( jrl_jeux() as $slug => $d ) {
		$n = 0; foreach ( jrl_q_get( $slug ) as $e ) { foreach ( (array) $e as $x ) { if ( jrl_q_modifiee( $x ) ) { $n++; } } }
		$jeux[] = array( 'slug' => $slug, 'module' => (string) $d['module'], 'titre' => (string) $d['titre'], 'data' => jrl_q_fichiers( $slug ), 'n' => $n );
	}
	wp_localize_script( 'jrl-questions', 'JRLQ', array( 'ajax' => admin_url( 'admin-ajax.php' ), 'nonce' => wp_create_nonce( 'jrl_q' ), 'jeux' => $jeux,
		'jeu' => isset( $_GET['jeu'] ) ? sanitize_key( wp_unslash( $_GET['jeu'] ) ) : '' ) );
} );

function jrl_q_page() {
	if ( ! current_user_can( 'manage_options' ) ) { wp_die( 'Accès refusé.' ); }
	$ok = isset( $_GET['jrlq'] ) ? sanitize_key( $_GET['jrlq'] ) : ''; ?>
	<div class="wrap jrlq">
		<h1>Questions des jeux</h1>
		<?php if ( 'import' === $ok ) : ?><div class="notice notice-success is-dismissible"><p><?php echo esc_html( sprintf( 'Import terminé : %d question(s) modifiée(s) ou désactivée(s).', (int) ( $_GET['n'] ?? 0 ) ) ); ?></p></div><?php endif; ?>
		<?php if ( 'erreur' === $ok ) : ?><div class="notice notice-error is-dismissible"><p>Ce fichier n’est pas un export des questions LogiPlay.</p></div><?php endif; ?>
		<p class="jrlq-intro">Modifiez l’énoncé, les réponses ou l’explication d’une question, ou désactivez-la. Les changements s’appliquent à tous les élèves dès la prochaine ouverture du jeu, restent après chaque mise à jour de LogiPlay et ne touchent pas à la progression des élèves. Une modification en français marque la question « à revoir » en allemand et en italien.</p>
		<div class="jrlq-bar">
			<label>Module <select id="jrlq-jeu"></select></label>
			<label>Langue <select id="jrlq-lg"></select></label>
			<label>Objectif <select id="jrlq-obj"></select></label>
			<label>Afficher <select id="jrlq-f"><option value="">Toutes les questions</option><option value="mod">Modifiées</option><option value="off">Désactivées</option><option value="rv">À revoir</option><option value="orig">Original changé</option></select></label>
			<label><input type="search" id="jrlq-txt" placeholder="Rechercher dans les questions…"></label>
		</div>
		<p id="jrlq-etat" class="description" aria-live="polite"></p>
		<div id="jrlq-list"></div>
		<div class="jrlq-box">
			<h2>Exporter ou importer</h2>
			<p>L’export contient toutes vos modifications (tous les jeux, toutes les langues), pour les garder ou les recopier sur un autre site. L’import les ajoute à celles du site : une question présente dans le fichier remplace la version du site.</p>
			<div class="jrlq-io">
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"><?php wp_nonce_field( 'jrl_q_export' ); ?><input type="hidden" name="action" value="jrl_q_export"><button class="button">Exporter les modifications</button></form>
				<form method="post" enctype="multipart/form-data" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"><?php wp_nonce_field( 'jrl_q_import' ); ?><input type="hidden" name="action" value="jrl_q_import"><input type="file" name="fichier" accept=".json,application/json" required> <button class="button">Importer</button></form>
			</div>
		</div>
	</div>
	<?php
}
