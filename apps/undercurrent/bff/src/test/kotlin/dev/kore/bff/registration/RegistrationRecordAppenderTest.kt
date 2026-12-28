package dev.kore.bff.registration

import com.zaxxer.hikari.HikariConfig
import dev.kore.bff.PostgresForTests
import dev.kore.bff.TestDatabase
import dev.kore.bff.cockpit.AppendResult
import dev.kore.bff.withPool
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import java.sql.DriverManager
import org.jdbi.v3.core.JdbiException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

private val MAPPER = JsonMapper.builder().build()

private fun reportAt(
    observedAt: String,
    product: String = "undercurrent",
): JsonNode =
    MAPPER.readTree(
        """{"schemaVersion":1,"kind":"lane","product":"$product","observedAt":"$observedAt",""" +
            """"stations":{"received":0,"grilling":0,"specced":0,"delivering":0,"live":0},""" +
            """"requests":[]}"""
    )

private const val NEWER = "2026-12-23T17:30:00Z"
private const val OLDER = "2026-12-23T16:30:00Z"

private fun TestDatabase.select(sql: String): List<List<String?>> =
    DriverManager.getConnection(url, username, password).use { connection ->
        connection.createStatement().use { statement ->
            statement.executeQuery(sql).use { results ->
                buildList {
                    while (results.next()) {
                        add((1..results.metaData.columnCount).map { results.getString(it) })
                    }
                }
            }
        }
    }

private fun TestDatabase.registrationRecordCount(): Long =
    select("SELECT COUNT(*) FROM record")[0][0]!!.toLong()

private fun TestDatabase.execute(sql: String) {
    DriverManager.getConnection(url, username, password).use { connection ->
        connection.createStatement().use { statement -> statement.execute(sql) }
    }
}

class RegistrationRecordAppenderTest :
    DescribeSpec({
        describe("RegistrationRecordAppender") {
            it("stores the report under the registration subject key and the source registration") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    RegistrationRecordAppender(pool).append(reportAt(NEWER)) shouldBe
                        AppendResult.Appended
                }

                database.select("SELECT subjectKey, source FROM record") shouldBe
                    listOf(listOf("registration/lane/undercurrent", "registration"))
            }

            it("stores one row when the same report comes two times") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = RegistrationRecordAppender(pool)
                    appender.append(reportAt(NEWER)) shouldBe AppendResult.Appended
                    appender.append(reportAt(NEWER)) shouldBe AppendResult.Appended
                }

                database.registrationRecordCount() shouldBe 1
            }

            it("stores no row for a late report, and still answers appended") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = RegistrationRecordAppender(pool)
                    appender.append(reportAt(NEWER))
                    appender.append(reportAt(OLDER)) shouldBe AppendResult.Appended
                }

                database.registrationRecordCount() shouldBe 1
                database.select(
                    "SELECT observedAt > CAST('2026-12-23T17:00:00Z' AS TIMESTAMPTZ) FROM record"
                ) shouldBe listOf(listOf("t"))
            }

            it("stores a changed report with the observation time of the newest, and links it") {
                val database = PostgresForTests.migratedDatabase()
                val changed =
                    MAPPER.readTree(
                        """{"schemaVersion":1,"kind":"lane","product":"undercurrent",""" +
                            """"observedAt":"$NEWER",""" +
                            """"stations":{"received":1,"grilling":0,"specced":0,"delivering":0,"live":0},""" +
                            """"requests":[]}"""
                    )

                withPool(database) { pool ->
                    val appender = RegistrationRecordAppender(pool)
                    appender.append(reportAt(NEWER)) shouldBe AppendResult.Appended
                    appender.append(changed) shouldBe AppendResult.Appended
                }

                database.registrationRecordCount() shouldBe 2
                database.select(
                    "SELECT COUNT(*) FROM record WHERE supersedesid IS NOT NULL"
                ) shouldBe listOf(listOf("1"))
            }

            it("keeps the newest report when a new appender on the same database gets a late one") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    RegistrationRecordAppender(pool).append(reportAt(NEWER))
                    RegistrationRecordAppender(pool).append(reportAt(OLDER)) shouldBe
                        AppendResult.Appended
                    RegistrationRecordAppender(pool).append(reportAt(NEWER)) shouldBe
                        AppendResult.Appended
                }

                database.registrationRecordCount() shouldBe 1
            }

            it("stores one record when a failed append is run again after the database recovers") {
                val database = PostgresForTests.migratedDatabase()
                database.execute("ALTER TABLE record RENAME TO record_moved")

                withPool(database) { pool ->
                    shouldThrow<JdbiException> {
                        RegistrationRecordAppender(pool).append(reportAt(NEWER))
                    }
                    database.execute("ALTER TABLE record_moved RENAME TO record")
                    RegistrationRecordAppender(pool).append(reportAt(NEWER)) shouldBe
                        AppendResult.Appended
                }

                database.registrationRecordCount() shouldBe 1
                database.select("SELECT COUNT(*) FROM subject") shouldBe listOf(listOf("1"))
            }

            it("links a newer report to the one before it as its supersedes row") {
                val database = PostgresForTests.migratedDatabase()

                withPool(database) { pool ->
                    val appender = RegistrationRecordAppender(pool)
                    appender.append(reportAt(OLDER))
                    appender.append(reportAt(NEWER))
                }

                database.select(
                    "SELECT supersedesId IS NULL FROM record ORDER BY recordId"
                ) shouldBe listOf(listOf("t"), listOf("f"))
            }

            it(
                "answers unavailable when the database is down at first use, with the production pool settings"
            ) {
                val hikari = HikariConfig().apply { connectionTimeout = 250 }
                val address = "jdbc:" + "postgresql://127.0.0.1:1/" + "records"
                registrationPool(hikari, address, "records", "")
                    .use { pool ->
                        pool.initializationFailTimeout shouldBe -1L
                        RegistrationRecordAppender(pool).append(reportAt(NEWER)) shouldBe
                            AppendResult.Unavailable("The records database is down.")
                    }
            }

            it("lets another database error pass on, with no answer") {
                val database = PostgresForTests.migratedDatabase()
                DriverManager.getConnection(database.url, database.username, database.password)
                    .use { connection ->
                        connection.createStatement().use { statement ->
                            statement.execute("ALTER TABLE record RENAME TO record_moved")
                        }
                    }

                withPool(database) { pool ->
                    shouldThrow<JdbiException> {
                        RegistrationRecordAppender(pool).append(reportAt(NEWER))
                    }
                }
            }
        }
    })
