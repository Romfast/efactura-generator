<?php
// ============================================================================
// receiver.php — Endpoint server-side pentru:
//   1. Primire XML eFactura (POST fără action) → salvare în temp/
//   2. Proxy ANAF APIs:
//      ?action=ping     — health check (no auth)
//      ?action=validate — proxy validare ANAF (anaf_token opțional → ruta OAuth; altfel ruta publică)
//      ?action=pdf      — proxy transformare XmlToPdf ANAF (PDF binary; anaf_token opțional)
//      ?action=cif      — lookup contribuabil după CIF (nu necesită token OAuth)
//      ?action=log      — erorile JavaScript din pagină → error_log (max. 60 pe oră)
//      ?action=bnr      — cursul BNR (ultimul publicat înainte de o dată), cache în temp/bnr/
//   3. Curățare fișiere temporare (?cleanup=xml_XXXX.xml)
// ============================================================================

// === 1. Configurație ========================================================
// Citește config.json (fallback) și suprascrie cu variabile de mediu dacă sunt prezente.
// Util pentru deploy în container (Docker/Dokploy): nu trebuie rebuild la schimbare config.
//   ANAF_API_KEY        — suprascrie api_key
//   ANAF_ALLOWED_IPS    — listă IP-uri separate prin virgulă; "*" sau gol = check dezactivat
//   ANAF_TOKEN          — Bearer token OAuth ANAF (opțional, doar pentru viitoare extensii)
//   ANAF_TEMP_LIFETIME  — ore păstrare fișiere temp (default 1)
//   ANAF_TEMP_MAX_FILES — câte XML-uri pot sta în temp/ deodată (default 200)
//   ANAF_LOG_PER_HOUR   — câte erori din pagină se scriu pe oră, pe tot site-ul (default 60)
//   ANAF_BNR_URL        — sursa cursurilor BNR, {an} = anul (default curs.bnr.ro; testele dau un fișier local)
$configPath = dirname(__FILE__) . '/config.json';
$config = file_exists($configPath) ? json_decode(file_get_contents($configPath), true) : [];
if (!is_array($config)) $config = [];

if (($v = getenv('ANAF_API_KEY')) !== false && $v !== '')        $config['api_key'] = $v;
if (($v = getenv('ANAF_TOKEN'))   !== false && $v !== '')        $config['anaf_token'] = $v;
if (($v = getenv('ANAF_TEMP_LIFETIME')) !== false && $v !== '')  $config['temp_file_lifetime'] = intval($v);
if (($v = getenv('ANAF_TEMP_MAX_FILES')) !== false && $v !== '') $config['temp_max_files'] = intval($v);
if (($v = getenv('ANAF_LOG_PER_HOUR')) !== false && $v !== '')   $config['log_per_hour'] = intval($v);
if (($v = getenv('ANAF_ALLOWED_IPS')) !== false) {
    $config['allowed_ips'] = array_values(array_filter(array_map('trim', explode(',', $v))));
}

// Fără api_key (config.json lipsă, fără ANAF_API_KEY) merg doar acțiunile ANAF; upload-ul e refuzat
// mai jos (503). Cheia exemplu din config.example.json nu e acceptată niciodată: e publică.
$PLACEHOLDER_KEY = '1234567890.';
if (($config['api_key'] ?? '') === $PLACEHOLDER_KEY) $config['api_key'] = '';

// === 2. Funcții helper ======================================================

const MAX_BODY = 10485760; // 10 MB: cât primește ANAF; peste, cererea nu pleacă nicăieri

