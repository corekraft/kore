package dev.kore.agentruntime.credentials

import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class CredentialBindingFakeTest {
    private val bindings = FakeCredentialBinding()

    private fun request(worker: String) = BindRequest(
        workerIdentityId = worker,
        sandboxId = "sbx-$worker",
        suborg = "factory",
        podAddress = "10.42.0.7",
        secrets = listOf("model-key"),
        expiresAt = Instant.parse("2026-12-22T12:00:00Z"),
    )

    @Test
    fun `the binding fake forgets a worker after unbind, and a second unbind does nothing`() {
        repeat(2) { bindings.bind(request("worker-1")) }
        bindings.bind(request("worker-2"))
        assertEquals(request("worker-1"), bindings.bindingOf("worker-1"))

        repeat(2) { bindings.unbind("worker-1") }

        assertNull(bindings.bindingOf("worker-1"))
        assertEquals(request("worker-2"), bindings.bindingOf("worker-2"))
    }

    @Test
    fun `refuses a late bind after unbind, and another request for a bound worker`() {
        bindings.bind(request("worker-1"))
        assertThrows(IllegalStateException::class.java) {
            bindings.bind(request("worker-1").copy(podAddress = "10.42.0.8"))
        }
        assertEquals(request("worker-1"), bindings.bindingOf("worker-1"))

        bindings.unbind("worker-1")

        assertThrows(IllegalStateException::class.java) { bindings.bind(request("worker-1")) }
        assertNull(bindings.bindingOf("worker-1"))
    }
}
