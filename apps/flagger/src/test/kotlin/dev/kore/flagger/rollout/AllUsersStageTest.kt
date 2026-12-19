package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.evaluation.FlagReader
import dev.kore.flagger.flags.FlagStore
import dev.kore.flagger.support.TestDatabase
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doThrow
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import java.time.Duration
import java.util.UUID

class AllUsersStageTest : ApiTest() {
    @MockitoSpyBean
    private lateinit var reader: FlagReader

    @Autowired
    private lateinit var flagStore: FlagStore

    private val flag = "all-" + UUID.randomUUID().toString().take(8)

    private fun declareAtStage(stage: Int, source: String = "service", flag: String = this.flag) {
        declareFlag(flag, source = source, app = EVALUATED_APP)
        setStage(flag, stage)
    }

    private fun setStage(flag: String, stage: Int) {
        jdbc.sql("UPDATE flags SET stage = :stage WHERE app = :app AND flag = :flag")
            .param("stage", stage).param("app", EVALUATED_APP).param("flag", flag)
            .update()
    }

    private fun answer(result: org.springframework.test.web.servlet.MvcResult) =
        Triple(result.json().path("value").asBoolean(), result.json().path("reason").stringValue(), result.json().path("variant").stringValue())

    @Test
    fun `a staged flag at stage 4 reads on for a key that no audience holds`() {
        declareAtStage(4)

        val result = evaluate(flag, "user-b")

        assertEquals(200, result.status())
        assertEquals("""{"key":"$flag","value":true,"reason":"TARGETING_MATCH","variant":"on"}""", result.text())
    }

    @Test
    fun `a staged flag at stage 4 reads on when the request has no targeting key`() {
        declareAtStage(4)

        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, null)))
    }

    @Test
    fun `a staged flag at stage 4 reads on when the targeting key is blank`() {
        declareAtStage(4)

        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, "")))
    }

    @Test
    fun `a staged flag at stage 3 reads off with no targeting key and for a key that no audience holds`() {
        declareAtStage(3)

        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, null)))
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-b")))
    }

    @Test
    fun `the store accepts stage 4 and refuses stage 5 and stage -1`() {
        declareAtStage(0)

        setStage(flag, 4)
        assertThrows(IllegalArgumentException::class.java) { flagStore.setStage(EVALUATED_APP, flag, 5, null, 1L) }
        assertThrows(IllegalArgumentException::class.java) { flagStore.setStage(EVALUATED_APP, flag, -1, null, 1L) }
        assertEquals(4, jdbc.sql("SELECT stage FROM flags WHERE app = :app AND flag = :flag").param("app", EVALUATED_APP).param("flag", flag).query(Int::class.java).single())
    }

    @Test
    fun `the migration keeps the rows at stages 0 to 3 and then accepts a row at stage 4`() {
        val schema = "stage_range_" + UUID.randomUUID().toString().replace("-", "").take(12)
        val dataSource = TestDatabase.dataSource()
        dataSource.connection.use { it.createStatement().use { s -> s.execute("CREATE SCHEMA $schema") } }
        try {
            Flyway.configure().dataSource(dataSource).schemas(schema).locations("classpath:db/migration")
                .table("schema_migrations").target(org.flywaydb.core.api.MigrationVersion.fromVersion("11")).load().migrate()
            dataSource.connection.use { conn ->
                conn.schema = schema
                (0..3).forEach { stage ->
                    conn.prepareStatement(
                        "INSERT INTO flags (app, flag, kind, owner, safety_pattern, expires_on, digest, stage, declared_at) " +
                            "VALUES (?, ?, 'staged', 'owner', 'dark-launch', '2099-01-01', 'sha256:aaa', ?, now())",
                    ).use { insert ->
                        insert.setString(1, "migration-app")
                        insert.setString(2, "stage-$stage")
                        insert.setInt(3, stage)
                        insert.executeUpdate()
                    }
                }
            }

            Flyway.configure().dataSource(dataSource).schemas(schema).locations("classpath:db/migration")
                .table("schema_migrations").load().migrate()

            dataSource.connection.use { conn ->
                conn.schema = schema
                val stages = conn.createStatement().use { s ->
                    s.executeQuery("SELECT flag, stage FROM flags ORDER BY flag").use { rs ->
                        generateSequence { if (rs.next()) rs.getString(1) to rs.getInt(2) else null }.toList()
                    }
                }
                assertEquals(listOf("stage-0" to 0, "stage-1" to 1, "stage-2" to 2, "stage-3" to 3), stages)
                conn.prepareStatement(
                    "INSERT INTO flags (app, flag, kind, owner, safety_pattern, expires_on, digest, stage, declared_at) " +
                        "VALUES ('migration-app', 'stage-4', 'staged', 'owner', 'dark-launch', '2099-01-01', 'sha256:aaa', 4, now())",
                ).use { it.executeUpdate() }
            }
        } finally {
            dataSource.connection.use { it.createStatement().use { s -> s.execute("DROP SCHEMA $schema CASCADE") } }
        }
    }

    @Test
    fun `a return to stage 0 from stage 4 gives 200, and the read then answers off`() {
        declareAtStage(4)

        val result = returnFlag(flag, 1, 0, app = EVALUATED_APP)

        assertEquals(200, result.status(), result.text())
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, "user-b")))
        assertEquals(Triple(false, "DEFAULT", "off"), answer(evaluate(flag, null)))
    }

    @Test
    fun `a failed read keeps the last good stage 4 answer for 15 minutes as STALE, then answers as for an unreadable flag`() {
        declareAtStage(4)
        assertEquals(Triple(true, "TARGETING_MATCH", "on"), answer(evaluate(flag, "user-b")))
        doThrow(IllegalStateException("database is gone")).`when`(reader).snapshot(EVALUATED_APP, flag)

        moveClock(Duration.ofMinutes(14))
        assertEquals(Triple(true, "STALE", "on"), answer(evaluate(flag, null)))

        moveClock(Duration.ofMinutes(2))
        val unreadable = evaluate(flag, null)
        assertEquals(500, unreadable.status())
        assertEquals("GENERAL", unreadable.json().path("errorCode").stringValue())
    }

    @Test
    fun `a stage 4 flag with source file still answers as not found`() {
        declareAtStage(4, source = "file")

        val result = evaluate(flag, "user-b")

        assertEquals(404, result.status())
        assertEquals("FLAG_NOT_FOUND", result.json().path("errorCode").stringValue())
    }

    @Test
    fun `the snapshot names the kind of a staged flag`() {
        declareAtStage(4)

        assertEquals("staged", reader.snapshot(EVALUATED_APP, flag)?.kind)
    }
}