/** Răspuns JSON cu cod HTTP și oprire. */
function jsonExit($code, $data) {
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

/** Corpul cererii, cel mult $max octeți; mai mare → 413, fără să fie citit tot. */
function readBody($max = MAX_BODY) {
    $len = intval($_SERVER['CONTENT_LENGTH'] ?? 0);
    $body = $len > $max ? '' : (string) file_get_contents('php://input', false, null, 0, $max + 1);
    if ($len > $max || strlen($body) > $max) {
        jsonExit(413, ['success' => false, 'error' => 'Fișier prea mare', 'details' => 'Maxim ' . round($max / 1048576) . ' MB']);
    }
    return $body;
}

/** Șterge XML-urile mai vechi decât temp_file_lifetime; întoarce câte au rămas. */
function cleanupTemp($dir) {
    global $config;
    $maxAge = ($config['temp_file_lifetime'] ?? 1) * 3600;
    $left = 0;
    foreach (glob($dir . 'xml_*.xml') ?: [] as $file) {
        if (time() - filemtime($file) > $maxAge) {
            @unlink($file);
            error_log("Fișier vechi șters: " . basename($file));
        } else {
            $left++;
        }
    }
    return $left;
}

/**
 * Eroare JavaScript din pagină → o linie în error_log. Fără date de autentificare: e doar text.
 * Limite: corp ≤ 4 KB, câmpuri scurtate, fără rânduri noi (nu se pot falsifica alte linii din log),
 * cel mult log_per_hour pe oră pentru tot site-ul (contor în temp/, cu flock).
 */
function handleJsLog() {
    global $config;
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') jsonExit(405, ['error' => 'Doar POST']);
    $e = json_decode(readBody(4096), true);
    if (!is_array($e) || !is_string($e['msg'] ?? null) || $e['msg'] === '') jsonExit(400, ['error' => 'Eroare fără mesaj']);

    $dir = dirname(__FILE__) . '/temp/';
    if (!file_exists($dir)) @mkdir($dir, 0755, true);
    $fh = @fopen($dir . '.log-rate', 'c+');
    if (!$fh) jsonExit(503, ['error' => 'Fără contor']);
    flock($fh, LOCK_EX);
    $hour = gmdate('YmdH');
    $rate = json_decode(stream_get_contents($fh), true);
    if (($rate['hour'] ?? '') !== $hour) $rate = ['hour' => $hour, 'n' => 0];
    $ok = $rate['n'] < ($config['log_per_hour'] ?? 60);
    if ($ok) {
        $rate['n']++;
        ftruncate($fh, 0);
        rewind($fh);
        fwrite($fh, json_encode($rate));
    }
    flock($fh, LOCK_UN);
    fclose($fh);
    if (!$ok) jsonExit(429, ['error' => 'Prea multe erori în ultima oră']);

    // fără rânduri noi / caractere de control, cel mult $n caractere (fără mbstring: preg cu /u)
    $one = function ($v, $n) {
        $v = (string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ⏎ ', (string) $v);
        return preg_match('/^.{0,' . $n . '}/us', $v, $m) ? $m[0] : '';
    };
    $where = $one($e['src'] ?? '', 200) . (isset($e['line']) ? ':' . intval($e['line']) . ':' . intval($e['col'] ?? 0) : '');
    error_log('[efactura-js] ' . $one($e['v'] ?? '?', 30) . ' | ' . $one($e['msg'], 500)
        . ($where !== '' ? ' | ' . $where : '') . ' | ' . $one($e['stack'] ?? '', 1500)
        . ' | ' . $one($_SERVER['HTTP_USER_AGENT'] ?? '', 200));
    http_response_code(204);
    exit;
}

/**
 * Cursul BNR pentru o factură: ultimul publicat ÎNAINTE de data ei (art. 290 Cod fiscal).
 * GET ?action=bnr&data=YYYY-MM-DD&moneda=EUR → {"moneda":"EUR","curs":"4.9775","data":"2026-03-09"}
 * Cursul e textul BNR (pentru multiplicator 100 se mută virgula: cursul unei unități), fără float.
 * Sursa: fișierul anual BNR, păstrat în temp/bnr/; se cere din nou cel mult o dată pe oră pe an.
 */
function handleBnr() {
    $date = (string) ($_GET['data'] ?? '');
    $cur = (string) ($_GET['moneda'] ?? '');
    $tz = new DateTimeZone('Europe/Bucharest');
    $d = DateTime::createFromFormat('!Y-m-d', $date, $tz);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || !$d || $d->format('Y-m-d') !== $date
        || $date > (new DateTime('now', $tz))->format('Y-m-d') || !preg_match('/^[A-Z]{3}$/', $cur)) {
        jsonExit(400, ['error' => 'Dată sau monedă invalidă']);
    }
    $y = intval(substr($date, 0, 4));
    $prev = (clone $d)->modify('-1 day')->format('Y-m-d');
    $down = false;
    // anul facturii; dacă n-are niciun curs înainte de dată (început de ianuarie), anul dinainte
    foreach ([$y, $y - 1] as $year) {
        if ($year < 2005) break; // BNR are fișiere anuale din 2005
        $xml = bnrYear($year, $prev);
        if ($xml === null) { $down = true; continue; }
        $best = null;
        preg_match_all('/<Cube date="(\d{4}-\d{2}-\d{2})">(.*?)<\/Cube>/s', $xml, $cubes, PREG_SET_ORDER);
        foreach ($cubes as $c) {
            if ($c[1] >= $date) continue;
            if (preg_match('/<Rate currency="' . $cur . '"(?: multiplier="(\d+)")?>\s*(\d+(?:\.\d+)?)\s*<\/Rate>/', $c[2], $r)
                && ($best === null || $c[1] > $best[0])) {
                $best = [$c[1], $r[2], $r[1] ?? ''];
            }
        }
        if ($best) {
            $curs = $best[1];
            if ($best[2] !== '' && $best[2] !== '1') {
                if (!preg_match('/^10+$/', $best[2])) jsonExit(502, ['error' => 'Multiplicator BNR neașteptat']);
                $curs = bnrShift($curs, strlen($best[2]) - 1);
            }
            jsonExit(200, ['moneda' => $cur, 'curs' => $curs, 'data' => $best[0]]);
        }
    }
    if ($down) jsonExit(502, ['error' => 'BNR indisponibil']);
    jsonExit(404, ['error' => "Fără curs BNR pentru $cur înainte de $date"]);
}

/** „1.3156” cu virgula mutată $k locuri la stânga („0.013156”), fără float. */
function bnrShift($s, $k) {
    $p = explode('.', $s . '.');
    $digits = str_pad($p[0], $k + 1, '0', STR_PAD_LEFT) . $p[1];
    $int = substr($digits, 0, strlen($digits) - strlen($p[1]) - $k);
    $frac = rtrim(substr($digits, strlen($int)), '0');
    return ltrim($int, '0') === '' ? '0' . ($frac !== '' ? ".$frac" : '') : ltrim($int, '0') . ($frac !== '' ? ".$frac" : '');
}

/**
 * Fișierul anual BNR (text) sau null dacă nu e nici în cache, nici la BNR.
 * Din cache fără întrebare dacă e complet pentru cerere: are deja cursul din $prev (ziua dinaintea facturii)
 * sau e un an trecut descărcat după ce s-a încheiat. Altfel se cere din nou, cel mult o dată pe oră.
 */
function bnrYear($year, $prev) {
    $dir = dirname(__FILE__) . '/temp/bnr/';
    if (!file_exists($dir)) @mkdir($dir, 0755, true);
    $file = $dir . "nbrfxrates$year.xml";
    $tried = $dir . "nbrfxrates$year.try";
    $xml = file_exists($file) ? (string) file_get_contents($file) : null;
    if ($xml !== null) {
        $last = preg_match_all('/<Cube date="(\d{4}-\d{2}-\d{2})"/', $xml, $m) ? max($m[1]) : '';
        if ($last >= $prev || filemtime($file) >= mktime(0, 0, 0, 1, 1, $year + 1)) return $xml;
    }
    if (file_exists($tried) && time() - filemtime($tried) < 3600) return $xml;
    @touch($tried);
    $url = str_replace('{an}', $year, getenv('ANAF_BNR_URL') ?: 'https://curs.bnr.ro/files/xml/years/nbrfxrates{an}.xml');
    $body = '';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_FOLLOWLOCATION => true]);
        $body = (string) curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($code >= 400) $body = '';
    }
    if (strpos($body, '<Cube date=') === false) return $xml; // BNR indisponibil: ce era în cache
    file_put_contents($file . '.tmp', $body);
    rename($file . '.tmp', $file);
    return $body;
}

