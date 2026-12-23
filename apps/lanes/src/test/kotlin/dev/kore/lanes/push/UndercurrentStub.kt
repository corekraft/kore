package dev.kore.lanes.push

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress

class UndercurrentStub(private val status: Int = 202) : AutoCloseable {
    data class Received(val method: String, val path: String, val authorization: String?, val body: String)

    private val received = mutableListOf<Received>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    val requests: List<Received>
        get() = synchronized(received) { received.toList() }

    init {
        server.createContext("/") { exchange ->
            val body = exchange.requestBody.readBytes().decodeToString()
            synchronized(received) {
                received += Received(
                    exchange.requestMethod,
                    exchange.requestURI.path,
                    exchange.requestHeaders.getFirst("Authorization"),
                    body,
                )
            }
            val answer = """{"detail":"the refused text"}""".toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, if (status == 202) -1 else answer.size.toLong())
            if (status != 202) exchange.responseBody.use { it.write(answer) }
            exchange.close()
        }
        server.start()
    }

    override fun close() = server.stop(0)
}
