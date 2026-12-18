package dev.kore.flagger.persistence

import com.zaxxer.hikari.HikariDataSource
import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.support.TestClock
import dev.kore.flagger.support.TestDatabase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import javax.sql.DataSource

@SpringBootTest
@Import(TestClock::class)
class PoolTest {
    @Autowired
    private lateinit var dataSource: DataSource

    @Autowired
    private lateinit var jdbc: JdbcClient

    @Test
    fun `the flagger runs a HikariCP pool with the values set in application yaml`() {
        val pool = assertInstanceOf(HikariDataSource::class.java, dataSource)

        assertEquals("flagger", pool.poolName)
        assertEquals(10, pool.maximumPoolSize)
        assertEquals(2, pool.minimumIdle)
        assertEquals(3000L, pool.connectionTimeout)
        assertEquals(600000L, pool.idleTimeout)
        assertEquals(1740000L, pool.maxLifetime)
        assertEquals(1, jdbc.sql("SELECT 1").query(Int::class.java).single())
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