/** Validează structura XML și namespace-urile UBL. */
function validateXML($xmlContent) {
    libxml_use_internal_errors(true);
    $xmlContent = preg_replace('/^\xEF\xBB\xBF/', '', $xmlContent);
    $xmlContent = trim($xmlContent);
    $xml = simplexml_load_string($xmlContent);

    if ($xml === false) {
        $errors = libxml_get_errors();
        $msgs = array_map(function($e) {
            return [
                'level' => $e->level, 'code' => $e->code,
                'column' => $e->column, 'message' => $e->message, 'line' => $e->line
            ];
        }, $errors);
        libxml_clear_errors();
        return ['valid' => false, 'errors' => $msgs];
    }

    $namespaces = $xml->getNamespaces(true);
    $rootNs = $xml->getName() === 'CreditNote' ? 'CreditNote-2' : 'Invoice-2';
    $required = [
        'urn:oasis:names:specification:ubl:schema:xsd:' . $rootNs,
        'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
        'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2'
    ];
    foreach ($required as $ns) {
        if (!in_array($ns, array_values($namespaces))) {
            return ['valid' => false, 'errors' => [['message' => "Namespace lipsă: $ns"]]];
        }
    }
    return ['valid' => true, 'errors' => []];
}

/**
 * Verifică IP-ul clientului față de allowed_ips.
 * Returnează true dacă lista e goală sau conține "*" (check dezactivat — util în
 * container behind reverse proxy, unde REMOTE_ADDR e IP-ul intern Traefik/nginx).
 */
