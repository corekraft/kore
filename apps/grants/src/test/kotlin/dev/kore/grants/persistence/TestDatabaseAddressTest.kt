package dev.kore.grants.persistence

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class TestDatabaseAddressTest {
    private fun jdbcUrl(host: String, path: String = "", query: String = ""): String {
        val scheme = listOf("jdbc", "postgresql").joinToString(":") + "://"
        return scheme + host + path + query
    }

    @Test
    fun `with a given address the tests start no container`() {
        var containerStarts = 0
        val created = mutableListOf<List<String>>()

        val address =
            TestDatabase.resolve(
                env =
                    mapOf(
                        "KORE_POSTGRESQL_URL" to jdbcUrl("localhost:55434", "/agent"),
                        "KORE_POSTGRESQL_USER" to "agent",
                    ),
                startContainer = {
                    containerStarts += 1
                    TestDatabase.DatabaseAddress(
                        jdbcUrl("container.invalid:5432", "/test"),
                        "container-user",
                        "from-container",
                    )
                },
                createDatabase = { url, username, password, databaseName ->
                    created += listOf(url, username, password, databaseName)
                },
                newDatabaseName = { "grants_run_1" },
            )

        assertEquals(0, containerStarts)
        assertEquals(
            listOf(
                listOf(
                    jdbcUrl("localhost:55434", "/agent"),
                    "agent",
                    "not-a-secret",
                    "grants_run_1",
                ),
            ),
            created,
        )
        assertEquals(
            TestDatabase.DatabaseAddress(
                jdbcUrl("localhost:55434", "/grants_run_1"),
                "agent",
                "not-a-secret",
            ),
            address,
        )
    }

    @Test
    fun `with no address the tests use Testcontainers`() {
        var containerStarts = 0
        var databaseCreations = 0
        val containerAddress =
            TestDatabase.DatabaseAddress(
                jdbcUrl("localhost:32768", "/test"),
                "test",
                "test",
            )

        val address =
            TestDatabase.resolve(
                env = emptyMap(),
                startContainer = {
                    containerStarts += 1
                    containerAddress
                },
                createDatabase = { _, _, _, _ -> databaseCreations += 1 },
                newDatabaseName = { error("No fresh database name is needed with Testcontainers.") },
            )

        assertEquals(1, containerStarts)
        assertEquals(0, databaseCreations)
        assertEquals(containerAddress, address)
    }

    @Test
    fun `a URL with no database is refused with the expected text`() {
        var databaseCreations = 0

        val error =
            assertThrows<IllegalStateException> {
                TestDatabase.resolve(
                    env =
                        mapOf(
                            "KORE_POSTGRESQL_URL" to jdbcUrl("localhost:5432"),
                            "KORE_POSTGRESQL_USER" to "agent",
                        ),
                    startContainer = { error("A container must not start when KORE_POSTGRESQL_URL is set.") },
                    createDatabase = { _, _, _, _ -> databaseCreations += 1 },
                    newDatabaseName = { "grants_run_1" },
                )
            }

        assertEquals(
            "KORE_POSTGRESQL_URL names no database. Set KORE_POSTGRESQL_URL to a URL such as ${jdbcUrl("localhost:5432", "/agent")}.",
            error.message,
        )
        assertEquals(0, databaseCreations)
    }

    @Test
    fun `a missing user variable is refused and named`() {
        var databaseCreations = 0

        val error =
            assertThrows<IllegalStateException> {
                TestDatabase.resolve(
                    env = mapOf("KORE_POSTGRESQL_URL" to jdbcUrl("localhost:55434", "/agent")),
                    startContainer = { error("A container must not start when KORE_POSTGRESQL_URL is set.") },
                    createDatabase = { _, _, _, _ -> databaseCreations += 1 },
                    newDatabaseName = { "grants_run_1" },
                )
            }

        assertEquals(
            "KORE_POSTGRESQL_USER is not set. Set KORE_POSTGRESQL_USER to the user of the server at KORE_POSTGRESQL_URL.",
            error.message,
        )
        assertEquals(0, databaseCreations)
    }

    @Test
    fun `a query stays behind the new database name`() {
        var containerStarts = 0

        val address =
            TestDatabase.resolve(
                env =
                    mapOf(
                        "KORE_POSTGRESQL_URL" to jdbcUrl("localhost:55434", "/agent", "?sslmode=disable"),
                        "KORE_POSTGRESQL_USER" to "agent",
                    ),
                startContainer = {
                    containerStarts += 1
                    TestDatabase.DatabaseAddress(
                        jdbcUrl("container.invalid:5432", "/test"),
                        "container-user",
                        "from-container",
                    )
                },
                createDatabase = { _, _, _, _ -> },
                newDatabaseName = { "grants_run_1" },
            )

        assertEquals(0, containerStarts)
        assertEquals(
            TestDatabase.DatabaseAddress(
                jdbcUrl("localhost:55434", "/grants_run_1", "?sslmode=disable"),
                "agent",
                "not-a-secret",
            ),
            address,
        )
    }
}
