package dev.kore.agentruntime.flags

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.ObjectMapper

class AppFlagsTest {
    private val flag = "agent-runtime.sandbox-api"
    private val goodAnswer = "{\"key\":\"$flag\",\"value\":true,\"reason\":\"TARGETING_MATCH\",\"variant\":\"on\",\"metadata\":{}}"

    @Test
    fun `a read of a known pair makes no network call`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, goodAnswer)
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1")

            assertTrue(flags.isOn(flag, "user-1"))
            assertEquals(1, stub.calls)

            repeat(100) { assertTrue(flags.isOn(flag, "user-1")) }

            assertEquals(1, stub.calls)
        }
    }

    @Test
    fun `the first read of a new pair makes one call and answers off when the call times out`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, goodAnswer, delayMillis = 1_000L)
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1")

            assertFalse(flags.isOn(flag, "user-1"))
            assertEquals(1, stub.calls)

            assertFalse(flags.isOn(flag, "user-1"))
            assertEquals(1, stub.calls)
        }
    }

    @Test
    fun `a cold start reads off until the first good answer`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 503, "{}")
            val flags = AppFlags.withOfrep(stub.baseUrl, "key-1")

            assertFalse(flags.isOn(flag, "user-1"))

            stub.record(flag, 200, goodAnswer)

            assertTrue(flags.isOn(flag, "user-2"))
        }
    }

    @Test
    fun `a flag with no entry reads its default, off`() {
        StubOfrepServer().use { stub ->
            assertFalse(AppFlags.withOfrep(stub.baseUrl, "key-1").isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a first read sends the targeting key and no other field`() {
        StubOfrepServer().use { stub ->
            stub.record(flag, 200, goodAnswer)
            AppFlags.withOfrep(stub.baseUrl, "key-1").isOn(flag, "user-1")

            val sent = ObjectMapper().readTree(stub.sentBodies.single())

            assertEquals("{\"context\":{\"targetingKey\":\"user-1\"}}", sent.toString())
        }
    }
}
