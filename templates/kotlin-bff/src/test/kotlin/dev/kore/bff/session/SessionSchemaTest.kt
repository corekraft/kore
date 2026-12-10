package dev.kore.bff.session

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.lang.reflect.InvocationHandler
import java.lang.reflect.Proxy
import java.sql.Connection
import java.sql.DatabaseMetaData
import java.sql.ResultSet
import java.sql.SQLException
import java.sql.Statement
import javax.sql.DataSource

class SessionSchemaTest {
    private fun h2(name: String) =
        DriverManagerDataSource("jdbc:h2:mem:$name;DB_CLOSE_DELAY=-1", "sa", "")

    private fun count(dataSource: DataSource, table: String): Int =
        dataSource.connection.use { c ->
            c.createStatement().use { s ->
                s.executeQuery("SELECT COUNT(*) FROM $table").use { it.next(); it.getInt(1) }
            }
        }

    @Test
    fun `creates the session and attribute tables`() {
        val dataSource = h2("schema-create")
        SessionSchema(dataSource).create()
        assertEquals(0, count(dataSource, "SPRING_SESSION"))
        assertEquals(0, count(dataSource, "SPRING_SESSION_ATTRIBUTES"))
    }

    @Test
    fun `running it again neither fails nor drops the sessions already stored`() {
        val dataSource = h2("schema-twice")
        SessionSchema(dataSource).create()
        dataSource.connection.use { c ->
            c.createStatement().use {
                it.executeUpdate(
                    "INSERT INTO SPRING_SESSION VALUES ('p1','s1',1,1,1800,2000,'user')",
                )
            }
        }
        SessionSchema(dataSource).create()
        assertEquals(1, count(dataSource, "SPRING_SESSION"))
    }

    @Test
    fun `defines every table and index of the Spring Session PostgreSQL schema it is a copy of`() {
        val upstream = ClassPathResource("org/springframework/session/jdbc/schema-postgresql.sql")
            .inputStream.bufferedReader().readText()
        val names = Regex("""CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX)\s+(\w+)""", RegexOption.IGNORE_CASE)
            .findAll(upstream).map { it.groupValues[1] }.toList()
        assertTrue(names.size >= 5, names.toString())
        val ours = SessionSchema.STATEMENTS.joinToString("\n")
        names.forEach { assertTrue(ours.contains(it), "the schema script does not define $it") }
        val columns = Regex("""^\s+(\w+)\s+(?:CHAR|BIGINT|INT|VARCHAR|BYTEA)""", setOf(RegexOption.MULTILINE))
            .findAll(upstream).map { it.groupValues[1] }.toSet()
        columns.forEach { assertTrue(ours.contains(it), "the schema script has no column $it") }
    }

    @Test
    fun `creates each session table exactly as the migration V1 defines it, so the two definitions cannot drift`() {
        val migration = ClassPathResource("db/migration/V1__create_session_tables.sql")
            .inputStream.bufferedReader().readText()

        assertEquals(
            tableStatements(migration.split(";")),
            tableStatements(SessionSchema.STATEMENTS),
        )
    }

    private fun tableStatements(statements: List<String>): List<String> =
        statements
            .map { it.replace(Regex("\\s+"), " ").trim().removeSuffix(";") }
            .filter { it.startsWith("CREATE TABLE") }

    @Test
    fun `every statement is idempotent`() {
        SessionSchema.STATEMENTS.forEach {
            assertTrue(it.contains("IF NOT EXISTS", ignoreCase = true), it)
        }
    }

    private class Recorder {
        val calls = mutableListOf<String>()
        var failOn: String? = null
        var failure: Exception = SQLException("boom")
        var existingTables: List<String> = emptyList()

        fun connection(product: String): DataSource {
            val statement = proxy<Statement> { method, args ->
                if (method.name == "execute") {
                    val sql = args!![0] as String
                    calls += "execute:${sql.trim().lineSequence().first().take(48)}"
                    if (failOn != null && sql.contains(failOn!!)) throw failure
                    false
                } else {
                    null
                }
            }
            val metaData = proxy<DatabaseMetaData> { method, _ ->
                when (method.name) {
                    "getDatabaseProductName" -> product
                    "getTables" -> tableRows()
                    else -> null
                }
            }
            val connection = proxy<Connection> { method, args ->
                when (method.name) {
                    "createStatement" -> statement
                    "getMetaData" -> metaData
                    "getAutoCommit" -> true
                    "setAutoCommit" -> { calls += "autocommit:${args!![0]}"; null }
                    "commit" -> { calls += "commit"; null }
                    "rollback" -> { calls += "rollback"; null }
                    "close" -> { calls += "close"; null }
                    else -> null
                }
            }
            return proxy<DataSource> { method, _ ->
                if (method.name == "getConnection") connection else null
            }
        }

        private fun tableRows(): ResultSet {
            val names = existingTables.iterator()
            var current: String? = null
            return proxy<ResultSet> { method, _ ->
                when (method.name) {
                    "next" -> names.hasNext().also { if (it) current = names.next() }
                    "getString" -> current
                    else -> null
                }
            }
        }

