package dev.kore.flagger.rollout

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.OffsetDateTime

class StageRecordRulesTest : ApiTest() {
    @Autowired
    private lateinit var store: StageRecordStore

    @BeforeEach
    fun declareTheFlag() {
        declareFlag("screen")
    }

    private fun record(
        stage: Int = 0,
        verdict: String = "confirmed",
        source: String = "live-run",
        treatedUsers: Int = 1,
        treatedBadUsers: Int = 0,
        controlUsers: Int = 1,
        controlBadUsers: Int = 0,
    ) = StageRecord(
        app = app,
        flag = "screen",
        stage = stage,
        digest = "sha256:aaa",
        verdict = verdict,
        source = source,
        reference = "run-0001",
        treatedUsers = treatedUsers,
        treatedBadUsers = treatedBadUsers,
        controlUsers = controlUsers,
        controlBadUsers = controlBadUsers,
    )

    private fun storedRows(): Int =
        jdbc.sql("SELECT count(*) FROM stage_records WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun refusedNaming(record: StageRecord, field: String) {
        val error = assertThrows(IllegalArgumentException::class.java) { store.insert(record, OffsetDateTime.now()) }
        assertTrue(error.message.orEmpty().contains(field), error.message)
        assertEquals(0, storedRows())
    }

    @Test
    fun `refuses a stage of -1 and stores no row`() {
        refusedNaming(record(stage = -1), "stage")
    }

    @Test
    fun `refuses a verdict other than the three verdicts and stores no row`() {
        refusedNaming(record(verdict = "other"), "verdict")
    }

    @Test
    fun `refuses a source other than the three sources and stores no row`() {
        refusedNaming(record(source = "other"), "source")
    }

    @Test
    fun `refuses treated_bad_users above treated_users and stores no row`() {
        refusedNaming(record(treatedUsers = 1, treatedBadUsers = 2), "treated_bad_users")
    }

    @Test
    fun `refuses control_bad_users above control_users and stores no row`() {
        refusedNaming(record(controlUsers = 1, controlBadUsers = 2), "control_bad_users")
    }

    @Test
    fun `refuses a negative treated_users and stores no row`() {
        refusedNaming(record(treatedUsers = -1, treatedBadUsers = 0), "treated_users")
    }

    @Test
    fun `refuses a negative control_users and stores no row`() {
        refusedNaming(record(controlUsers = -1, controlBadUsers = 0), "control_users")
    }

    @Test
    fun `stores a stage 0 record whose bad counts equal their user counts`() {
        val id = store.insert(record(verdict = "inconclusive", treatedBadUsers = 1, controlBadUsers = 1), OffsetDateTime.now())

        assertTrue(id > 0, "the insert returns the new row id")
        assertEquals(1, storedRows())
    }
}
