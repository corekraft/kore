package dev.kore.bff.records

import dev.kore.bff.PostgresForTests
import dev.kore.bff.TestDatabase
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.sql.Connection
import java.sql.DriverManager
import java.sql.SQLException

private fun TestDatabase.connectForRecords(): Connection =
    DriverManager.getConnection(url, username, password)

private fun Connection.insertOneRecord(subjectKey: String) {
    createStatement().use {
        it.executeUpdate("INSERT INTO subject (subjectKey) VALUES ('$subjectKey')")
        it.executeUpdate(
            "INSERT INTO record (subjectKey, kind, body, schemaVersion, observedAt, source, " +
                "sourceVersion) VALUES ('$subjectKey', 'lane', '{}'::jsonb, 1, " +
                "'2026-12-23T06:00:00Z'::timestamptz, 'registration', '1')"
        )
    }
}

private fun Connection.recordSchemaVersions(subjectKey: String): List<Long> =
    createStatement().use { statement ->
        statement
            .executeQuery(
                "SELECT schemaVersion FROM record WHERE subjectKey = '$subjectKey' " +
                    "ORDER BY recordId"
            )
            .use { results -> buildList { while (results.next()) add(results.getLong(1)) } }
    }

class RecordAppendOnlyTest :
    DescribeSpec({
        describe("a record") {
            it("refuses an update, names the way to change a record, and leaves the record unchanged") {
                val database = PostgresForTests.migratedDatabase()
                database.connectForRecords().use { connection ->
                    connection.insertOneRecord("lane:append-update")
                    val failure =
                        shouldThrow<SQLException> {
                            connection.createStatement().use {
                                it.executeUpdate(
                                    "UPDATE record SET schemaVersion = 2 " +
                                        "WHERE subjectKey = 'lane:append-update'"
                                )
                            }
                        }
                    failure.message!! shouldContain "append-only"
                    connection.recordSchemaVersions("lane:append-update") shouldBe listOf(1L)
                }
            }

            it("refuses a delete with the append-only rule, and leaves the record present") {
                val database = PostgresForTests.migratedDatabase()
                database.connectForRecords().use { connection ->
                    connection.insertOneRecord("lane:append-delete")
                    val failure =
                        shouldThrow<SQLException> {
                            connection.createStatement().use {
                                it.executeUpdate(
                                    "DELETE FROM record WHERE subjectKey = 'lane:append-delete'"
                                )
                            }
                        }
                    failure.message!! shouldContain "append-only"
                    connection.recordSchemaVersions("lane:append-delete") shouldBe listOf(1L)
                }
            }
        }
    })
