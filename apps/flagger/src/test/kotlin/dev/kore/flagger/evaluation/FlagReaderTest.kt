package dev.kore.flagger.evaluation

import dev.kore.flagger.api.ApiTest
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.statement.SqlLogger
import org.jdbi.v3.core.statement.StatementContext
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import java.security.MessageDigest
import java.sql.Types
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.HexFormat
import javax.sql.DataSource

class FlagReaderTest : ApiTest() {
    @Autowired
    private lateinit var reader: FlagReader

    @Autowired
    private lateinit var dataSource: DataSource

    private val flag = "screen"
    private val earlier = Instant.parse("2030-01-01T00:00:00Z")
    private val later = Instant.parse("2030-06-01T00:00:00Z")

    private fun subject(name: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(name.toByteArray())

    private fun hex(name: String): String = HexFormat.of().formatHex(subject(name))

    private fun insertAudience(kind: String, group: String?, name: String, endsAt: Instant) {
        jdbc.sql(
            "INSERT INTO audiences (app, flag, kind, group_name, subject_ref, ends_at, added_by, added_at) " +
                "VALUES (:app, :flag, :kind, :group, :subject, :endsAt, 'reader-test', :addedAt)",
        )
            .param("app", app)
            .param("flag", flag)
            .param("kind", kind)
            .param("group", group, Types.VARCHAR)
            .param("subject", subject(name))
            .param("endsAt", OffsetDateTime.ofInstant(endsAt, ZoneOffset.UTC))
            .param("addedAt", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC))
            .update()
    }

    private fun countStatements(read: (FlagReader) -> Unit): Int {
        var statements = 0
        val jdbi = Jdbi.create(TransactionAwareDataSourceProxy(dataSource))
        jdbi.setSqlLogger(
            object : SqlLogger {
                override fun logAfterExecution(context: StatementContext) {
                    statements++
                }
            },
        )
        read(FlagReader(jdbi))
        return statements
    }

    @Test
    fun `a subject in two groups of one flag keeps the later end when the earlier end is written first`() {
        declareFlag(flag)
        insertAudience("group", "beta", "user-a", earlier)
        insertAudience("group", "gamma", "user-a", later)

        assertEquals(later, reader.snapshot(app, flag)?.groupAudience?.get(hex("user-a")))
    }

    @Test
    fun `a subject in two groups of one flag keeps the later end when the later end is written first`() {
        declareFlag(flag)
        insertAudience("group", "gamma", "user-a", later)
        insertAudience("group", "beta", "user-a", earlier)

        assertEquals(later, reader.snapshot(app, flag)?.groupAudience?.get(hex("user-a")))
    }

    @Test
    fun `two subjects in a group each keep their own end`() {
        declareFlag(flag)
        insertAudience("group", "beta", "user-a", earlier)
        insertAudience("group", "beta", "user-b", later)

        assertEquals(
            mapOf(hex("user-a") to earlier, hex("user-b") to later),
            reader.snapshot(app, flag)?.groupAudience,
        )
    }

    @Test
    fun `a group member whose end lies in the past stays in the group audience`() {
        declareFlag(flag)
        val past = Instant.parse("2020-01-01T00:00:00Z")
        insertAudience("group", "beta", "user-a", past)

        assertEquals(mapOf(hex("user-a") to past), reader.snapshot(app, flag)?.groupAudience)
    }

    @Test
    fun `a user row stays out of the group audience and a group row stays out of the audience`() {
        declareFlag(flag)
        insertAudience("user", null, "user-u", later)
        insertAudience("group", "beta", "user-g", later)

        val snapshot = reader.snapshot(app, flag)

        assertEquals(mapOf(hex("user-u") to later), snapshot?.audience)
        assertEquals(mapOf(hex("user-g") to later), snapshot?.groupAudience)
    }

    @Test
    fun `a flag that does not exist gives no snapshot`() {
        assertNull(reader.snapshot(app, "missing"))
    }

    @Test
    fun `a snapshot of a flag that exists runs three statements`() {
        declareFlag(flag)

        assertEquals(3, countStatements { it.snapshot(app, flag) })
    }

    @Test
    fun `a snapshot of a missing flag runs one statement`() {
        assertEquals(1, countStatements { it.snapshot(app, "missing") })
    }
}
