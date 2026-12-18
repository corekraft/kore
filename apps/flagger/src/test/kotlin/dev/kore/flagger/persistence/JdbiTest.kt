package dev.kore.flagger.persistence

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.support.TestClock
import dev.kore.flagger.support.TestDatabase
import org.jdbi.v3.core.Jdbi
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.support.TransactionTemplate

@SpringBootTest
@Import(TestClock::class)
class JdbiTest {
    @Autowired
    private lateinit var jdbi: Jdbi

    @Autowired
    private lateinit var jdbc: JdbcClient

    @Autowired
    private lateinit var transactions: TransactionTemplate

    @Test
    fun `the Jdbi bean answers a query`() {
        val answer =
            jdbi.withHandle<Int, Exception> { handle ->
                handle.createQuery("SELECT 1").mapTo(Int::class.javaObjectType).one()
            }

        assertEquals(1, answer)
    }

    @Test
    fun `a Jdbi handle uses the connection of the open Spring transaction`() {
        transactions.execute {
            val pidThroughJdbc = jdbc.sql("SELECT pg_backend_pid()").query(Int::class.java).single()
            val pidThroughJdbi =
                jdbi.withHandle<Int, Exception> { handle ->
                    handle.createQuery("SELECT pg_backend_pid()").mapTo(Int::class.javaObjectType).one()
                }

            assertEquals(pidThroughJdbc, pidThroughJdbi)
        }
    }

    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            check(TestDatabase.migrated)
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.datasource.username") { TestDatabase.username }
            registry.add("spring.datasource.password") { TestDatabase.password }
            registry.add("flag-service.subject-key") { ApiTest.USER_KEY }
        }
    }
}
