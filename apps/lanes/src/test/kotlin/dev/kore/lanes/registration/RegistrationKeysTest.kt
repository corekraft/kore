package dev.kore.lanes.registration

import com.nimbusds.jose.crypto.RSASSAVerifier
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jwt.SignedJWT
import java.net.BindException
import java.net.ServerSocket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class RegistrationKeysTest {
    @Test
    fun `serves a key set that verifies the token of the run, with its issuer, audience, subject and expiry`() {
        RegistrationKeys().use { keys ->
            val keySet = JWKSet.parse(fetch(keys.keySetAddress))
            val token = SignedJWT.parse(keys.tokenFor(RegistrationKeys.AUDIENCE))
            val key = keySet.getKeyByKeyId(token.header.keyID) as RSAKey
            assertThat(token.verify(RSASSAVerifier(key.toRSAPublicKey()))).isTrue()

            val claims = token.jwtClaimsSet
            assertThat(claims.issuer).isEqualTo(keys.issuer)
            assertThat(claims.audience).containsExactly(RegistrationKeys.AUDIENCE)
            assertThat(claims.subject).isEqualTo(RegistrationKeys.SUBJECT)
            assertThat(Duration.between(claims.issueTime.toInstant(), claims.expirationTime.toInstant()))
                .isEqualTo(Duration.ofMinutes(5))
        }
    }

    @Test
    fun `serves a key set with the public key only, so no private key part leaves the run`() {
        RegistrationKeys().use { keys ->
            val keySet = JWKSet.parse(fetch(keys.keySetAddress))
            assertThat(keySet.keys).hasSize(1)
            assertThat(keySet.keys.single().isPrivate).isFalse()
        }
    }

    @Test
    fun `fails naming the host, the port, the cause, a next step and the key set variables when the port is in use`() {
        ServerSocket(0).use { busy ->
            val port = busy.localPort
            assertThatThrownBy { RegistrationKeys(port = port) }
                .isInstanceOf(IllegalStateException::class.java)
                .hasCauseInstanceOf(BindException::class.java)
                .hasMessageContaining("127.0.0.1 port $port")
                .hasMessageContaining("The cause:")
                .hasMessageContaining("Pass a free port and a local host, or omit them for loopback and a free port.")
                .hasMessageContaining(RegistrationTarget.KEY_SET_HOST_VARIABLE)
                .hasMessageContaining(RegistrationTarget.KEY_SET_PORT_VARIABLE)
        }
    }

    private fun fetch(address: String): String {
        val response =
            HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create(address)).GET().build(),
                HttpResponse.BodyHandlers.ofString(),
            )
        assertThat(response.statusCode()).describedAs("the status of GET $address").isEqualTo(200)
        return response.body()
    }
}