function checkIP() {
    global $config;
    $allowed = $config['allowed_ips'] ?? [];
    if (empty($allowed) || in_array('*', $allowed, true)) return true;
    return in_array($_SERVER['REMOTE_ADDR'], $allowed, true);
}

/** Verifică header-ul X-Api-Key față de api_key din config.json. */
function validateToken() {
    global $config;
    $headers = getallheaders();
    $token = $headers['X-Api-Key'] ?? '';
    return ($config['api_key'] ?? '') !== '' && hash_equals($config['api_key'], $token);
}

/**
 * Execută un request cURL POST. Returnează ['body' => string, 'error' => string].
 * @param string $url     URL destinație
 * @param string $body    Corp request
 * @param array  $headers Headere suplimentare
 */
function curlPost($url, $body, $headers = []) {
    if (!function_exists('curl_init')) {
        return ['body' => '', 'error' => 'cURL nu este disponibil pe acest server'];
    }
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $body,
        CURLOPT_HTTPHEADER     => $headers,
        CURLOPT_TIMEOUT        => 30,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $resp  = curl_exec($ch);
    $error = curl_error($ch);
    curl_close($ch);
    return ['body' => $resp ?: '', 'error' => $error];
}

// === 3. Action routing (înainte de auth pentru ?action=ping) ================
$action = $_GET['action'] ?? '';

// Health check — nu necesită auth
if ($action === 'ping') {
    header('Content-Type: application/json');
    echo json_encode(['pong' => true]);
    exit;
}

// Căutare CIF — date publice ANAF, fără auth; înainte de verificarea IP ca să meargă
// și în spatele unui reverse proxy (acolo REMOTE_ADDR e IP-ul proxy-ului).
if ($action === 'cif') {
    handleAnafCif();
}
// Erorile din pagină: de la orice vizitator, deci tot înainte de verificarea IP
if ($action === 'log') {
    handleJsLog();
}
// Cursul BNR: date publice, ca `cif`
if ($action === 'bnr') {
    handleBnr();
}

// === 4. Auth ================================================================
// IP check: dacă allowed_ips e gol sau conține "*", se sare peste (vezi checkIP()).
if (!checkIP()) {
    header('HTTP/1.1 403 Forbidden');
    header('Content-Type: application/json');
    error_log("Acces interzis pentru IP: " . $_SERVER['REMOTE_ADDR']);
    die(json_encode(['success' => false, 'error' => 'Acces interzis', 'details' => 'IP-ul nu este autorizat']));
}

