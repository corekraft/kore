package dev.kore.flags

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.core.io.DefaultResourceLoader
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtException
import org.springframework.security.oauth2.jwt.JwtValidators
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.time.Instant
import java.util.Date

class KeycloakTokenTest {
    @TempDir
    lateinit var directory: Path

    private val issuer = "https://keycloak.example.test/realms/platform"
    private val testKeySet: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private val otherKeySet: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()

    private fun decoderFor(keySet: KeyPair): NimbusJwtDecoder =
        NimbusJwtDecoder.withPublicKey(keySet.public as RSAPublicKey).build().apply {
            setJwtValidator(JwtValidators.createDefaultWithIssuer(issuer))
        }

    private fun callers(withKeySet: Boolean = true): Callers {
        val roles = directory.resolve("roles.yaml")
        Files.writeString(roles, ROLES_FILE)
        return Callers(
            roles.toUri().toString(),
            DefaultResourceLoader(),
            if (withKeySet) decoderFor(testKeySet) else null,
        )
    }

    private fun token(
        client: String,
        signedBy: KeyPair = testKeySet,
        tokenIssuer: String = issuer,
        expiresAt: Instant = Instant.now().plusSeconds(300),
        groups: List<String>? = null,
        extraClaims: Map<String, Any> = emptyMap(),
    ): String {
        val claims = JWTClaimsSet.Builder()
            .issuer(tokenIssuer)
            .subject("service-account-$client")
            .claim("azp", client)
            .expirationTime(Date.from(expiresAt))
            .apply { if (groups != null) claim("groups", groups) }
            .apply { extraClaims.forEach { (name, value) -> claim(name, value) } }
            .build()
        val signed = SignedJWT(JWSHeader.Builder(JWSAlgorithm.RS256).keyID("test-key").build(), claims)
        signed.sign(RSASSASigner(signedBy.private))
        return signed.serialize()
    }

    @Test
    fun `a token the test key set signs for a mapped client gives that client's role`() {
        val caller = callers().resolve("Bearer ${token("flags-platform-agent")}")

        assertEquals(Role.PLATFORM_AGENT, caller.role)
    }

    @Test
    fun `each of the four clients gives its role and is named by its client id`() {
        val cli = token("flags-cli", groups = listOf("platform-operators"))
        val expected = listOf(
            Triple("flags-platform-agent", token("flags-platform-agent"), Role.PLATFORM_AGENT),
            Triple("flags-lane-agent", token("flags-lane-agent"), Role.LANE_AGENT),
            Triple("flags-hold-mirror", token("flags-hold-mirror"), Role.HOLD_MIRROR),
            Triple("flags-cli", cli, Role.OPERATOR),
        )

        for ((client, jwt, role) in expected) {
            val caller = callers().resolve("Bearer $jwt")

            assertEquals(role, caller.role, "client $client")
            assertEquals(client, caller.actor, "client $client")
            assertEquals(null, caller.app, "client $client")
        }
    }

    @Test
    fun `the roles yaml the service ships maps each of the four clients to its role`() {
        val shipped = Callers("classpath:roles.yaml", DefaultResourceLoader(), decoderFor(testKeySet))
        val expected = listOf(
            Pair(token("flags-platform-agent"), Role.PLATFORM_AGENT),
            Pair(token("flags-lane-agent"), Role.LANE_AGENT),
            Pair(token("flags-hold-mirror"), Role.HOLD_MIRROR),
            Pair(token("flags-cli", groups = listOf("platform-operators")), Role.OPERATOR),
        )

        val roles = expected.map { (jwt, _) -> shipped.resolve("Bearer $jwt").role }

        assertEquals(expected.map { it.second }, roles)
    }

    @Test
    fun `refuses a token of a client that roles yaml does not map with KEY_UNKNOWN`() {
        val error = assertThrows(ApiException::class.java) {
            callers().resolve("Bearer ${token("some-other-client")}")
        }

        assertEquals("KEY_UNKNOWN", error.code)
        assertEquals(401, error.status.value())
    }

