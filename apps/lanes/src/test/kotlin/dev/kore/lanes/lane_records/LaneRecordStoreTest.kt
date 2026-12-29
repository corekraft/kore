package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LaneRecordStoreTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): LaneRecordStore = LaneRecordStore(LaneRecordsDatabase.migratedJdbc(), flagOn)

    @Test
    fun `stores and reads a brief for a product`() {
        val store = storeOn()
        val product = "my-product"
        val brief = "This is my lane brief"

        store.setBrief(product, brief)
        val record = store.read(product)

        assertThat(record).isNotNull()
        assertThat(record?.brief).isEqualTo(brief)
        assertThat(record?.product).isEqualTo(product)
    }

    @Test
    fun `stores and reads a state for a product`() {
        val store = storeOn()
        val product = "another-product"
        val state = "current state data"

        store.setState(product, state)
        val record = store.read(product)

        assertThat(record).isNotNull()
        assertThat(record?.state).isEqualTo(state)
        assertThat(record?.product).isEqualTo(product)
    }

    @Test
    fun `returns null when reading a product with no record`() {
        val store = storeOn()

        val record = store.read("unknown-product")

        assertThat(record).isNull()
    }

    @Test
    fun `a second store reads the last state that a session wrote`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "next-session-product"

        first.setState(product, "first state")
        first.setState(product, "last state")
        val record = second.read(product)

        assertThat(record?.state).isEqualTo("last state")
    }

    @Test
    fun `updates the brief of an existing record`() {
        val store = storeOn()
        val product = "update-product"

        store.setBrief(product, "first brief")
        store.setBrief(product, "second brief")
        val record = store.read(product)

        assertThat(record?.brief).isEqualTo("second brief")
    }
}