        private inline fun <reified T> proxy(crossinline handler: (java.lang.reflect.Method, Array<out Any?>?) -> Any?): T {
            val invocation = InvocationHandler { _, method, args -> handler(method, args) }
            return Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java), invocation) as T
        }
    }

    @Test
    fun `on PostgreSQL one transaction takes an advisory lock first, then creates, then commits`() {
        val recorder = Recorder()
        SessionSchema(recorder.connection("PostgreSQL")).create()
        val calls = recorder.calls
        assertEquals("autocommit:false", calls.first())
        assertTrue(calls[1].startsWith("execute:SELECT pg_advisory_xact_lock"), calls.toString())
        assertTrue(calls.drop(2).take(SessionSchema.STATEMENTS.size).all { it.startsWith("execute:CREATE") }, calls.toString())
        assertEquals("commit", calls[2 + SessionSchema.STATEMENTS.size])
        assertFalse(calls.contains("rollback"))
    }

    @Test
    fun `a failed statement rolls the transaction back and surfaces the failure`() {
        val recorder = Recorder().apply { failOn = "SPRING_SESSION_ATTRIBUTES" }
        val error = assertThrows(IllegalStateException::class.java) {
            SessionSchema(recorder.connection("PostgreSQL")).create()
        }
        assertTrue(error.message!!.contains("session tables"), error.message)
        assertTrue(recorder.calls.contains("rollback"), recorder.calls.toString())
        assertFalse(recorder.calls.contains("commit"))
    }

    @Test
    fun `an unexpected failure is rethrown unchanged and rolls the transaction back, not relabelled as a database URL problem`() {
        val recorder = Recorder().apply {
            failOn = "SPRING_SESSION_ATTRIBUTES"
            failure = IllegalStateException("programming error")
        }
        val error = assertThrows(IllegalStateException::class.java) {
            SessionSchema(recorder.connection("PostgreSQL")).create()
        }
        assertEquals("programming error", error.message)
        assertTrue(recorder.calls.contains("rollback"), recorder.calls.toString())
        assertFalse(recorder.calls.contains("commit"))
    }

    @Test
    fun `a database that is not PostgreSQL takes no advisory lock`() {
        val recorder = Recorder()
        SessionSchema(recorder.connection("H2")).create()
        assertFalse(recorder.calls.any { it.contains("advisory") }, recorder.calls.toString())
    }

    @Test
    fun `creates no table and no index when schema_migrations exists, so the migrations own the session tables`() {
        val recorder = Recorder().apply {
            existingTables = listOf("schema_migrations", "spring_session", "spring_session_attributes")
        }
        SessionSchema(recorder.connection("PostgreSQL")).create()
        assertEquals(
            listOf("autocommit:false", "execute:SELECT pg_advisory_xact_lock(1841)", "commit", "autocommit:true", "close"),
            recorder.calls,
        )
    }

    @Test
    fun `refuses to start when schema_migrations exists but a session table is missing, and creates nothing`() {
        val recorder = Recorder().apply { existingTables = listOf("schema_migrations", "spring_session") }
        val error = assertThrows(IllegalStateException::class.java) {
            SessionSchema(recorder.connection("PostgreSQL")).create()
        }
        assertEquals(
            "schema_migrations exists but these session tables do not: SPRING_SESSION_ATTRIBUTES; the migrations did not finish, so run the migrate command before the app starts (locally: `gradle migrate` in the app's BFF folder)",
            error.message,
        )
        assertTrue(recorder.calls.none { it.startsWith("execute:CREATE") }, recorder.calls.toString())
        assertTrue(recorder.calls.contains("rollback"), recorder.calls.toString())
        assertFalse(recorder.calls.contains("commit"))
    }

    @Test
    fun `recognises schema_migrations whatever its letter case, since H2 stores unquoted names in upper case`() {
        val recorder = Recorder().apply {
            existingTables = listOf("SCHEMA_MIGRATIONS", "SPRING_SESSION", "SPRING_SESSION_ATTRIBUTES")
        }
        SessionSchema(recorder.connection("H2")).create()
        assertEquals(listOf("autocommit:false", "commit", "autocommit:true", "close"), recorder.calls)
    }

    @Test
    fun `still creates every table and index when only other tables exist`() {
        val recorder = Recorder().apply { existingTables = listOf("spring_session") }
        SessionSchema(recorder.connection("PostgreSQL")).create()
        assertEquals(SessionSchema.STATEMENTS.size, recorder.calls.count { it.startsWith("execute:CREATE") })
    }

    @Test
    fun `the indexes the V2 migration creates have the names and columns the app start creates`() {
        val migration = ClassPathResource("db/migration/V2__add_session_indexes.sql")
            .inputStream.bufferedReader().readText()
        val pattern = Regex("""(SPRING_SESSION_IX[23]) ON SPRING_SESSION \((\w+)\)""")
        val migrated = pattern.findAll(migration).map { "${it.groupValues[1]} ${it.groupValues[2]}" }.toList()
        val appStart = pattern.findAll(SessionSchema.STATEMENTS.joinToString("\n"))
            .map { "${it.groupValues[1]} ${it.groupValues[2]}" }.toList()
        assertEquals(listOf("SPRING_SESSION_IX2 EXPIRY_TIME", "SPRING_SESSION_IX3 PRINCIPAL_NAME"), migrated)
        assertEquals(migrated, appStart)
    }
}
