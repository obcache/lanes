<?php
declare(strict_types=1);
namespace Lanes;
require_once __DIR__ . "/library-manager.php";

function publishedTrack(\PDO $db, string $id): array
{
    $row = query(
        $db,
        "SELECT track_json,revision FROM library_catalog WHERE track_id=? AND deleted=0 AND has_audio=1",
        [$id],
    )->fetch();
    requireThat(
        is_array($row),
        "This song is not in the published server library. Your result remains local.",
        409,
    );
    return [
        "track" => managerTrack(
            json_decode($row["track_json"], true, 32, JSON_THROW_ON_ERROR),
        ),
        "revision" => (int) $row["revision"],
    ];
}
function catalogChartFingerprint(array $chart): string
{
    // One server-side representation, independent of client JSON key order / numeric spelling.
    $notes = [];
    foreach ($chart["notes"] as $note) {
        $item = [
            "time" => (float) $note["time"],
            "lane" => (int) $note["lane"],
        ];
        if (array_key_exists("duration", $note)) {
            $item["duration"] = (float) $note["duration"];
        }
        $notes[] = $item;
    }
    return hash(
        "sha256",
        json_encode(
            [
                "version" => (int) $chart["version"],
                "difficulty" => $chart["difficulty"],
                "notes" => $notes,
            ],
            JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR,
        ),
    );
}
function requirePublishedChart(\PDO $db, array $registered): string
{
    $published = publishedTrack($db, $registered["track_id"]);
    $expected = $published["track"]["charts"][$registered["difficulty"]];
    $received = json_decode(
        $registered["chart_json"],
        true,
        32,
        JSON_THROW_ON_ERROR,
    );
    requireThat(
        abs((float) $registered["duration"] - $published["track"]["duration"]) <
            0.000001 &&
            hash_equals(
                catalogChartFingerprint($expected),
                catalogChartFingerprint($received),
            ),
        "This map differs from the current server library. Sync its published version to join the leaderboard.",
        409,
    );
    return catalogChartFingerprint($expected);
}
