package dev.kore.lanes.lane_records

import dev.kore.lanes.flags.FlagSource
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Method
import java.lang.reflect.Proxy
import java.sql.Connection
import java.sql.SQLException
import java.util.concurrent.atomic.AtomicBoolean
import javax.sql.DataSource
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

class LaneRecordStoreTest {
    private val flagOn: FlagSource = { true }

    private fun storeOn(): LaneRecordStore = LaneRecordStore(LaneRecordsDatabase.migratedJdbc(), flagOn)

    private fun failingFirstRequestInsertJdbc(armed: AtomicBoolean): JdbcTemplate {
        val database = LaneRecordsDatabase.migratedDatabase()
        val base = DriverManagerDataSource(database.url, database.username, database.password)
        val failed = AtomicBoolean(false)
        val dataSource = Proxy.newProxyInstance(
            DataSource::class.java.classLoader,
            arrayOf(DataSource::class.java),
        ) { _, method, args ->
            when (method.name) {
                "getConnection" -> {
                    val connection = if (args.isNullOrEmpty()) {
                        base.connection
                    } else {
                        base.getConnection(args[0] as String, args[1] as String)
                    }
                    proxyConnection(connection, armed, failed)
                }
                else -> invokeTarget(base, method, args)
            }
        } as DataSource
        return JdbcTemplate(dataSource)
    }

    private fun proxyConnection(connection: Connection, armed: AtomicBoolean, failed: AtomicBoolean): Connection =
        Proxy.newProxyInstance(
            Connection::class.java.classLoader,
            arrayOf(Connection::class.java),
        ) { _, method, args ->
            val sql = if (method.name == "prepareStatement" && !args.isNullOrEmpty()) args[0] as? String else null
            if (sql != null && sql.contains("lane_record_requests") && sql.contains("INSERT") &&
                armed.get() && failed.compareAndSet(false, true)
            ) {
                throw SQLException("The test stops the request insert after the record upsert.")
            }
            invokeTarget(connection, method, args)
        } as Connection

    private fun invokeTarget(target: Any, method: Method, args: Array<out Any?>?): Any? =
        try {
            method.invoke(target, *(args ?: emptyArray<Any?>()))
        } catch (failure: InvocationTargetException) {
            throw failure.targetException
        }

    @Test
    fun `stores and reads a brief for a product`() {
        val store = storeOn()
        val product = "my-product"
        val brief = "This is my lane brief"

        store.setBrief(product, brief, 0, "key-my-product-brief")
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

        store.setState(product, state, 0, "key-another-product-state")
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

        first.setState(product, "first state", 0, "key-next-first")
        first.setState(product, "last state", 1, "key-next-last")
        val record = second.read(product)

        assertThat(record?.state).isEqualTo("last state")
        assertThat(record?.version).isEqualTo(2)
    }

    @Test
    fun `updates the brief of an existing record`() {
        val store = storeOn()
        val product = "update-product"

        store.setBrief(product, "first brief", 0, "key-update-first")
        store.setBrief(product, "second brief", 1, "key-update-second")
        val record = store.read(product)

        assertThat(record?.brief).isEqualTo("second brief")
    }

    @Test
    fun `rolls back the record upsert when the request insert stops and writes one change on the rerun`() {
        val armed = AtomicBoolean(false)
        val jdbc = failingFirstRequestInsertJdbc(armed)
        val store = LaneRecordStore(jdbc, flagOn)
        val product = "interrupted-write"
        val key = "key-interrupted"

        store.setBrief(product, "existing brief", 0, "key-existing")
        armed.set(true)

        assertThatThrownBy { store.update(product, "new brief", null, 1, key) }
            .isInstanceOf(DataAccessException::class.java)
            .hasCauseInstanceOf(SQLException::class.java)

        val afterStop = store.read(product)
        assertThat(afterStop?.brief).isEqualTo("existing brief")
        assertThat(afterStop?.version).isEqualTo(1)

        val rerun = store.update(product, "new brief", null, 1, key)
        val record = store.read(product)
        val storedChanges = jdbc.queryForObject(
            "SELECT count(*) FROM lane_record_requests WHERE request_id = ?",
            Long::class.java,
            key,
        )

        assertThat(rerun).isInstanceOf(LaneRecordOutcome.Updated::class.java)
        val updated = rerun as LaneRecordOutcome.Updated
        assertThat(updated.record?.brief).isEqualTo("new brief")
        assertThat(updated.record?.version).isEqualTo(2)
        assertThat(record?.brief).isEqualTo("new brief")
        assertThat(record?.version).isEqualTo(2)
        assertThat(storedChanges).isEqualTo(1L)
    }

    @Test
    fun `answers a second send of the same key as repeated and writes nothing`() {
        val store = storeOn()
        val product = "retry-twice"
        val brief = "brief sent twice"

        val first = store.update(product, brief, null, 0, "key-twice")
        val second = store.update(product, brief, null, 0, "key-twice")
        val record = store.read(product)

        assertThat(first).isInstanceOf(LaneRecordOutcome.Updated::class.java)
        assertThat(second).isInstanceOf(LaneRecordOutcome.Repeated::class.java)
        assertThat(record?.brief).isEqualTo(brief)
        assertThat(record?.version).isEqualTo(1)
    }

    @Test
    fun `a repeat from a second store over the same database returns the stored result record`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "retry-stop"
        val brief = "brief kept across the stop"

        first.update(product, brief, null, 0, "key-stop")
        val retry = second.update(product, brief, null, 0, "key-stop")
        val record = second.read(product)

