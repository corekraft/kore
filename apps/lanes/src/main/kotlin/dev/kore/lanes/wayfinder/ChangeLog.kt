package dev.kore.lanes.wayfinder

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import dev.kore.lanes.api.ErrorBody
import java.time.Clock
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.transaction.support.TransactionTemplate

data class StoredChange(
    val version: Long,
    val kind: String,
    val body: Map<String, Any?>,
    val caller: String,
    val recordedAt: String,
)

interface ChangeLog {
    fun append(kind: String, body: Map<String, Any?>, caller: String): StoredChange

    fun read(upToVersion: Long): List<StoredChange>

    fun lastVersion(): Long
}

class InMemoryChangeLog(private val clock: Clock) : ChangeLog {
    private val changes = mutableListOf<StoredChange>()

    @Synchronized
    override fun append(kind: String, body: Map<String, Any?>, caller: String): StoredChange {
        val stored = StoredChange(changes.size + 1L, kind, body, caller, clock.instant().toString())
        changes.add(stored)
        return stored
    }

    @Synchronized
    override fun read(upToVersion: Long): List<StoredChange> = changes.filter { it.version <= upToVersion }

    @Synchronized
    override fun lastVersion(): Long = changes.size.toLong()
}

class PostgresChangeLog(private val jdbc: JdbcTemplate, private val clock: Clock) : ChangeLog {
    private val json = ObjectMapper()
    private val transactions: TransactionTemplate by lazy {
        val dataSource = jdbc.dataSource
            ?: throw IllegalStateException(
                "The Wayfinder change log needs a database, but the JdbcTemplate has no DataSource. Set the Lanes database with spring.datasource.url.",
            )
        TransactionTemplate(DataSourceTransactionManager(dataSource))
    }

    override fun append(kind: String, body: Map<String, Any?>, caller: String): StoredChange =
        transactions.execute {
            jdbc.execute(LOCK_SQL)
            val version = jdbc.queryForObject(NEXT_VERSION_SQL, Long::class.java)!!
            val recordedAt = clock.instant().toString()
            jdbc.update(INSERT_SQL, version, kind, json.writeValueAsString(body), caller, recordedAt)
            StoredChange(version, kind, body, caller, recordedAt)
        }!!

    override fun read(upToVersion: Long): List<StoredChange> = jdbc.query(READ_SQL, changeRow, upToVersion)

    override fun lastVersion(): Long = jdbc.queryForObject(LAST_VERSION_SQL, Long::class.java)!!

    private val changeRow =
        RowMapper { rs, _ ->
            StoredChange(
                version = rs.getLong("version"),
                kind = rs.getString("kind"),
                body = json.readValue(rs.getString("body"), object : TypeReference<Map<String, Any?>>() {}),
                caller = rs.getString("caller"),
                recordedAt = rs.getString("recorded_at"),
            )
        }

    companion object {
        private const val LOCK_SQL = "LOCK TABLE wayfinder_changes IN EXCLUSIVE MODE"
        private const val NEXT_VERSION_SQL = "SELECT COALESCE(MAX(version), 0) + 1 FROM wayfinder_changes"
        private const val LAST_VERSION_SQL = "SELECT COALESCE(MAX(version), 0) FROM wayfinder_changes"
        private const val INSERT_SQL =
            "INSERT INTO wayfinder_changes (version, kind, body, caller, recorded_at) VALUES (?, ?, CAST(? AS jsonb), ?, ?)"
        private const val READ_SQL =
            "SELECT version, kind, CAST(body AS text) AS body, caller, recorded_at FROM wayfinder_changes WHERE version <= ? ORDER BY version"
    }
}

class ChangeLogUnavailable(val error: ErrorBody) : RuntimeException(error.message)

class NoDatabaseChangeLog : ChangeLog {
    override fun append(kind: String, body: Map<String, Any?>, caller: String): StoredChange = throw unavailable()

    override fun read(upToVersion: Long): List<StoredChange> = throw unavailable()

    override fun lastVersion(): Long = throw unavailable()

    private fun unavailable() =
        ChangeLogUnavailable(
            ErrorBody(
                code = "not-enabled",
                message = "No Lanes database is set, so the Wayfinder change log has no storage. Set spring.datasource.url to the Lanes database.",
                next = "Start Lanes with spring.datasource.url set to the Lanes database, then call the route again.",
            ),
        )
}

fun changeLogOf(jdbc: JdbcTemplate?, clock: Clock): ChangeLog =
    if (jdbc == null || jdbc.dataSource == null) NoDatabaseChangeLog() else PostgresChangeLog(jdbc, clock)

@Configuration(proxyBeanMethods = false)
class ChangeLogConfiguration {
    @Bean
    fun changeLog(jdbc: ObjectProvider<JdbcTemplate>): ChangeLog = changeLogOf(jdbc.getIfAvailable(), Clock.systemUTC())
}