// ANAF proxy actions: nu necesită X-Api-Key (same-origin implicat prin IP check)
// Upload XML: necesită X-Api-Key
if (!in_array($action, ['validate', 'pdf', 'cif'])) {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET' && empty($config['api_key'])) {
        header('HTTP/1.1 503 Service Unavailable');
        header('Content-Type: application/json');
        die(json_encode(['success' => false, 'error' => 'Upload dezactivat', 'details' => 'Serverul nu are api_key (ANAF_API_KEY sau config.json)']));
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'GET' && !validateToken()) {
        header('HTTP/1.1 401 Unauthorized');
        header('Content-Type: application/json');
        error_log("Token invalid de la IP: " . $_SERVER['REMOTE_ADDR']);
        die(json_encode(['success' => false, 'error' => 'Token invalid', 'details' => 'Autentificare eșuată']));
    }
}

// === 5. ANAF proxy handlers =================================================

/** Standardul ANAF după rădăcina XML: FCN pentru CreditNote, altfel FACT1. */
function anafStandard($xmlContent) {
    return preg_match('/<(?:\w+:)?CreditNote[\s>]/', substr($xmlContent, 0, 2000)) ? 'FCN' : 'FACT1';
}

/**
 * Proxy validare ANAF eFactura.
 * Necesită: "anaf_token": "Bearer XXX" în config.json
 * POST https://api.anaf.ro/prod/FCTEL/rest/validare/FACT1
 */
function handleAnafValidate() {
    global $config;
    $xmlContent = readBody();
    $token = $config['anaf_token'] ?? '';

    $headers = ['Content-Type: text/plain; charset=utf-8'];
    if ($token) {
        $headers[] = "Authorization: Bearer $token";
    }

    // fără token, api.anaf.ro răspunde Unauthorized: folosește ruta publică (ca la PDF)
    $host = $token ? 'https://api.anaf.ro' : 'https://webservicesp.anaf.ro';
    $result = curlPost($host . '/prod/FCTEL/rest/validare/' . anafStandard($xmlContent), $xmlContent, $headers);

    header('Content-Type: application/json');
    if ($result['error']) {
        http_response_code(502);
        echo json_encode(['error' => 'cURL error: ' . $result['error']]);
        exit;
    }
    // Transmite răspunsul ANAF direct — structura: {"Messages": [...]}
    echo $result['body'];
    exit;
}

/**
 * Proxy transformare ANAF XmlToPdf — întoarce PDF binary direct.
 * Doc: https://api.anaf.ro/prod/FCTEL/rest/transformare/{standard}/{novld}
 *   - standard = FACT1 (UBL Invoice / Credit Note)
 *   - novld absent → ANAF validează XML-ul; dacă invalid, întoarce JSON cu erori
 *   - novld = "DA" → skip validare (NEFOLOSIT aici — vrem validare implicită)
 *
 * Endpoint:
 *   - cu anaf_token configurat: api.anaf.ro (OAuth2)
 *   - fără token: webservicesp.anaf.ro (rută publică, fără auth)
 *
 * Răspuns:
 *   - PDF (application/pdf) la succes — body începe cu "%PDF-"
 *   - JSON cu erori validare la eșec (HTTP 200 sau 400)
 *
 * Frontend (anaf.js) detectează tipul după Content-Type și afișează corespunzător.
 */