        assertThat(retry).isInstanceOf(LaneRecordOutcome.Repeated::class.java)
        val answered = retry as LaneRecordOutcome.Repeated
        assertThat(answered.record?.brief).isEqualTo(brief)
        assertThat(answered.record?.version).isEqualTo(1)
        assertThat(record?.brief).isEqualTo(brief)
        assertThat(record?.version).isEqualTo(1)
    }

    @Test
    fun `a reused key with other content from a second store returns KeyReused`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "reused-second-store"

        first.update(product, "First brief", null, 0, "key-reused")
        val reused = second.update(product, "Other brief", null, 1, "key-reused")
        val record = second.read(product)

        assertThat(reused).isEqualTo(LaneRecordOutcome.KeyReused)
        assertThat(record?.brief).isEqualTo("First brief")
        assertThat(record?.version).isEqualTo(1)
    }

    @Test
    fun `after a newer write with another key, a repeat of the first key returns the first result and not the newer record`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "retry-second-store-late-key"

        first.update(product, "old brief", null, 0, "key-late-second")
        first.update(product, "newer brief", null, 1, "key-newer-second")
        val lateRepeat = second.update(product, "old brief", null, 0, "key-late-second")
        val record = second.read(product)

        assertThat(lateRepeat).isInstanceOf(LaneRecordOutcome.Repeated::class.java)
        val answered = lateRepeat as LaneRecordOutcome.Repeated
        assertThat(answered.record?.brief).isEqualTo("old brief")
        assertThat(answered.record?.version).isEqualTo(1)
        assertThat(record?.brief).isEqualTo("newer brief")
        assertThat(record?.version).isEqualTo(2)
    }

    @Test
    fun `a stale version stores no lane_record_requests row for its key`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val store = LaneRecordStore(jdbc, flagOn)
        val product = "stale-key-no-request-row"

        store.update(product, "newer brief", null, 0, "key-current")
        val stale = store.update(product, "older brief", null, 0, "key-stale")
        val storedRequests = jdbc.queryForObject(
            "SELECT count(*) FROM lane_record_requests WHERE request_id = ?",
            Long::class.java,
            "key-stale",
        )

        assertThat(stale).isEqualTo(LaneRecordOutcome.StaleVersion(current = 1))
        assertThat(storedRequests).isEqualTo(0L)
    }

    @Test
    fun `writes the next version after a restart from the durable version`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "restart-next-version"

        first.update(product, "first brief", null, 0, "key-restart-first")
        val next = second.update(product, "second brief", null, 1, "key-restart-second")
        val record = second.read(product)

        assertThat(next).isInstanceOf(LaneRecordOutcome.Updated::class.java)
        assertThat(record?.brief).isEqualTo("second brief")
        assertThat(record?.version).isEqualTo(2)
    }

    @Test
    fun `refuses a write with the old version from a second store on the same database`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val second = LaneRecordStore(jdbc, flagOn)
        val first = LaneRecordStore(jdbc, flagOn)
        val product = "second-store-old-version"
        val brief = "newer brief"

        first.update(product, brief, null, 0, "key-first-store")
        val refused = second.update(product, "older brief", null, 0, "key-second-store")
        val record = second.read(product)

        assertThat(refused).isEqualTo(LaneRecordOutcome.StaleVersion(current = 1))
        assertThat(record?.brief).isEqualTo(brief)
        assertThat(record?.version).isEqualTo(1)
    }

    @Test
    fun `refuses a stale version from the database after another store writes`() {
        val jdbc = LaneRecordsDatabase.migratedJdbc()
        val first = LaneRecordStore(jdbc, flagOn)
        val second = LaneRecordStore(jdbc, flagOn)
        val product = "two-store-stale"

        first.update(product, "first brief", null, 0, "key-two-first")
        second.update(product, "second brief", null, 1, "key-two-second")
        val late = first.update(product, "late brief", null, 1, "key-two-late")
        val record = first.read(product)

        assertThat(late).isEqualTo(LaneRecordOutcome.StaleVersion(current = 2))
        assertThat(record?.brief).isEqualTo("second brief")
        assertThat(record?.version).isEqualTo(2)
    }

    @Test
    fun `answers a late repeat of a stored key as repeated with the record of its own call while a newer brief stands, and writes nothing`() {
        val store = storeOn()
        val product = "retry-late-key"

        store.update(product, "old brief", null, 0, "key-late")
        store.update(product, "newer brief", null, 1, "key-newer")
        val lateRepeat = store.update(product, "old brief", null, 0, "key-late")
        val record = store.read(product)

        assertThat(lateRepeat).isInstanceOf(LaneRecordOutcome.Repeated::class.java)
        val answered = lateRepeat as LaneRecordOutcome.Repeated
        assertThat(answered.record?.brief).isEqualTo("old brief")
        assertThat(answered.record?.version).isEqualTo(1)
        assertThat(record?.brief).isEqualTo("newer brief")
        assertThat(record?.version).isEqualTo(2)
    }

    @Test
    fun `refuses a late call with an old version, reports the current version, and keeps the newer brief`() {
        val store = storeOn()
        val product = "retry-late-version"

        store.update(product, "newer brief", null, 0, "key-newer-late")
        val late = store.update(product, "older brief", null, 0, "key-old-late")
        val record = store.read(product)

        assertThat(late).isEqualTo(LaneRecordOutcome.StaleVersion(current = 1))
        assertThat(record?.brief).isEqualTo("newer brief")
        assertThat(record?.version).isEqualTo(1)
    }
}
