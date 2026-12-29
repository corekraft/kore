package dev.kore.lanes.registration

import com.nimbusds.jose.JOSEException
import com.nimbusds.jose.crypto.RSASSAVerifier
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.text.ParseException
import tools.jackson.databind.ObjectMapper
import tools.jackson.databind.node.ObjectNode
import tools.jackson.databind.json.JsonMapper

enum class FakeMode { STORES_WHAT_IT_GETS, DROPS_SPEND_CENTS, CHANGES_A_STATION, READS_AS_HTML, REFUSES_THE_BODY, REFUSES_THE_PRODUCT, FAILS_ON_SERVER }

class FakeRegistrationApi(private val mode: FakeMode, private val trusted: RegistrationKeys) : AutoCloseable {
    private val mapper: ObjectMapper = JsonMapper.builder().build()
    private val client = HttpClient.newHttpClient()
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
            !isTrusted(authorization) -> 401 to """{"error":"token not trusted by the served key set"}"""
            method == "POST" && path == SUBJECTS_PATH && mode == FakeMode.REFUSES_THE_BODY ->
                422 to """{"error":"field spendCents is not allowed"}"""
            method == "POST" && path == SUBJECTS_PATH && mode == FakeMode.REFUSES_THE_PRODUCT ->
                403 to """{"rule":"product-not-allowed"}"""
            method == "POST" && path == SUBJECTS_PATH && mode == FakeMode.FAILS_ON_SERVER ->
                500 to """{"error":"internal error"}"""
            method == "POST" && path == SUBJECTS_PATH -> {
                val product = mapper.readTree(body).get("product").asString()
                stored[product] = storedBodyOf(body)
                202 to ""
            }
            method == "GET" && path.startsWith("$SUBJECTS_PATH/lane/") && mode == FakeMode.READS_AS_HTML ->
                200 to "<html><body>Sign in to continue</body></html>"
            method == "GET" && path.startsWith("$SUBJECTS_PATH/lane/") ->
                stored[path.removePrefix("$SUBJECTS_PATH/lane/")]?.let { 200 to it }
                    ?: (404 to """{"error":"no subject for this product"}""")
            else -> 404 to """{"error":"no route for $method $path"}"""
        }

    private fun isTrusted(authorization: String?): Boolean {
        if (authorization == null || !authorization.startsWith("Bearer ")) return false
        return try {
            val jwt = SignedJWT.parse(authorization.removePrefix("Bearer "))
            val key = servedKeySet().getKeyByKeyId(jwt.header.keyID) as? RSAKey ?: return false
            val claims = jwt.jwtClaimsSet
            jwt.verify(RSASSAVerifier(key.toRSAPublicKey())) &&
                claims.issuer == trusted.issuer &&
                RegistrationKeys.AUDIENCE in claims.audience &&
                claims.subject == RegistrationKeys.SUBJECT
        } catch (failure: ParseException) {
            false
        } catch (failure: JOSEException) {
            false
        } catch (failure: IOException) {
            false
        }
    }

    private fun servedKeySet(): JWKSet {
        val request = HttpRequest.newBuilder(URI.create(trusted.keySetAddress)).GET().build()
        return JWKSet.parse(client.send(request, HttpResponse.BodyHandlers.ofString()).body())
    }

    private fun storedBodyOf(body: String): String =
        when (mode) {
            FakeMode.DROPS_SPEND_CENTS -> withoutSpendCents(body)
            FakeMode.CHANGES_A_STATION -> withDeliveringPlusOne(body)
            else -> body
        }

    private fun withoutSpendCents(body: String): String {
        val root = mapper.readTree(body) as ObjectNode
        root.get("requests").forEach { (it as ObjectNode).remove("spendCents") }
        return mapper.writeValueAsString(root)
    }

    private fun withDeliveringPlusOne(body: String): String {
        val root = mapper.readTree(body) as ObjectNode
        val stations = root.get("stations") as ObjectNode
        stations.put("delivering", stations.get("delivering").asInt() + 1)
        return mapper.writeValueAsString(root)
    }

    override fun close() = server.stop(0)

    private companion object {
        const val SUBJECTS_PATH = "/api/registration/subjects"
    }
}
