package dev.kore.grants.caller

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import dev.kore.grants.worker.WorkerIdentityConfig
import dev.kore.grants.worker.WorkerIdentityController
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.context.annotation.AnnotationConfigApplicationContext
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

    private fun assertRefusedStart(value: String, property: String = CALLER_CHECK_PROPERTY) {
        val flags = if (property == CALLER_CHECK_PROPERTY) {
            mapOf(property to value)
        } else {
            mapOf(property to value, CALLER_CHECK_PROPERTY to "true")
        }
        runner.withInitializer { context ->
            context.environment.propertySources.addFirst(MapPropertySource("flags-under-test", flags))
        }.withPropertyValues(
            "grants.caller-tokens.issuer=$ISSUER",
            "grants.caller-tokens.jwk-set-uri=$KEY_SET",
        ).run { context ->
            val messages = generateSequence(checkNotNull(context.startupFailure) { "grants started with $property set to \"$value\"" }) { it.cause }
                .mapNotNull { it.message }
                .joinToString("\n")

            assertTrue(messages.contains(property), messages)
            assertTrue(messages.contains("true") && messages.contains("false"), messages)
            assertFalse(messages.contains("\"$value\""), "the refusal must not echo the value the caller sent: $messages")
        }
    }

    private fun registeredBeanNames(properties: Map<String, String>): Set<String> =
        AnnotationConfigApplicationContext().use { context ->
            context.environment.propertySources.addFirst(MapPropertySource("flags-under-test", properties))
            context.register(WorkerIdentityConfig::class.java, WorkerIdentityController::class.java)
            context.beanDefinitionNames.toSet()
        }

    @Test
    fun `grants refuses to start with the worker identity flag set to yes, and names the flag and its two values`() {
        assertRefusedStart(value = "yes", property = WORKER_IDENTITY_PROPERTY)
    }

    @Test
    fun `grants refuses to start with the worker identity flag set to abc, and names the flag and its two values`() {
        assertRefusedStart(value = "abc", property = WORKER_IDENTITY_PROPERTY)
    }

    @Test
    fun `grants refuses to start with the worker identity flag set to an empty value, and names the flag and its two values`() {
        assertRefusedStart(value = "", property = WORKER_IDENTITY_PROPERTY)
    }

    @Test
    fun `the worker identity routes are registered with the worker identity flag set to TRUE and the check on`() {
        val names = registeredBeanNames(
            mapOf(WORKER_IDENTITY_PROPERTY to "TRUE", CALLER_CHECK_PROPERTY to "true"),
        )

        assertTrue(names.contains("workerIdentityController"), names.toString())
    }

    @Test
    fun `grants starts with the worker identity flag set to false, and the worker identity routes are absent`() {
        runner.withPropertyValues("grants.worker-identity.enabled=false").run { context ->
            assertNull(context.startupFailure, "grants did not start with the worker identity flag set to false")
        }
        val names = registeredBeanNames(
            mapOf(WORKER_IDENTITY_PROPERTY to "false", CALLER_CHECK_PROPERTY to "false"),
        )

        assertFalse(names.contains("workerIdentityController"), names.toString())
    }
}
