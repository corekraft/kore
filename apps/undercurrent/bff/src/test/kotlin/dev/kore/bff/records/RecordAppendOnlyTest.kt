package dev.kore.bff.records

import dev.kore.bff.PostgresForTests
import dev.kore.bff.TestDatabase
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.string.shouldContain
import java.sql.Connection
import java.sql.DriverManager
import java.sql.SQLException

private fun TestDatabase.connectForRecords(): Connection =
    DriverManager.getConnection(url, username, password)

private fun Connection.insertOneRecord() {
    createStatement().use {
        it.executeUpdate("INSERT INTO subject (subjectKey) VALUES ('lane:append-only')")
        it.executeUpdate(
            "INSERT INTO record (subjectKey, kind, body, schemaVersion, observedAt, source, " +
                "sourceVersion) VALUES ('lane:append-only', 'lane', '{}'::jsonb, 1, " +
                "'2026-12-23T06:00:00Z'::timestamptz, 'registration', '1')"
        )
    }
}

class RecordAppendOnlyTest :
    DescribeSpec({
        describe("a record") {
            it("refuses an update, and names the way to change a record") {
                val database = PostgresForTests.migratedDatabase()
                database.connectForRecords().use { connection ->
                    connection.insertOneRecord()
                    val failure =
                        shouldThrow<SQLException> {
                            connection.createStatement().use {
                                it.executeUpdate("UPDATE record SET schemaVersion = 2")
                            }
                        }
                    failure.message!! shouldContain "append-only"
                }
            }

            it("refuses a delete") {
                val database = PostgresForTests.migratedDatabase()
                database.connectForRecords().use { connection ->
                    connection.insertOneRecord()
                    shouldThrow<SQLException> {
                        connection.createStatement().use {
                            it.executeUpdate("DELETE FROM record")
                        }
                    }
                }
            }
        }
    })