function handleAnafPdf() {
    global $config;
    $xmlContent = readBody();
    $token = $config['anaf_token'] ?? '';

    $headers = ['Content-Type: text/plain; charset=utf-8'];
    if ($token) {
        $headers[] = "Authorization: Bearer $token";
        $url = 'https://api.anaf.ro/prod/FCTEL/rest/transformare/' . anafStandard($xmlContent);
    } else {
        $url = 'https://webservicesp.anaf.ro/prod/FCTEL/rest/transformare/' . anafStandard($xmlContent);
    }

    $result = curlPost($url, $xmlContent, $headers);

    if ($result['error']) {
        header('Content-Type: application/json');
        http_response_code(502);
        echo json_encode(['error' => 'cURL error: ' . $result['error']]);
        exit;
    }

    $body = $result['body'];

    // Sniff response type — PDF binary începe cu "%PDF-", JSON cu "{".
    if (substr($body, 0, 5) === '%PDF-') {
        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="factura_anaf.pdf"');
        echo $body;
        exit;
    }

    // JSON (erori validare) sau alt răspuns text — pasează către client.
    $trimmed = ltrim($body);
    if ($trimmed !== '' && ($trimmed[0] === '{' || $trimmed[0] === '[')) {
        header('Content-Type: application/json');
        http_response_code(400);
        echo $body;
        exit;
    }

    // Unknown response (HTML error page, etc.)
    header('Content-Type: application/json');
    http_response_code(502);
    echo json_encode(['error' => 'ANAF răspuns neașteptat', 'preview' => substr($body, 0, 200)]);
    exit;
}

/**
 * Proxy lookup contribuabil după CIF prin ANAF.
 * Nu necesită token OAuth — API public ANAF.
 *
 * API utilizat: PlatitorTvaRest v9 (sincron)
 *   POST https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva
 *   Body: [{"cui": <int>, "data": "YYYY-MM-DD"}]
 *   Răspuns direct: {found: [...], notFound: [...]}
 *   Doc: https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/doc_WS_V9.txt
 *
 * Alternativă disponibilă: AsynchWebService v8 (async, batch până la 100 CUI-uri)
 *   Submit : POST https://webservicesp.anaf.ro/AsynchWebService/api/v8/ws/tva → correlationId
 *   Result : GET  https://webservicesp.anaf.ro/AsynchWebService/api/v7/ws/tva?id={correlationId}
 *            (după min. 2s; rezultat disponibil max. 3 zile)
 *   Doc: https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/doc_WS_Async_V8.txt
 *   Potrivit pentru bulk lookup (ex. import multiplu CIF-uri); pentru single CIF la click
 *   user, v9 sincron e preferabil (un singur request, fără polling).
 */
function handleAnafCif() {
    $cif = intval($_GET['cif'] ?? '0');
    if ($cif <= 0) {
        header('Content-Type: application/json');
        http_response_code(400);
        echo json_encode(['error' => 'CIF invalid sau lipsă']);
        exit;
    }

    $today   = date('Y-m-d');
    $payload = json_encode([['cui' => $cif, 'data' => $today]]);
    $headers = ['Content-Type: application/json', 'Accept: application/json'];

    $result = curlPost(
        'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva',
        $payload, $headers
    );

    header('Content-Type: application/json');

    if ($result['error']) {
        http_response_code(502);
        echo json_encode(['error' => 'ANAF indisponibil: ' . $result['error']]);
        exit;
    }

    $data = json_decode($result['body'], true);
    if (!$data || !array_key_exists('found', $data)) {
        http_response_code(502);
        echo json_encode(['error' => 'Răspuns neașteptat ANAF', 'raw' => $result['body']]);
        exit;
    }

    echo json_encode(_normalizeCifResponse($data, $cif));
    exit;
}

