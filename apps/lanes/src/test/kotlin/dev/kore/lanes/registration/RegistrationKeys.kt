package dev.kore.lanes.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.time.Instant
import java.util.Date

class RegistrationKeys : AutoCloseable {
    private val pair: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private val keySetJson: String = JWKSet(RSAKey.Builder(pair.public as RSAPublicKey).keyID(KEY_ID).build()).toString()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val issuer: String = "http://127.0.0.1:${server.address.port}"
    val keySetAddress: String = issuer + KEY_SET_PATH

    init {
        server.createContext(KEY_SET_PATH) { exchange ->
            val bytes = keySetJson.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    fun tokenFor(audience: String): String {
        val now = Instant.now()
        val claims =
            JWTClaimsSet.Builder()
                .issuer(issuer)
                .audience(audience)
                .subject("lanes")
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(TOKEN_SECONDS)))
                .build()
        val token = SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(KEY_ID).build(), claims)
        token.sign(RSASSASigner(pair.private))
        return token.serialize()
    }

    fun settingsForOperator(): String =
        "Give Undercurrent these settings for the registration token:\n" +
            "  issuer: $issuer\n" +
            "  key set address: $keySetAddress\n" +
            "  audience: $AUDIENCE\n" +
            "The key set address is served on 127.0.0.1 for this run only."

    override fun close() = server.stop(0)

    companion object {
        const val AUDIENCE = "undercurrent-registration"
        private const val KEY_ID = "lanes-registration-contract"
        private const val KEY_SET_PATH = "/.well-known/jwks.json"
        private const val TOKEN_SECONDS = 300L
    }
}
