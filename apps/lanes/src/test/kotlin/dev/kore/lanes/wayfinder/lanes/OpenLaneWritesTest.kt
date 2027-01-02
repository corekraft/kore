package dev.kore.lanes.wayfinder.lanes

import dev.kore.lanes.lane_records.LaneRecordsDatabase
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.PostgresChangeLog
import java.time.Clock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.support.DefaultListableBeanFactory
import org.springframework.jdbc.core.JdbcTemplate

class OpenLaneWritesTest {
    private val lane = mapOf<String, Any?>("lane" to "lane-1", "product" to "alpha", "goal" to "goal-1", "key" to "key-1")

    @Test
    fun `stores one lane when the same open is sent two times through the laneWrites bean`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val writes = writesOn(jdbc)

        val first = writes.append("key-1", lane, "caller", 0L)
        val second = writes.append("key-1", lane, "caller", 0L)

        assertThat(first).isInstanceOf(KeyedAppend.Stored::class.java)
        assertThat(second).isInstanceOf(KeyedAppend.Replayed::class.java)
        assertThat(PostgresChangeLog(jdbc, Clock.systemUTC()).read(Long.MAX_VALUE).count { it.kind == "lane-opened" }).isEqualTo(1)
    }

    @Test
    fun `refuses a write that starts from an old version through the laneWrites bean`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        writesOn(jdbc).append("key-1", lane, "caller", 0L)

        val stale = writesOn(jdbc).append("key-2", lane + ("key" to "key-2"), "caller", 0L)

        assertThat(stale).isInstanceOf(KeyedAppend.Refused::class.java)
        assertThat((stale as KeyedAppend.Refused).error.code).isEqualTo("version-stale")
    }

    private fun writesOn(jdbc: JdbcTemplate): LaneWrites {
        val beans = DefaultListableBeanFactory().apply { registerSingleton("jdbc", jdbc) }
        return OpenLaneConfiguration().laneWrites(beans.getBeanProvider(JdbcTemplate::class.java))
    }
}
