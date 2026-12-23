package dev.kore.credentialprovider

import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.net.URI
import java.time.Instant

class GrantsWorkerGrantsTest {
    private lateinit var server: HttpServer

    @BeforeEach
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.start()
    }

    @AfterEach
    fun stop() {
        server.stop(0)
    }

    private fun answer(status: Int, body: String = "", location: String? = null) {
        server.createContext("/api/v1/worker-identities") { exchange ->
            location?.let { exchange.responseHeaders.add("Location", it) }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
            exchange.close()
        }
    }

    private fun grants() = GrantsWorkerGrants(URI.create("http://127.0.0.1:${server.address.port}/"))

    @Test
    fun `reads the worker identity of an active sandbox`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
                """"expiresAt":"2026-12-22T11:00:00Z","state":"active"}""",
        )

        val identity = grants().findBySandbox("alpha")!!

        assertEquals("worker-alpha", identity.workerIdentityId)
        assertEquals("acme", identity.suborg)
        assertEquals(setOf("payments"), identity.secretNames)
        assertEquals(Instant.parse("2026-12-22T11:00:00Z"), identity.endsAt)
        assertFalse(identity.revoked)
    }

    @Test
    fun `refuses an identity whose state is not active`() {
        answer(
            200,
            """{"workerIdentityId":"worker-alpha","suborg":"acme","secrets":["payments"],""" +
                """"expiresAt":"2026-12-22T11:00:00Z","state":"revoked"}""",
        )

        assertNull(grants().findBySandbox("alpha"))
    }

    @Test
    fun `fails on a redirect instead of following it`() {
        answer(302, location = "http://127.0.0.1:9/elsewhere")

        assertThrows(GrantsFailure::class.java) { grants().findBySandbox("alpha") }
    }
}
