package dev.kore.bff.signin

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.util.Date
import java.util.concurrent.Executors

internal object FakeIssuer {
    const val CLIENT_ID = "golden-path"
    const val SUBJECT = "probe-subject-7f3a"
    const val ACCESS_TOKEN = "probe-access-token-4b1e"
    const val REFRESH_TOKEN = "probe-refresh-token-9d2c"

    private val key = RSAKeyGenerator(2048).keyID("fake-issuer-key").generate()

    private val server: HttpServer =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/.well-known/openid-configuration") { respond(it, discovery()) }
            createContext("/jwks") { respond(it, """{"keys":[${key.toPublicJWK().toJSONString()}]}""") }
            createContext("/token") { respond(it, tokenResponse(formValue(it, "code"))) }
            executor = Executors.newSingleThreadExecutor { Thread(it).apply { isDaemon = true } }
            start()
        }

    val uri: String = "http://127.0.0.1:${server.address.port}"

    private fun discovery(): String =
        """{"issuer":"$uri","authorization_endpoint":"$uri/authorize","token_endpoint":"$uri/token",""" +
            """"jwks_uri":"$uri/jwks","response_types_supported":["code"],"subject_types_supported":["public"],""" +
            """"id_token_signing_alg_values_supported":["RS256"]}"""

    private fun tokenResponse(nonce: String): String =
        """{"access_token":"$ACCESS_TOKEN","token_type":"Bearer","expires_in":300,""" +
            """"refresh_token":"$REFRESH_TOKEN","scope":"openid profile","id_token":"${idToken(nonce)}"}"""

    private fun idToken(nonce: String): String {
        val claims = JWTClaimsSet.Builder()
            .issuer(uri)
            .subject(SUBJECT)
            .audience(CLIENT_ID)
            .claim("nonce", nonce)
            .issueTime(Date())
            .expirationTime(Date(System.currentTimeMillis() + 300_000))
            .build()
        val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
        return SignedJWT(header, claims).apply { sign(RSASSASigner(key)) }.serialize()
    }

    private fun formValue(exchange: HttpExchange, name: String): String =
        exchange.requestBody.readBytes().toString(Charsets.UTF_8)
            .split("&")
            .map { it.split("=", limit = 2) }
            .first { it[0] == name }
            .let { URLDecoder.decode(it[1], Charsets.UTF_8) }

    private fun respond(exchange: HttpExchange, body: String) {
        val bytes = body.toByteArray()
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(200, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
    }
}
