package dev.kore.grants

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.postgresql.ds.PGSimpleDataSource
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import javax.sql.DataSource

class ExpirySchedulerGateTest {
    private val databaseUrl = listOf("jdbc", "postgresql://localhost:5432/grants").joinToString(":")

    private val runner =
        ApplicationContextRunner()
            .withUserConfiguration(GrantsConfig::class.java)
            .withBean(DataSourceUrlCheck::class.java, { DataSourceUrlCheck(databaseUrl) })
            .withBean(DataSource::class.java, { PGSimpleDataSource() })

    @Test
    fun `the expiry scheduler bean is absent when the expiry property is not set`() {
        runner.run { context ->
            assertFalse(context.containsBean("expiryScheduler"))
        }
    }

    @Test
    fun `the expiry scheduler bean is present when the expiry property is set to true`() {
        runner.withPropertyValues("grants.expiry.enabled=true").run { context ->
            assertTrue(context.containsBean("expiryScheduler"))
        }
    }
}
