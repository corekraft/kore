package dev.kore.lanes.wayfinder

import dev.kore.lanes.lane_records.LaneRecordsDatabase
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Collections
import java.util.concurrent.CountDownLatch
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.JdbcTemplate

class ChangeKeysTest {
    private val clock = Clock.fixed(Instant.parse("2027-01-02T10:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `makes one change when the same key is sent two times at the same time`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        val start = CountDownLatch(1)
        val answers = Collections.synchronizedList(mutableListOf<KeyedAppend>())
        val callers =
            (1..2).map {
                Thread {
                    start.await()
                    answers.add(keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L))
                }
            }
        callers.forEach { it.start() }
        start.countDown()
        callers.forEach { it.join() }

        assertThat(answers.map { versionOf(it) }).containsExactly(1L, 1L)
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)
    }

    @Test
    fun `gives the first version again when the same key comes with the same body`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)

        val first = keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)
        val again = keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)

        assertThat(first).isInstanceOf(KeyedAppend.Stored::class.java)
        assertThat(again).isInstanceOf(KeyedAppend.Replayed::class.java)
        assertThat(versionOf(again)).isEqualTo(1L)
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)
    }

    @Test
    fun `gives the first version again when its key is sent after a second key, and keeps the second as newest`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)
        keys.append("key-2", "goal", mapOf("title" to "second"), "owner", 1L)

        val again = keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)

        assertThat(again).isInstanceOf(KeyedAppend.Replayed::class.java)
        assertThat(versionOf(again)).isEqualTo(1L)
        assertThat(PostgresChangeLog(jdbc, clock).lastVersion()).isEqualTo(2L)
        assertThat(storedRowCount(jdbc)).isEqualTo(2L)
    }

    @Test
    fun `refuses an old request that was never stored when a newer change came first, and names the current version`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)

        val stale = keys.append("key-2", "goal", mapOf("title" to "second"), "owner", 0L)

        assertThat(stale).isInstanceOf(KeyedAppend.Refused::class.java)
        val error = (stale as KeyedAppend.Refused).error
        assertThat(error.code).isEqualTo("version-stale")
        assertThat(error.message).contains("version 0").contains("version 1")
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)

        val current = keys.append("key-2", "goal", mapOf("title" to "second"), "owner", 1L)

        assertThat(versionOf(current)).isEqualTo(2L)
        assertThat(storedRowCount(jdbc)).isEqualTo(2L)
    }

    @Test
    fun `keeps no change when the key cannot be stored, and a retry makes one change`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        jdbc.execute(
            "CREATE FUNCTION refuse_boom_key() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'boom'; END \$\$",
        )
        jdbc.execute(
            "CREATE TRIGGER refuse_boom_key BEFORE INSERT ON wayfinder_change_keys FOR EACH ROW WHEN (NEW.change_key = 'boom') EXECUTE FUNCTION refuse_boom_key()",
        )

        assertThatThrownBy { keys.append("boom", "goal", emptyMap(), "owner", 0L) }
            .isInstanceOf(DataAccessException::class.java)
        assertThat(storedRowCount(jdbc)).isEqualTo(0L)

        jdbc.execute("DROP TRIGGER refuse_boom_key ON wayfinder_change_keys")
        val retried = keys.append("boom", "goal", emptyMap(), "owner", 0L)

        assertThat(retried).isInstanceOf(KeyedAppend.Stored::class.java)
        assertThat(versionOf(retried)).isEqualTo(1L)
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)
    }

    @Test
    fun `refuses a reused key with another body as key-reused and keeps the version`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)

        val refused = keys.append("key-1", "goal", mapOf("title" to "second"), "owner", 0L)

        assertThat(refused).isInstanceOf(KeyedAppend.Refused::class.java)
        val error = (refused as KeyedAppend.Refused).error
        assertThat(error.code).isEqualTo("key-reused")
        assertThat(error.message).contains("key-1")
        assertThat(error.next).isNotBlank()
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)
    }

    @Test
    fun `refuses a blank key, names the field to send and stores no change`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)

        val refused = keys.append(" ", "goal", emptyMap(), "owner", 0L)

        assertThat(refused).isInstanceOf(KeyedAppend.Refused::class.java)
        assertThat((refused as KeyedAppend.Refused).error.code).isEqualTo("key-empty")
        assertThat(refused.error.next).contains("key")
        assertThat(storedRowCount(jdbc)).isEqualTo(0L)
    }

    @Test
    fun `refuses the same key from another caller as key-reused and stores no change for it`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val keys = ChangeKeys(jdbc, clock)
        keys.append("key-1", "goal", mapOf("title" to "first"), "owner", 0L)

        val refused = keys.append("key-1", "goal", mapOf("title" to "first"), "agent", 0L)

        assertThat(refused).isInstanceOf(KeyedAppend.Refused::class.java)
        val error = (refused as KeyedAppend.Refused).error
        assertThat(error.code).isEqualTo("key-reused")
        assertThat(error.message).contains("caller")
        assertThat(error.next).contains("same kind, body, caller and expected version")
        assertThat(storedRowCount(jdbc)).isEqualTo(1L)
    }

    @Test
    fun `gives the same fingerprint to one body whatever the order of its keys`() {
        val one = linkedMapOf<String, Any?>("title" to "first", "rank" to 2)
        val other = linkedMapOf<String, Any?>("rank" to 2, "title" to "first")

        assertThat(BodyFingerprint.of(one)).isEqualTo(BodyFingerprint.of(other))
    }

    @Test
    fun `gives another fingerprint when one value of the body changes`() {
        assertThat(BodyFingerprint.of(mapOf("title" to "first")))
            .isNotEqualTo(BodyFingerprint.of(mapOf("title" to "second")))
    }

    private fun versionOf(answer: KeyedAppend): Long =
        when (answer) {
            is KeyedAppend.Stored -> answer.change.version
            is KeyedAppend.Replayed -> answer.change.version
            is KeyedAppend.Refused -> throw AssertionError("The call was refused: ${answer.error.message}")
        }

    private fun storedRowCount(jdbc: JdbcTemplate): Long =
        jdbc.queryForObject("SELECT COUNT(*) FROM wayfinder_changes", Long::class.java)!!
}
