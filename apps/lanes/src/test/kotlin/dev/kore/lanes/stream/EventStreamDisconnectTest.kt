package dev.kore.lanes.stream

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.probe.FakeAuthorizerSeam
import dev.kore.lanes.security.FakeAuthorizer
import java.net.Socket
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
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
            val request =
                "GET /events/stream?product=disconnect-empty HTTP/1.1\r\n" +
                    "Host: localhost\r\n" +
                    "Authorization: Bearer $readToken\r\n" +
                    "Accept: text/event-stream\r\n" +
                    "\r\n"
            socket.getOutputStream().write(request.toByteArray())
            socket.getOutputStream().flush()
            awaitSubscriptions(1)
        }

        awaitSubscriptions(0)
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

    override fun subscribe(listener: (StoredEvent) -> Unit): AutoCloseable {
        val subscription = inner.subscribe(listener)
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
