package dev.kore.agentruntime.flags

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger

class StubOfrepServer : AutoCloseable {
    private val recorded = ConcurrentHashMap<String, Recorded>()
    private val requests = AtomicInteger()
    private val bodies = CopyOnWriteArrayList<String>()
    private val authorizations = CopyOnWriteArrayList<String>()
    private val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)

    val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    val calls: Int
        get() = requests.get()

    val sentBodies: List<String>
        get() = bodies.toList()

    val sentAuthorizations: List<String>
        get() = authorizations.toList()

    init {
        server.createContext(EVALUATE_PREFIX) { exchange -> answer(exchange) }
        server.start()
    }

    fun record(flag: String, status: Int, body: String, delayMillis: Long = 0L, retryAfter: String? = null) {
        recorded[flag] = Recorded(status, body, delayMillis, retryAfter)
    }

    private fun answer(exchange: HttpExchange) {
        requests.incrementAndGet()
        authorizations.add(exchange.requestHeaders.getFirst("Authorization") ?: "none")
        bodies.add(exchange.requestBody.readBytes().toString(Charsets.UTF_8))
        val flag = exchange.requestURI.path.removePrefix(EVALUATE_PREFIX)
        val reply = recorded[flag] ?: Recorded(NOT_FOUND, notFound(flag), 0L)
        if (reply.delayMillis > 0) {
            Thread.sleep(reply.delayMillis)
        }
        val bytes = reply.body.toByteArray(Charsets.UTF_8)
        exchange.responseHeaders.add("Content-Type", "application/json")
        reply.retryAfter?.let { exchange.responseHeaders.add("Retry-After", it) }
        exchange.sendResponseHeaders(reply.status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }

    override fun close() {
        server.stop(0)
    }

    private data class Recorded(val status: Int, val body: String, val delayMillis: Long, val retryAfter: String? = null)

    companion object {
        const val EVALUATE_PREFIX = "/ofrep/v1/evaluate/flags/"
        private const val NOT_FOUND = 404

        fun notFound(flag: String): String =
            "{\"key\":\"$flag\",\"errorCode\":\"FLAG_NOT_FOUND\",\"errorDetails\":\"Flag $flag does not exist\"}"
    }
}