/** Normalizează răspunsul ANAF TVA v9 în formatul js/anaf.js. */
function _normalizeCifResponse($data, $cif) {
    $found = $data['found'] ?? [];
    if (empty($found)) {
        return ['found' => false];
    }
    $c  = $found[0];
    $dg = $c['date_generale']      ?? [];
    $as = $c['adresa_sediu_social'] ?? [];
    $tv = $c['inregistrare_scop_Tva'] ?? [];
    $in = $c['stare_inactiv']         ?? [];
    $ti = $c['inregistrare_RTVAI']    ?? [];
    return [
        'found'         => true,
        'denumire'      => $dg['denumire'] ?? '',
        'adresa'        => $dg['adresa']   ?? '',
        'nrRegCom'      => $dg['nrRegCom'] ?? '',
        'cui'           => $dg['cui']      ?? $cif,
        'tvaActiv'      => !empty($tv['scpTVA']),
        'strada'        => trim(($as['sdenumire_Strada'] ?? '') . ' ' . ($as['snumar_Strada'] ?? '')),
        'oras'          => trim(preg_replace('/^(MUN\.|ORS\.|COM\.)\s+/iu', '', $as['sdenumire_Localitate'] ?? '')),
        'judetCod'      => 'RO-' . strtoupper($as['scod_JudetAuto'] ?? ''),
        'codPostal'     => $as['scod_Postal'] ?? '',
        'telefon'       => $dg['telefon'] ?? '',
        'statusEFactura'=> !empty($dg['statusRO_e_Factura']),
        'inactiv'       => !empty($in['statusInactivi']),
        'dataInactivare'=> $in['dataInactivare'] ?? '',
        'dataRadiere'   => $in['dataRadiere'] ?? '',
        'tvaIncasare'   => !empty($ti['statusTvaIncasare']),
    ];
}

// === 6. Rutare acțiuni ANAF =================================================
switch ($action) {
    case 'validate': handleAnafValidate();
    case 'pdf':      handleAnafPdf();
    case 'cif':      handleAnafCif();
}

// === 7. Upload XML (comportament original) ==================================
$uploadDir = dirname(__FILE__) . '/temp/';
if (!file_exists($uploadDir)) {
    mkdir($uploadDir, 0777, true);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        $xmlContent = readBody();
        $validationResult = validateXML($xmlContent);

        if (!$validationResult['valid']) {
            header('Content-Type: application/json');
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'XML invalid', 'details' => $validationResult['errors']]);
            error_log("Validare XML eșuată: " . json_encode($validationResult['errors']));
            exit;
        }

        // vechile se șterg acum (nu doar la un GET); prea multe → refuz, nu umplem discul
        if (cleanupTemp($uploadDir) >= ($config['temp_max_files'] ?? 200)) {
            jsonExit(503, ['success' => false, 'error' => 'Prea multe fișiere în așteptare', 'details' => 'Reîncercați peste câteva minute']);
        }
        // nume aleator (uniqid vine din ceas și se poate ghici; fișierul se citește prin URL)
        $fileName = 'xml_' . bin2hex(random_bytes(12)) . '.xml';
        $filePath = $uploadDir . $fileName;
        if (file_put_contents($filePath, $xmlContent)) {
            header('Content-Type: application/json');
            echo json_encode(['success' => true, 'fileName' => $fileName]);
        } else {
            throw new Exception('Eroare la salvarea fișierului');
        }
    } catch (Exception $e) {
        header('Content-Type: application/json');
        http_response_code(500);
        error_log("Eroare procesare XML: " . $e->getMessage());
        echo json_encode(['success' => false, 'error' => $e->getMessage()]);
    }
    exit;
}

// === 8. Curățare manuală fișiere temporare (?cleanup=xml_XXXX.xml) =========
if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['cleanup'])) {
    $fileName = basename($_GET['cleanup']);
    if (preg_match('/^xml_[a-f0-9]+\.xml$/', $fileName)) {
        $filePath = $uploadDir . $fileName;
        if (file_exists($filePath)) {
            if (unlink($filePath)) {
                header('Content-Type: application/json');
                echo json_encode(['success' => true]);
            } else {
                header('Content-Type: application/json');
                http_response_code(500);
                error_log("Nu s-a putut șterge: " . $filePath);
                echo json_encode(['success' => false, 'error' => 'Nu s-a putut șterge fișierul']);
            }
        } else {
            header('Content-Type: application/json');
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'Fișierul nu există']);
        }
    } else {
        header('Content-Type: application/json');
        http_response_code(400);
        error_log("Nume fișier invalid solicitat: " . $fileName);
        echo json_encode(['success' => false, 'error' => 'Nume fișier invalid']);
    }
    exit;
}

// === 9. Curățare automată fișiere vechi =====================================
cleanupTemp($uploadDir);
?>
