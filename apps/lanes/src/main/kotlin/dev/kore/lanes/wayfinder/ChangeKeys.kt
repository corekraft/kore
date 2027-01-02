package dev.kore.lanes.wayfinder

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import dev.kore.lanes.api.ErrorBody
import java.security.MessageDigest
import java.time.Clock
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.transaction.support.TransactionTemplate

sealed interface KeyedAppend {
    data class Stored(val change: StoredChange) : KeyedAppend

    data class Replayed(val change: StoredChange) : KeyedAppend

    data class Refused(val error: ErrorBody) : KeyedAppend
}

object BodyFingerprint {
    private val json = ObjectMapper().configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true)

    fun of(body: Map<String, Any?>): String =
        MessageDigest.getInstance("SHA-256")
            .digest(json.writeValueAsBytes(body))
            .joinToString("") { "%02x".format(it) }
}

class ChangeKeys(private val jdbc: JdbcTemplate, private val clock: Clock) {
    private val changes = PostgresChangeLog(jdbc, clock)

    private val transactions: TransactionTemplate by lazy {
        val dataSource = jdbc.dataSource
            ?: throw IllegalStateException(
                "The Wayfinder change keys need a database, but the JdbcTemplate has no DataSource. Set the Lanes database with spring.datasource.url.",
            )
        TransactionTemplate(DataSourceTransactionManager(dataSource))
    }

    fun append(key: String, kind: String, body: Map<String, Any?>, caller: String): KeyedAppend {
        if (key.isBlank()) return KeyedAppend.Refused(blankKey())
        val fingerprint = BodyFingerprint.of(linkedMapOf("kind" to kind, "body" to body, "caller" to caller))
        return transactions.execute<KeyedAppend> {
            jdbc.execute(LOCK_SQL)
            val known = jdbc.query(FIND_KEY_SQL, keyRow, key).firstOrNull()
            when {
                known == null -> {
                    val stored = changes.append(kind, body, caller)
                    jdbc.update(INSERT_KEY_SQL, key, stored.version, fingerprint)
                    KeyedAppend.Stored(stored)
                }
                known.bodyHash == fingerprint -> KeyedAppend.Replayed(changes.read(upToVersion = known.version).last())
                else -> KeyedAppend.Refused(keyReused(key))
            }
        }
    }

    private data class KnownKey(val version: Long, val bodyHash: String)

    private val keyRow =
        RowMapper { rs, _ -> KnownKey(rs.getLong("version"), rs.getString("body_hash")) }

    private fun blankKey() =
        ErrorBody(
            code = "key-empty",
            message = "The change has no key. Each change needs a key of at least one character.",
            next = "Send the change again with a non-blank key, such as a new UUID.",
        )

    private fun keyReused(key: String) =
        ErrorBody(
            code = "key-reused",
            message = "The key `$key` was already used for another change with a different kind, body or caller. The version did not change.",
            next = "To make a new change, send it with a new key. To repeat the first change, send the same kind, body and caller with the same key.",
        )

    companion object {
        private const val LOCK_SQL = "LOCK TABLE wayfinder_changes IN EXCLUSIVE MODE"
        private const val FIND_KEY_SQL =
            "SELECT version, body_hash FROM wayfinder_change_keys WHERE change_key = ?"
        private const val INSERT_KEY_SQL =
            "INSERT INTO wayfinder_change_keys (change_key, version, body_hash) VALUES (?, ?, ?)"
    }
}
