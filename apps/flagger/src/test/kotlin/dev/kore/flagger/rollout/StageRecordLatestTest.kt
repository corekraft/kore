package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.changes.ChangeLog
import dev.kore.flagger.changes.ChangeRow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import tools.jackson.databind.json.JsonMapper
import java.time.OffsetDateTime
import java.util.UUID

class StageRecordLatestTest : ApiTest() {
    @Autowired
    private lateinit var stageRecords: StageRecordStore

    @Autowired
    private lateinit var log: ChangeLog

    private val flagName = "screen"
    private val digest = "sha256:aaa"
    private val platform = Caller("platform-agent-test", Role.PLATFORM_AGENT, null)

    private fun record(stage: Int = 0, digest: String = this.digest): Long =
        jdbc.sql(
            "INSERT INTO stage_records (app, flag, stage, digest, verdict, source, reference, " +
                "treated_users, treated_bad_users, control_users, control_bad_users, recorded_at) " +
                "VALUES (:app, :flag, :stage, :digest, 'confirmed', 'live-run', 'run-0001', 40, 0, 38, 1, now()) RETURNING id",
        )
            .param("app", app)
            .param("flag", flagName)
            .param("stage", stage)
            .param("digest", digest)
            .query(Long::class.java)
            .single()

    private fun change(
        kind: String,
        fromStage: Int? = null,
        toStage: Int? = null,
        response: String = "{}",
    ) {
        log.append(
            ChangeRow(
                app = app,
                flag = flagName,
                kind = kind,
                at = OffsetDateTime.now(),
                caller = platform,
                reason = "record the $kind of the latest test",
                proofJson = null,
                audienceCount = null,
                fromStage = fromStage,
                toStage = toStage,
                revisionAfter = 1,
                idempotencyKey = "$kind-${UUID.randomUUID()}",
                requestHash = "hash-$kind",
                responseStatus = 200,
                responseJson = response,
            ),
        )
    }

    private fun recordChange(recordId: Long) = change("stage-record", response = """{"id":$recordId}""")

    private fun latest(stage: Int = 0, digest: String = this.digest) = stageRecords.latest(app, flagName, stage, digest)

    @Test
    fun `a stage record whose change comes after the last stage move is the latest record`() {
        declareFlag(flagName)
        val id = record()
        recordChange(id)

        assertEquals(StoredStageRecord(id, "live-run", "run-0001", digest, "confirmed"), latest())
    }

    @Test
    fun `a stage record whose change comes before a stage move is not the latest record`() {
        declareFlag(flagName)
        val id = record()
        recordChange(id)
        change("advance", fromStage = 0, toStage = 1)

        assertNull(latest())
    }

    @Test
    fun `a change with equal from and to stages does not hide a stage record`() {
        declareFlag(flagName)
        val id = record()
        recordChange(id)
        change("audience", fromStage = 0, toStage = 0)
        change("retry", fromStage = 0, toStage = 0)

        assertEquals(id, latest()?.id)
    }

    @Test
    fun `a change with no from stage and a to stage counts as a stage move`() {
        declareFlag(flagName)
        val id = record()
        recordChange(id)
        change("declare", fromStage = null, toStage = 0)

        assertNull(latest())
    }

    @Test
    fun `of two stage records with the same digest, the one with the larger id is the latest`() {
        declareFlag(flagName)
        val first = record()
        recordChange(first)
        val second = record()
        recordChange(second)

        assertEquals(second, latest()?.id)
    }

    @Test
    fun `a stage record with another digest or another stage is never the latest record`() {
        declareFlag(flagName)
        val first = record()
        recordChange(first)
        recordChange(record(digest = "sha256:bbb"))
        val otherStage = record(stage = 1)
        recordChange(otherStage)

        assertEquals(first, latest()?.id)
        assertEquals(otherStage, latest(stage = 1)?.id)
    }

    @Test
    fun `a stage record with no stage-record change is not the latest record`() {
        declareFlag(flagName)
        record()

        assertNull(latest())
    }

    @Test
    fun `a stage-record change that holds the record id as a string counts`() {
        declareFlag(flagName)
        val id = record()
        change("stage-record", response = """{"id":"$id"}""")

        assertEquals(id, latest()?.id)
    }

    @Test
    fun `a stage record with two changes counts when a later one comes after the last stage move`() {
        declareFlag(flagName)
        val id = record()
        recordChange(id)
        change("advance", fromStage = 0, toStage = 1)
        recordChange(id)

        assertEquals(id, latest()?.id)
    }
}

class StageRecordLatestRulesTest {
    private val mapper = JsonMapper.builder().build()

    @Test
    fun `the last stage move is the largest id of a change that moves the stage`() {
        val changes =
            listOf(
                StageChange(id = 1, fromStage = null, toStage = 0),
                StageChange(id = 2, fromStage = 0, toStage = 1),
                StageChange(id = 3, fromStage = 1, toStage = 1),
            )

        assertEquals(2L, StageRecordStore.lastStageMove(changes))
    }

    @Test
    fun `a change whose from and to stages are equal is not a stage move`() {
        assertEquals(0L, StageRecordStore.lastStageMove(listOf(StageChange(id = 5, fromStage = 1, toStage = 1))))
    }

    @Test
    fun `a change with a from stage and no to stage is not a stage move`() {
        assertEquals(0L, StageRecordStore.lastStageMove(listOf(StageChange(id = 5, fromStage = 0, toStage = null))))
    }

    @Test
    fun `a change with no from stage and a to stage is a stage move`() {
        assertEquals(5L, StageRecordStore.lastStageMove(listOf(StageChange(id = 5, fromStage = null, toStage = 0))))
    }

    @Test
    fun `the change id of a record is the largest id of a change that names the record`() {
        val changes =
            listOf(
                StageRecordChange(id = 4, response = mapper.readTree("""{"id":7}""")),
                StageRecordChange(id = 9, response = mapper.readTree("""{"id":7}""")),
                StageRecordChange(id = 6, response = mapper.readTree("""{"id":8}""")),
            )

        assertEquals(mapOf("7" to 9L, "8" to 6L), StageRecordStore.changeIdOf(changes))
    }

    @Test
    fun `a record id matches a change whose id is a string of the same digits`() {
        val changes = listOf(StageRecordChange(id = 4, response = mapper.readTree("""{"id":"7"}""")))

        assertEquals(mapOf("7" to 4L), StageRecordStore.changeIdOf(changes))
    }

    @Test
    fun `a change with no id field names no record`() {
        val changes = listOf(StageRecordChange(id = 4, response = mapper.readTree("""{"other":7}""")))

        assertEquals(emptyMap<String, Long>(), StageRecordStore.changeIdOf(changes))
    }
}
