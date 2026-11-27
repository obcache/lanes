<?php
declare(strict_types=1);
namespace Lanes;

// Loaded after the existing LANES bootstrap. No alternate identity or DB credentials.
function managerText(mixed $value, int $max, bool $required = false): string {
    requireThat(is_string($value), 'Invalid text field.');
    $length = preg_match_all('/./us', $value);
    requireThat($length !== false && $length <= $max && (!$required || trim($value) !== ''), 'Invalid text length.');
    return $value;
}
function managerNumber(mixed $value, float $min, float $max, bool $integer = false): float|int {
    requireThat((is_int($value) || is_float($value)) && is_finite((float)$value) && $value >= $min && $value <= $max && (!$integer || is_int($value)), 'Invalid numeric field.');
    return $value;
}
function managerTrack(mixed $value): array {
    requireThat(is_array($value), 'Expected a song.');
    $id = validTrack($value['id'] ?? null);
    managerText($value['title'] ?? null, 200, true);
    managerText($value['artist'] ?? null, 200);
    $duration = managerNumber($value['duration'] ?? null, 0.001, 1800);
    managerNumber($value['bpm'] ?? null, 0, 300);
    requireThat(is_bool($value['favorite'] ?? null), 'Invalid favorite.');
    managerNumber($value['art'] ?? null, 0, 2, true);
    managerText($value['importedAt'] ?? null, 100);
    $metadata = $value['metadata'] ?? null;
    requireThat(is_array($metadata), 'Missing song metadata.');
    managerText($metadata['album'] ?? null, 200);
    requireThat(is_string($metadata['trackNumber'] ?? null) && preg_match('/^(?:\d{1,4}(?:\/\d{1,4})?)?$/D', $metadata['trackNumber']), 'Invalid track number.');
    foreach (['year' => [1000,9999,true], 'duration' => [0.001,86400,false], 'sampleRate' => [1,2000000,true], 'bitrate' => [0.001,100000000,false]] as $key => $range) {
        requireThat(array_key_exists($key, $metadata), 'Missing metadata field.');
        if ($metadata[$key] !== null) managerNumber($metadata[$key], ...$range);
    }
    $art = $metadata['albumArt'] ?? null;
    requireThat(is_string($art) && strlen($art) <= 1000000, 'Invalid cover.');
    if ($art !== '') {
        requireThat(preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#D', $art, $parts) === 1, 'Invalid cover type.');
        $bytes = base64_decode($parts[2], true);
        $size = is_string($bytes) ? @getimagesizefromstring($bytes) : false;
        requireThat(is_array($size) && in_array($size['mime'], ['image/png','image/jpeg','image/webp'], true) && $size[0] <= 4096 && $size[1] <= 4096, 'Invalid cover image.');
    }
    $charts = $value['charts'] ?? null;
    requireThat(is_array($charts), 'Missing difficulty maps.');
    foreach (['beginner'=>3,'normal'=>4,'expert'=>5,'pro'=>5] as $difficulty => $lanes) {
        $chart = $charts[$difficulty] ?? null;
        requireThat(is_array($chart) && ($chart['difficulty'] ?? null) === $difficulty && in_array($chart['version'] ?? null, [1,2], true) && is_array($chart['notes'] ?? null) && array_is_list($chart['notes']) && count($chart['notes']) <= 50000, 'Invalid difficulty map.');
        $last = -1; $ends = [-1,-1,-1,-1,-1];
        foreach ($chart['notes'] as $note) {
            requireThat(is_array($note), 'Invalid note.');
            $time = managerNumber($note['time'] ?? null, 0, $duration);
            $lane = managerNumber($note['lane'] ?? null, 0, $lanes-1, true);
            $hold = 0;
            if (array_key_exists('duration', $note)) {
                requireThat($chart['version'] === 2, 'Holds require chart version 2.');
                $hold = managerNumber($note['duration'], 0.15, 10);
            }
            requireThat($time >= $last && $time > $ends[$lane] && $time + $hold <= $duration, 'Unsorted or overlapping notes.');
            $last = $time; $ends[$lane] = $time + $hold;
        }
    }
    if (isset($value['lyrics'])) {
        $lyrics = $value['lyrics'];
        requireThat(is_array($lyrics) && ($lyrics['version'] ?? null) === 1 && in_array($lyrics['format'] ?? null, ['lrc','srt'], true), 'Invalid lyrics version or format.');
        managerText($lyrics['fileName'] ?? null, 200, true);
        $cues = $lyrics['cues'] ?? null;
        requireThat(is_array($cues) && array_is_list($cues) && count($cues) > 0 && count($cues) <= 5000, 'Invalid lyric lines.');
        $last = -1; $total = 0;
        foreach ($cues as $cue) {
            requireThat(is_array($cue), 'Invalid lyric line.');
            $start = managerNumber($cue['start'] ?? null, 0, $duration);
            requireThat($start < $duration && $start >= $last && array_key_exists('end', $cue), 'Invalid lyric start.');
            if ($cue['end'] !== null) { $end = managerNumber($cue['end'], 0.001, $duration); requireThat($end > $start, 'Invalid lyric end.'); }
            $total += strlen(managerText($cue['text'] ?? null, 1000, true));
            $last = $start;
        }
        requireThat($total <= 1000000, 'Lyrics exceed 1 MB.');
    }
    return $value;
}
function managerAdmin(array $user): void { requireThat(($user['role'] ?? null) === 'admin', 'Administrator access required.', 403); }
function managerAudioPath(array $config, string $id): string {
    requireThat(preg_match('/^[a-f0-9]{64}$/D', $id) === 1, 'Invalid audio ID.');
    return rtrim($config['storage_path'], '/\\') . '/catalog-audio/' . $id;
}
function managerEntry(array $row): array {
    return ['track'=>json_decode($row['track_json'], true, 32, JSON_THROW_ON_ERROR), 'revision'=>(int)$row['revision'], 'deleted'=>(bool)$row['deleted'], 'removeDownloads'=>(bool)$row['remove_downloads'], 'hasAudio'=>(bool)$row['has_audio'], 'updatedAt'=>(int)$row['updated_at']];
}
function managerRevision(array $data): int {
    $revision = $data['expectedRevision'] ?? null;
    requireThat(is_int($revision) && $revision >= 0, 'Supply the current expectedRevision.');
    return $revision;
}
function managerMutate(\PDO $db, array $config, array $user, string $id, string $method, array $data): array {
    managerAdmin($user); validTrack($id); $expected = managerRevision($data);
    if ($method === 'PUT') {
        $track = managerTrack($data['track'] ?? null);
        requireThat($track['id'] === $id, 'Song ID mismatch.');
        $json = json_encode($track, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        requireThat(strlen($json) <= 16000000, 'Song document exceeds 16 MB.');
    } else {
        requireThat(is_bool($data['removeDownloads'] ?? null), 'Choose whether to remove downloaded copies.');
    }
    $db->beginTransaction();
    try {
        $row = query($db, 'SELECT * FROM library_catalog WHERE track_id=?', [$id])->fetch();
        requireThat(($row ? (int)$row['revision'] : 0) === $expected, 'This song changed in another session. Refresh and review before retrying.', 409);
        if ($method === 'DELETE') requireThat(is_array($row) && !$row['deleted'], 'Song is not published.', 404);
        $now = time(); $next = $expected + 1;
        $deleted = $method === 'DELETE' ? 1 : 0;
        $remove = $deleted && $data['removeDownloads'] ? 1 : 0;
        $hasAudio = str_starts_with($id, 'demo-') || is_file(managerAudioPath($config, $id)) ? 1 : 0;
        if ($method === 'PUT') requireThat($hasAudio === 1, 'Upload the original audio before publishing.');
        if ($row) {
            $statement = query($db, 'UPDATE library_catalog SET track_json=?,revision=?,deleted=?,remove_downloads=?,has_audio=?,updated_at=? WHERE track_id=? AND revision=?', [$method === 'PUT' ? $json : $row['track_json'],$next,$deleted,$remove,$hasAudio,$now,$id,$expected]);
            requireThat($statement->rowCount() === 1, 'Concurrent catalog change. Refresh and retry.', 409);
        } else {
            query($db, 'INSERT INTO library_catalog(track_id,track_json,revision,deleted,remove_downloads,has_audio,updated_at) VALUES(?,?,?,?,?,?,?)', [$id,$json,$next,0,0,$hasAudio,$now]);
        }
        query($db, 'INSERT INTO library_catalog_events(track_id,revision,actor_id,action,remove_downloads,created_at) VALUES(?,?,?,?,?,?)', [$id,$next,$user['id'],$method === 'DELETE' ? 'remove' : ($row && $row['deleted'] ? 'restore' : 'publish'),$remove,$now]);
        $db->commit(); return ['ok'=>true,'revision'=>$next];
    } catch (\Throwable $error) {
        if ($db->inTransaction()) $db->rollBack();
        if ($error instanceof \PDOException && str_starts_with((string)$error->getCode(), '23')) throw new HttpError(409, 'Concurrent catalog change. Refresh and retry.');
        throw $error;
    }
}
function managerRoute(\PDO $db, array $config, array $user, string $route, string $method): void {
    if ($route === '/catalog' && $method === 'GET') {
        $rows = query($db, 'SELECT * FROM library_catalog ORDER BY updated_at,track_id LIMIT 2001')->fetchAll();
        requireThat(count($rows) <= 2000, 'Catalog exceeds the current 2,000-song limit.', 413);
        echo json_encode(['schemaVersion'=>1,'entries'=>array_map(__NAMESPACE__.'\\managerEntry',$rows),'role'=>$user['role']], JSON_THROW_ON_ERROR); return;
    }
    requireThat(preg_match('#^/catalog/(demo-[a-z]+|[a-f0-9]{64})(/audio)?$#D', $route, $matches) === 1, 'Unknown manager endpoint.', 404);
    $id = $matches[1];
    if (isset($matches[2])) {
        requireThat(in_array($method,['GET','PUT'],true), 'Method not allowed.', 405);
        if ($method === 'PUT') managerAdmin($user);
        $file = managerAudioPath($config, $id);
        if ($method === 'GET') {
            $entry = query($db,'SELECT deleted FROM library_catalog WHERE track_id=?',[$id])->fetch();
            requireThat(is_array($entry) && !$entry['deleted'] && is_file($file), 'Audio is unavailable.', 404);
            header('Content-Type: application/octet-stream'); header('Content-Length: '.filesize($file)); header('Content-Disposition: attachment; filename="'.$id.'.audio"'); readfile($file); return;
        }
        requireThat(strtolower($_SERVER['CONTENT_TYPE'] ?? '') === 'application/octet-stream', 'Use application/octet-stream.',415);
        $folder = dirname($file); if(!is_dir($folder)) mkdir($folder,0700,true);
        $temporary = tempnam($folder, 'upload-');
        try {
            $input=fopen('php://input','rb'); $output=fopen($temporary,'wb');
            requireThat(is_resource($input) && is_resource($output), 'Could not open upload.',500);
            try { $size=stream_copy_to_stream($input,$output,100*1024*1024+1); } finally { fclose($input);fclose($output); }
            requireThat($size > 0 && $size <= 100*1024*1024, 'Audio must be smaller than 100 MB.',413);
            requireThat(hash_equals($id,hash_file('sha256',$temporary)), 'Audio checksum does not match the song ID.');
            $mime=(new \finfo(FILEINFO_MIME_TYPE))->file($temporary);
            requireThat(is_string($mime) && (str_starts_with($mime,'audio/') || in_array($mime,['application/ogg','video/mp4'],true)), 'Unsupported audio container.');
            requireThat(rename($temporary,$file), 'Could not store audio.',500); chmod($file,0600);
            echo '{"ok":true}';
        } finally { if(is_file($temporary)) unlink($temporary); }
        return;
    }
    requireThat(in_array($method,['PUT','DELETE'],true), 'Method not allowed.',405);
    managerAdmin($user);
    echo json_encode(managerMutate($db,$config,$user,$id,$method,jsonBody()),JSON_THROW_ON_ERROR);
}
