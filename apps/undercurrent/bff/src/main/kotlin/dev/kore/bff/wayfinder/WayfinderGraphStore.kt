package dev.kore.bff.wayfinder

import javax.sql.DataSource
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.JdbiException

internal const val WAYFINDER_DATABASE_DOWN =
    "The records database is down. Send the graph again in a minute."

private const val UPSERT =
    "INSERT INTO wayfinder_graph (singleton, version, body) VALUES (TRUE, :version, :body) " +
        "ON CONFLICT (singleton) DO UPDATE SET version = EXCLUDED.version, body = EXCLUDED.body " +
        "WHERE wayfinder_graph.version < EXCLUDED.version"

private const val NEWEST = "SELECT version, body FROM wayfinder_graph"

sealed interface PutResult {
    data class Stored(val version: Long) : PutResult

    data class Kept(val version: Long) : PutResult

    data class Unavailable(val reason: String) : PutResult
}

data class StoredGraph(
    val version: Long,
    val body: String,
)

class WayfinderGraphStore(dataSource: DataSource) {
    private val jdbi: Jdbi = Jdbi.create(dataSource)

    fun put(
        version: Long,
        body: String,
    ): PutResult =
        try {
            val written =
                jdbi.withHandle<Int, RuntimeException> { handle ->
                    handle
                        .createUpdate(UPSERT)
                        .bind("version", version)
                        .bind("body", body)
                        .execute()
                }
            if (written == 1) {
                PutResult.Stored(version)
            } else {
                PutResult.Kept(newest()?.version ?: version)
            }
        } catch (_: JdbiException) {
            PutResult.Unavailable(WAYFINDER_DATABASE_DOWN)
        }

    fun newest(): StoredGraph? =
        jdbi.withHandle<StoredGraph?, RuntimeException> { handle ->
            handle
                .createQuery(NEWEST)
                .mapToMap()
                .findOne()
                .map { StoredGraph((it["version"] as Number).toLong(), it["body"] as String) }
                .orElse(null)
        }
}
