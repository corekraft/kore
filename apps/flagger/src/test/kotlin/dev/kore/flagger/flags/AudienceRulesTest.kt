package dev.kore.flagger.flags

import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.OffsetDateTime
import java.time.ZoneOffset

class AudienceRulesTest {
    private val reference = ByteArray(AudienceRules.SUBJECT_REF_BYTES) { 1 }

    @Test
    fun `the rule accepts a user row with no group name and a group row with a name`() {
        assertDoesNotThrow { AudienceRules.requireRow("user", null, reference) }
        assertDoesNotThrow { AudienceRules.requireRow("group", "beta", reference) }
    }

    @Test
    fun `the rule refuses a kind other than user and group`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            AudienceRules.requireRow("canary", null, reference)
        }

        assertTrue(error.message.orEmpty().contains("\"user\" or \"group\""), error.message)
    }

    @Test
    fun `the rule refuses a group row with no group name`() {
        assertThrows(IllegalArgumentException::class.java) {
            AudienceRules.requireRow("group", null, reference)
        }
    }

    @Test
    fun `the rule refuses a user row that names a group`() {
        assertThrows(IllegalArgumentException::class.java) {
            AudienceRules.requireRow("user", "g", reference)
        }
    }

    @Test
    fun `the rule refuses a subject hash of 31 bytes and of 33 bytes`() {
        listOf(31, 33).forEach { size ->
            val error = assertThrows(IllegalArgumentException::class.java) {
                AudienceRules.requireRow("user", null, ByteArray(size))
            }

            assertTrue(error.message.orEmpty().contains("$size bytes"), error.message)
        }
    }
}

class AudienceRulesStoreTest : ApiTest() {
    @Autowired
    private lateinit var flagStore: FlagStore

    private val reference = ByteArray(AudienceRules.SUBJECT_REF_BYTES) { 1 }
    private val fresh = ByteArray(AudienceRules.SUBJECT_REF_BYTES) { 2 }
    private val shortReference = ByteArray(31) { 1 }

    private fun now(): OffsetDateTime = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)

    private fun endsAt(): OffsetDateTime = now().plusHours(1)

    private fun audienceRows(): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app").param("app", app).query(Int::class.java).single()

    private fun rowsWithRef(ref: ByteArray): Int =
        jdbc.sql("SELECT count(*) FROM audiences WHERE app = :app AND subject_ref = :ref")
            .param("app", app).param("ref", ref).query(Int::class.java).single()

    @Test
    fun `replaceAudience refuses a 31-byte subject hash and keeps the old user row`() {
        declareFlag("screen")
        flagStore.replaceAudience(app, "screen", reference, endsAt(), false, "lead", now())

        assertThrows(IllegalArgumentException::class.java) {
            flagStore.replaceAudience(app, "screen", shortReference, endsAt(), false, "lead", now())
        }

        assertEquals(1, audienceRows())
        assertEquals(1, rowsWithRef(reference))
    }

    @Test
    fun `replaceGroup refuses a group with a 31-byte member and keeps the old group rows`() {
        declareFlag("screen")
        flagStore.replaceGroup(app, "screen", "beta", listOf(GroupMember(reference, endsAt())), "lead", now())

        assertThrows(IllegalArgumentException::class.java) {
            flagStore.replaceGroup(
                app, "screen", "beta",
                listOf(GroupMember(fresh, endsAt()), GroupMember(shortReference, endsAt())),
                "lead", now(),
            )
        }

        assertEquals(1, audienceRows())
        assertEquals(1, rowsWithRef(reference))
        assertEquals(0, rowsWithRef(fresh))
    }

    @Test
    fun `the migration drops the three audience CHECKs and keeps the group index and the foreign key`() {
        val checks =
            jdbc.sql(
                "SELECT count(*) FROM pg_constraint WHERE conname IN ('audiences_kind_known', 'audiences_group_name_for_group', 'audiences_subject_ref_size')",
            ).query(Int::class.java).single()
        val index =
            jdbc.sql("SELECT count(*) FROM pg_indexes WHERE tablename = 'audiences' AND indexname = 'audiences_one_row_per_group_member'")
                .query(Int::class.java).single()
        val foreignKeys =
            jdbc.sql("SELECT count(*) FROM pg_constraint WHERE conrelid = 'audiences'::regclass AND contype = 'f'").query(Int::class.java).single()

        assertEquals(0, checks)
        assertEquals(1, index)
        assertEquals(1, foreignKeys)
    }
}
