package dev.kore.grants

import dev.kore.grants.caller.CallerCheckConfig
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.postgresql.ds.PGSimpleDataSource
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import javax.sql.DataSource

class ExpirySchedulerGateTest {
    private val databaseUrl = listOf("jdbc", "postgresql://localhost:5432/grants").joinToString(":")

    private val runner =
        ApplicationContextRunner()
            .withUserConfiguration(GrantsConfig::class.java, CallerCheckConfig::class.java)
            .withBean(DataSourceUrlCheck::class.java, { DataSourceUrlCheck(databaseUrl) })
            .withBean(DataSource::class.java, { PGSimpleDataSource() })

    private val callerCheckOn = arrayOf(
        "grants.caller-check.enabled=true",
        "grants.caller-tokens.issuer=https://keycloak.example/realms/platform",
        "grants.caller-tokens.jwk-set-uri=https://keycloak.example/realms/platform/protocol/openid-connect/certs",
    )

    @Test
    fun `the expiry scheduler bean is absent when the expiry property is not set`() {
        runner.run { context ->
            assertFalse(context.containsBean("expiryScheduler"))
        }
    }

    @Test
    fun `the expiry scheduler bean is present when the expiry property is set to true and the caller check is on`() {
        runner.withPropertyValues("grants.expiry.enabled=true", *callerCheckOn).run { context ->
            assertTrue(context.containsBean("expiryScheduler"))
        }
    }

    @Test
    fun `grants refuses to start with the expiry property on and the caller check off, and names both`() {
        runner.withPropertyValues("grants.expiry.enabled=true").run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with no caller check" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains("grants.expiry.enabled"), messages)
            assertTrue(messages.contains("grants.caller-check.enabled"), messages)
        }
    }

    @Test
    fun `grants refuses to start with the expiry flag set to yes, and names the flag and its two values`() {
        assertRefusedByFlag(value = "yes")
    }

    @Test
    fun `grants refuses to start with the expiry flag set to abc, and names the flag and its two values`() {
        assertRefusedByFlag(value = "abc")
    }

    @Test
    fun `grants refuses to start with the expiry flag set to an empty value, and names the flag and its two values`() {
        assertRefusedByFlag(value = "")
    }

    @Test
    fun `grants starts with the expiry flag set to TRUE and the check on, and the expiry scheduler is present`() {
        runner.withPropertyValues("grants.expiry.enabled=TRUE", *callerCheckOn).run { context ->
            assertNull(context.startupFailure, "grants did not start with the expiry flag set to TRUE and the check on")
            assertTrue(context.containsBean("expiryScheduler"))
        }
    }

    @Test
    fun `grants starts with the expiry flag set to false and the check off, and the expiry scheduler is absent`() {
        runner.withPropertyValues("grants.expiry.enabled=false").run { context ->
            assertNull(context.startupFailure, "grants did not start with the expiry flag set to false")
            assertFalse(context.containsBean("expiryScheduler"))
        }
    }

    private fun assertRefusedByFlag(value: String) {
        runner.withPropertyValues("grants.expiry.enabled=$value", *callerCheckOn).run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with the expiry flag set to \"$value\"" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains("grants.expiry.enabled"), messages)
            assertTrue(messages.contains("true") && messages.contains("false"), messages)
            assertFalse(messages.contains("\"$value\""), "the refusal must not echo the value the caller sent: $messages")
        }
    }
}