    @Test
    fun `refuses a flags-cli token with no platform-operators group with ROLE_REFUSED`() {
        val error = assertThrows(ApiException::class.java) {
            callers().resolve("Bearer ${token("flags-cli", groups = listOf("someone-else"))}")
        }

        assertEquals("ROLE_REFUSED", error.code)
        assertEquals(403, error.status.value())
    }

    @Test
    fun `refuses an expired token with KEY_UNKNOWN`() {
        val error = assertThrows(ApiException::class.java) {
            callers().resolve("Bearer ${token("flags-hold-mirror", expiresAt = Instant.now().minusSeconds(600))}")
        }

        assertEquals("KEY_UNKNOWN", error.code)
    }

    @Test
    fun `refuses a token with a wrong issuer with KEY_UNKNOWN`() {
        val error = assertThrows(ApiException::class.java) {
            callers().resolve("Bearer ${token("flags-hold-mirror", tokenIssuer = "https://elsewhere.example.test/realms/x")}")
        }

        assertEquals("KEY_UNKNOWN", error.code)
    }

    @Test
    fun `refuses a token that another key set signs with KEY_UNKNOWN`() {
        val error = assertThrows(ApiException::class.java) {
            callers().resolve("Bearer ${token("flags-hold-mirror", signedBy = otherKeySet)}")
        }

        assertEquals("KEY_UNKNOWN", error.code)
    }

    @Test
    fun `a role claim or a lane claim in the token grants no role`() {
        val jwt = token(
            "flags-hold-mirror",
            extraClaims = mapOf("role" to "platform-agent", "lane" to "platform-agent"),
        )

        val caller = callers().resolve("Bearer $jwt")

        assertEquals(Role.HOLD_MIRROR, caller.role)
    }

    @Test
    fun `answers 503 and names the key set when the realm key set cannot be read`() {
        val unreachable = object : JwtDecoder {
            override fun decode(token: String): Jwt = throw JwtException("Failed to fetch the key set from the realm.")
        }
        val roles = directory.resolve("roles.yaml")
        Files.writeString(roles, ROLES_FILE)
        val callers = Callers(roles.toUri().toString(), DefaultResourceLoader(), unreachable)

        val error = assertThrows(ApiException::class.java) {
            callers.resolve("Bearer ${token("flags-hold-mirror")}")
        }

        assertEquals(503, error.status.value())
        assertEquals("KEY_SET_UNREACHABLE", error.code)
        assertEquals(true, error.message.contains("flag-service.keycloak-tokens.jwk-set-uri"))
    }

    @Test
    fun `a token is refused as an unknown key while no key set is configured`() {
        val error = assertThrows(ApiException::class.java) {
            callers(withKeySet = false).resolve("Bearer ${token("flags-platform-agent")}")
        }

        assertEquals("KEY_UNKNOWN", error.code)
    }

    @Test
    fun `refuses a clients row that names an unknown role and lists the roles`() {
        val roles = directory.resolve("roles.yaml")
        Files.writeString(
            roles,
            ROLES_FILE.replace("role: platform-agent", "role: root"),
        )

        val error = assertThrows(IllegalStateException::class.java) {
            Callers(roles.toUri().toString(), DefaultResourceLoader(), decoderFor(testKeySet))
        }

        assertEquals(true, error.message!!.contains("unknown role \"root\""))
    }

    @Test
    fun `refuses to start with the Keycloak tokens on and no issuer set`() {
        val error = assertThrows(IllegalStateException::class.java) {
            KeycloakTokenConfig().keycloakJwtDecoder(issuer = "", jwkSetUri = "https://keycloak.example.test/jwks")
        }

        assertEquals(
            "flag-service.keycloak-tokens.enabled is true, but flag-service.keycloak-tokens.issuer is empty. Set it to the realm URL of the Keycloak issuer.",
            error.message,
        )
    }

    private companion object {
        val ROLES_FILE = """
            roles:
              - platform-agent
              - lane-agent
              - operator
              - app
              - hold-mirror
              - reader
            rows: []
            clients:
              - {client: flags-platform-agent, role: platform-agent}
              - {client: flags-lane-agent, role: lane-agent}
              - {client: flags-hold-mirror, role: hold-mirror}
              - {client: flags-cli, role: operator, group: platform-operators}
        """.trimIndent()
    }
}
