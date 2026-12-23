package dev.kore.lanes.registration

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import java.net.BindException
import java.net.InetSocketAddress
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.time.Instant
import java.util.Date
import java.util.UUID

class RegistrationKeys(advertisedHost: String = "127.0.0.1", port: Int = 0) : AutoCloseable {
    private val pair: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private val keyId: String = "lanes-" + UUID.randomUUID()
    private val keySetJson: String = JWKSet(RSAKey.Builder(pair.public as RSAPublicKey).keyID(keyId).build()).toString()
    private val server =
        try {
            HttpServer.create(InetSocketAddress("0.0.0.0", port), 0)
        } catch (failure: BindException) {
            throw IllegalStateException(
                "Cannot bind the key set port $port: ${failure.message}. The port may be in use, or a port below 1024 " +
                    "may need privileges. Free the port, or set ${RegistrationTarget.KEY_SET_PORT_VARIABLE} to another " +
                    "number from 1 to 65535, or unset it for a free port.",
                failure,
            )
        }
    val issuer: String = "http://$advertisedHost:${server.address.port}"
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

    fun tokenFor(audience: String, subject: String = SUBJECT): String {
        val now = Instant.now()
        val claims =
            JWTClaimsSet.Builder()
                .issuer(issuer)
                .audience(audience)
                .subject(subject)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(TOKEN_SECONDS)))
                .build()
        val token = SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID(keyId).build(), claims)
        token.sign(RSASSASigner(pair.private))
        return token.serialize()
    }

    fun settingsForOperator(): String =
        "Set these variables in Undercurrent for the registration token:\n" +
            "  UNDERCURRENT_REGISTRATION_ISSUER=$issuer\n" +
            "  UNDERCURRENT_REGISTRATION_JWKS=$keySetAddress\n" +
            "  UNDERCURRENT_REGISTRATION_SUBJECTS=$SUBJECT, which is the sub of the token\n" +
            "  audience: $AUDIENCE\n" +
            "The key set is served only while this run lasts, and its key changes on every run."

    override fun close() = server.stop(0)

    companion object {
        const val AUDIENCE = "undercurrent-registration"
        const val SUBJECT = "lanes"
        private const val KEY_SET_PATH = "/.well-known/jwks.json"
        private const val TOKEN_SECONDS = 300L
    }
}
