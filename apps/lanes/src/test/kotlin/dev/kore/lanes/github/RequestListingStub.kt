package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

data class StubHit(val target: String, val authorization: String?)

data class StubAnswer(val status: Int, val body: String, val headers: Map<String, String> = emptyMap())

class RequestListingStub(private val answer: (target: String) -> StubAnswer) : AutoCloseable {
    private val received = mutableListOf<StubHit>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    val hits: List<StubHit>
        get() = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val target = exchange.requestURI.toString()
            synchronized(received) {
                received += StubHit(target, exchange.requestHeaders.getFirst("Authorization"))
            }
            val reply = answer(target)
            reply.headers.forEach { (name, value) -> exchange.responseHeaders.add(name, value) }
            exchange.responseHeaders.add("Content-Type", "application/json")
            val bytes = reply.body.toByteArray()
            exchange.sendResponseHeaders(reply.status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    override fun close() = server.stop(0)
}
