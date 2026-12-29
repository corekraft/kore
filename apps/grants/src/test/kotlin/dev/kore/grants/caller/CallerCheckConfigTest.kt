package dev.kore.grants.caller

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.core.env.MapPropertySource

private const val ISSUER = "https://keycloak.example/realms/platform"
private const val KEY_SET = "https://keycloak.example/realms/platform/protocol/openid-connect/certs"

class CallerCheckConfigTest {
    private val runner = ApplicationContextRunner().withUserConfiguration(CallerCheckConfig::class.java)

    @Test
    fun `the caller check bean is absent while the check is off`() {
        runner.run { context ->
            assertFalse(context.containsBean("callerCheck"))
        }
    }

    @Test
    fun `the caller check bean is present with the check on and both settings set`() {
        runner.withPropertyValues(
            "grants.caller-check.enabled=true",
            "grants.caller-tokens.issuer=$ISSUER",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            assertNull(context.startupFailure, "grants did not start with the check on and both settings set")
            assertNotNull(context.getBean(CallerCheck::class.java))
        }
    }

    @Test
    fun `grants refuses to start with the worker identity flag on and the check off, and names both`() {
        runner.withPropertyValues("grants.worker-identity.enabled=true").run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with no check" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains("grants.worker-identity.enabled"), messages)
            assertTrue(messages.contains("grants.caller-check.enabled"), messages)
        }
    }

    @Test
    fun `grants refuses to start with the check on and the caller tokens empty, and names the issuer`() {
        runner.withPropertyValues(
            "grants.caller-check.enabled=true",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with no issuer" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains("grants.caller-tokens.issuer"), messages)
        }
    }

    @Test
    fun `grants refuses to start with the check flag set to 1, and names the property and its two values`() {
        assertRefusedStart(value = "1")
    }

    @Test
    fun `grants refuses to start with the check flag set to on, and names the property and its two values`() {
        assertRefusedStart(value = "on")
    }

    @Test
    fun `grants refuses to start with the check flag set to yes, and names the property and its two values`() {
        assertRefusedStart(value = "yes")
    }

    @Test
    fun `grants refuses to start with the check flag set to an empty value, and names the property and its two values`() {
        assertRefusedStart(value = "")
    }

    @Test
    fun `grants refuses to start with the check flag set to a value with a leading space, and names the property and its two values`() {
        assertRefusedStart(value = " true")
    }

    @Test
    fun `grants starts with the check flag set to TRUE, and the caller check bean is present`() {
        runner.withPropertyValues(
            "grants.caller-check.enabled=TRUE",
            "grants.caller-tokens.issuer=$ISSUER",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            assertNull(context.startupFailure, "grants did not start with the check flag set to TRUE")
            assertNotNull(context.getBean(CallerCheck::class.java))
        }
    }

    @Test
    fun `grants starts with the check flag set to false, and the caller check bean is absent`() {
        runner.withPropertyValues(
            "grants.caller-check.enabled=false",
            "grants.caller-tokens.issuer=$ISSUER",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            assertNull(context.startupFailure, "grants did not start with the check flag set to false")
            assertFalse(context.containsBean("callerCheck"))
        }
    }

    private fun assertRefusedStart(value: String) {
        runner.withInitializer { context ->
            context.environment.propertySources.addFirst(MapPropertySource("caller-check-flag", mapOf(CALLER_CHECK_PROPERTY to value)))
        }.withPropertyValues(
            "grants.caller-tokens.issuer=$ISSUER",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with the check flag set to \"$value\"" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains("grants.caller-check.enabled"), messages)
            assertTrue(messages.contains("true") && messages.contains("false"), messages)
            assertFalse(messages.contains("\"$value\""), "the refusal must not echo the value the caller sent: $messages")
        }
    }
}
