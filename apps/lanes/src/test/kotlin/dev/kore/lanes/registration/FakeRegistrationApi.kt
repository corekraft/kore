package dev.kore.lanes.registration

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import tools.jackson.databind.node.ArrayNode
import tools.jackson.databind.node.ObjectNode
import tools.jackson.databind.json.JsonMapper

enum class FakeMode { STORES_WHAT_IT_GETS, DROPS_SPEND_CENTS, LOSES_THE_SUBJECT, REJECTS_EVERY_TOKEN, CHANGES_A_STATION }

class FakeRegistrationApi(private val mode: FakeMode) : AutoCloseable {
    private val mapper = JsonMapper.builder().build()
    private val stored = mutableMapOf<String, String>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val baseUrl: String = "http://127.0.0.1:${server.address.port}"

    init {
        server.createContext(SUBJECTS_PATH) { exchange ->
            val body = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
            val (status, answer) =
                answer(
                    method = exchange.requestMethod,
                    path = exchange.requestURI.path,
                    body = body,
                    authorization = exchange.requestHeaders.getFirst("Authorization"),
                )
            val bytes = answer.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    private fun answer(method: String, path: String, body: String, authorization: String?): Pair<Int, String> =
        when {
            authorization?.startsWith("Bearer ") != true -> 401 to """{"error":"unauthorized"}"""
            mode == FakeMode.REJECTS_EVERY_TOKEN -> 401 to """{"error":"token signature not trusted"}"""
            method == "POST" && path == SUBJECTS_PATH -> {
                val product = mapper.readTree(body).get("product").asString()
                if (mode != FakeMode.LOSES_THE_SUBJECT) {
                    stored[product] = storedBodyOf(body)
                }
                200 to ""
            }
            method == "GET" && path.startsWith("$SUBJECTS_PATH/lane/") ->
                stored[path.removePrefix("$SUBJECTS_PATH/lane/")]?.let { 200 to it }
                    ?: (404 to """{"error":"no subject for this product"}""")
            else -> 404 to """{"error":"no route for $method $path"}"""
        }

    private fun storedBodyOf(body: String): String =
        when (mode) {
            FakeMode.DROPS_SPEND_CENTS -> withoutSpendCents(body)
            FakeMode.CHANGES_A_STATION -> withDeliveringPlusOne(body)
            else -> body
        }

    private fun withoutSpendCents(body: String): String {
        val root = mapper.readTree(body) as ObjectNode
        (root.get("requests") as ArrayNode).forEach { (it as ObjectNode).remove("spendCents") }
        return mapper.writeValueAsString(root)
    }

    private fun withDeliveringPlusOne(body: String): String {
        val root = mapper.readTree(body) as ObjectNode
        val stations = root.get("stations") as ObjectNode
        stations.put("delivering", stations.get("delivering").asInt() + 1)
        return mapper.writeValueAsString(root)
    }

    override fun close() = server.stop(0)

    companion object {
        private const val SUBJECTS_PATH = "/api/registration/subjects"
    }
}
