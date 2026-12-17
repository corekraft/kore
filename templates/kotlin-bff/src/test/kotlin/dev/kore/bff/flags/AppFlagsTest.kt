package dev.kore.bff.flags

import dev.openfeature.contrib.providers.ofrep.OfrepProvider
import dev.openfeature.contrib.providers.ofrep.OfrepProviderOptions
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.ObjectMapper

class AppFlagsTest {
    private val flag = "golden-path-example-banner"
    private val goodAnswer = "{\"key\":\"$flag\",\"value\":true,\"reason\":\"TARGETING_MATCH\",\"variant\":\"on\",\"metadata\":{}}"

    private fun withStub(block: (StubOfrepServer, AppFlags) -> Unit) {
        StubOfrepServer().use { stub ->
            val provider = OfrepProvider.constructProvider(
                OfrepProviderOptions.builder().baseUrl(stub.baseUrl).build(),
            )
            block(stub, AppFlags(provider))
        }
    }

    @Test
    fun `a request reads memory and makes no network call to the service`() {
        withStub { stub, flags ->
            stub.record(flag, 200, goodAnswer)
            flags.refresh(flag, "user-1")

            repeat(100) { assertTrue(flags.isOn(flag, "user-1")) }

            assertEquals(1, stub.calls)
        }
    }

    @Test
    fun `a cold start reads every flag off until the first good answer`() {
        withStub { stub, flags ->
            stub.record(flag, 200, goodAnswer)

            assertFalse(flags.isOn(flag, "user-1"))
            assertEquals(0, stub.calls)

            flags.refresh(flag, "user-1")

            assertTrue(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a flag with no entry reads its default, off`() {
        withStub { _, flags ->
            flags.refresh(flag, "user-1")

            assertFalse(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `a failed refresh keeps the flag off`() {
        withStub { stub, flags ->
            stub.record(flag, 503, "{}")
            flags.refresh(flag, "user-1")

            assertFalse(flags.isOn(flag, "user-1"))
        }
    }

    @Test
    fun `an answer for one user reads for that user only`() {
        withStub { stub, flags ->
            stub.record(flag, 200, goodAnswer)
            flags.refresh(flag, "user-1")

            assertTrue(flags.isOn(flag, "user-1"))
            assertFalse(flags.isOn(flag, "user-2"))
        }
    }

    @Test
    fun `a refresh sends the targeting key and no other field`() {
        withStub { stub, flags ->
            stub.record(flag, 200, goodAnswer)
            flags.refresh(flag, "user-1")

            val sent = ObjectMapper().readTree(stub.sentBodies.single())

            assertEquals("{\"context\":{\"targetingKey\":\"user-1\"}}", sent.toString())
        }
    }
}
