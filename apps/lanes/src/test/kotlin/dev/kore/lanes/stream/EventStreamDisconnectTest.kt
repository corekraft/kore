package dev.kore.lanes.stream

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.Socket
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary

private const val APPEND_RETURN_LIMIT_MILLIS = 5_000L

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(FakeAuthorizerSeam::class, DisconnectFlagOnSeam::class, CountingEventStoreSeam::class)
class EventStreamDisconnectTest {
    @LocalServerPort
    private var port: Int = 0

    @Autowired
    private lateinit var authorizer: FakeAuthorizer

    @Autowired
    private lateinit var store: CountingEventStore

    @Test
    fun `ends the subscription when a client disconnects from a product with no new events`() {
        val readToken = listOf("disconnect", "read").joinToString("-")
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))

        Socket("localhost", port).use { socket ->
            sendStreamRequest(socket, "disconnect-empty", readToken)
            awaitSubscriptions(1)
        }

        awaitSubscriptions(0)
    }

    @Test
    fun `ends the subscription of a second stream when a first reader does not read`() {
        val readToken = listOf("disconnect", "read").joinToString("-")
        authorizer.clear()
        authorizer.grant(readToken, "caller", setOf("read"))
        val slowProduct = "disconnect-slow-reader"
        val fastProduct = "disconnect-fast-reader"
        val slow = Socket("localhost", port)
        val append = AtomicReference<Thread?>(null)
        try {
            sendStreamRequest(slow, slowProduct, readToken)
            awaitSubscriptions(1)
            append.set(
                Thread.ofVirtual().start {
                    store.append(
                        NewEvent(
                            "slot-free",
                            slowProduct,
                            "2026-12-23T09:00:00Z",
                            mapOf("blob" to "x".repeat(8_000_000)),
                        ),
                    )
                },
            )
            val appendThread = append.get()!!
            appendThread.join(APPEND_RETURN_LIMIT_MILLIS)
            assertThat(appendThread.isAlive).isFalse()
            assertThat(store.activeSubscriptions()).isEqualTo(1)

            Socket("localhost", port).use { fast ->
                sendStreamRequest(fast, fastProduct, readToken)
                awaitSubscriptions(2)
            }

            awaitSubscriptions(1)
        } finally {
            slow.close()
            append.get()?.join(5_000)
        }
    }

    private fun sendStreamRequest(socket: Socket, product: String, readToken: String) {
        val request =
            "GET /events/stream?product=$product HTTP/1.1\r\n" +
                "Host: localhost\r\n" +
                "Authorization: Bearer $readToken\r\n" +
                "Accept: text/event-stream\r\n" +
                "\r\n"
        socket.getOutputStream().write(request.toByteArray())
        socket.getOutputStream().flush()
    }

    private fun awaitSubscriptions(expected: Int) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
        while (System.nanoTime() < deadline) {
            if (store.activeSubscriptions() == expected) return
            Thread.sleep(25)
        }
        assertThat(store.activeSubscriptions()).isEqualTo(expected)
    }
}

class CountingEventStore(private val inner: EventStore) : EventStore {
    private val active = AtomicInteger()

    fun activeSubscriptions(): Int = active.get()

    override fun append(event: NewEvent): StoredEvent? = inner.append(event)

    override fun after(product: String, afterId: Long): List<StoredEvent> = inner.after(product, afterId)

    override fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit): AutoCloseable {
        val subscription = inner.subscribe(listener, onEnded)
        active.incrementAndGet()
        val closed = AtomicBoolean(false)
        return AutoCloseable {
            if (closed.compareAndSet(false, true)) active.decrementAndGet()
            subscription.close()
        }
    }
}

@TestConfiguration(proxyBeanMethods = false)
class DisconnectFlagOnSeam {
    @Bean
    @Primary
    fun disconnectFlagOn(): FlagSource = { flagName -> flagName == "lanes-weights" }
}

@TestConfiguration(proxyBeanMethods = false)
class CountingEventStoreSeam {
    @Bean
    @Primary
    fun countingEventStore(flags: FlagSource): CountingEventStore =
        CountingEventStore(FlagGatedEventStore(flags, InMemoryEventStore()))
}
