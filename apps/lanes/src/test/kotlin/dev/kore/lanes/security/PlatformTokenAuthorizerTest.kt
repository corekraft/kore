package dev.kore.lanes.security

import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import dev.kore.lanes.probe.ClaimsFlagOnSeam
import java.net.InetSocketAddress
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.Date
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

class PlatformTokenAuthorizerTest {
    private val rsaKey = RSAKeyGenerator(2048).keyID("test-key").generate()
    private lateinit var issuer: String
    private lateinit var keysServer: HttpServer
    private lateinit var jwkSetUri: String
    private lateinit var authorizer: PlatformTokenAuthorizer

    @BeforeEach
    fun setUp() {
        issuer = "https://identity.example.com"

        keysServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        keysServer.createContext("/jwks.json") { exchange ->
            val body = JWKSet(rsaKey.toPublicJWK()).toString().toByteArray()
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        keysServer.start()

        jwkSetUri = "http://127.0.0.1:${keysServer.address.port}/jwks.json"
        authorizer = PlatformTokenAuthorizer(issuer, jwkSetUri)
    }

    @AfterEach
    fun tearDown() {
        keysServer.stop(0)
    }

    @Test
    fun `accepts a valid token with azp and sub`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read write",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.identity).isEqualTo("agent-role-1/person-1")
        assertThat(result.scopes).containsExactlyInAnyOrder("read", "write")
    }

    @Test
    fun `accepts a token with scopes as a space-separated list`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read write-request-state make-claim",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.scopes).containsExactlyInAnyOrder("read", "write-request-state", "make-claim")
    }

    @Test
    fun `reads the product from the kore_product claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read-lane-record",
            expiresIn = 3600,
            product = "own-lane",
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.product).isEqualTo("own-lane")
    }

    @Test
    fun `gives no product for a token with no kore_product claim, and keeps its identity and scopes`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read-lane-record",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.identity).isEqualTo("agent-role-1/person-1")
        assertThat(result.scopes).containsExactly("read-lane-record")
        assertThat(result.product).isNull()
    }

    @Test
    fun `gives no product when the kore_product claim is a list of strings`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read-lane-record",
            expiresIn = 3600,
            product = listOf("own-lane", "other-lane"),
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.product).isNull()
    }

    @Test
    fun `gives no product when the kore_product claim is a number`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read-lane-record",
            expiresIn = 3600,
            product = 7,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.product).isNull()
    }

    @Test
    fun `gives no product when the kore_product claim is blank`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read-lane-record",
            expiresIn = 3600,
            product = "",
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNotNull
        assertThat(result!!.product).isNull()
    }

    @Test
    fun `refuses a token with no azp claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = null,
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with blank azp claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with no sub claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = null,
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with blank sub claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with wrong audience`() {
        val token = createToken(
            issuer = issuer,
            audience = "agent-runtime",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with no audience`() {
        val token = createToken(
            issuer = issuer,
            audience = null,
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with no expiry claim`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = null,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses an expired token`() {
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = -3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with wrong issuer`() {
        val token = createToken(
            issuer = "https://other-issuer.example.com",
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with no scope claim`() {
        val claims = JWTClaimsSet.Builder()
            .issuer(issuer)
            .audience("lanes")
            .claim("azp", "agent-role-1")
            .claim("sub", "person-1")
            .expirationTime(Date(System.currentTimeMillis() + 3600000))
            .build()

        val token = signToken(claims)

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token with blank scope claim`() {
        val claims = JWTClaimsSet.Builder()
            .issuer(issuer)
            .audience("lanes")
            .claim("azp", "agent-role-1")
            .claim("sub", "person-1")
            .claim("scope", "")
            .expirationTime(Date(System.currentTimeMillis() + 3600000))
            .build()

        val token = signToken(claims)

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token when issuer is empty`() {
        val emptyIssuerAuthorizer = PlatformTokenAuthorizer("", jwkSetUri)
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = emptyIssuerAuthorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token when jwkSetUri is empty`() {
        val emptyUriAuthorizer = PlatformTokenAuthorizer(issuer, "")
        val token = createToken(
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = emptyUriAuthorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token signed with a different key`() {
        val otherKey = RSAKeyGenerator(2048).keyID("other-key").generate()
        val token = createTokenWithKey(
            key = otherKey,
            issuer = issuer,
            audience = "lanes",
            azp = "agent-role-1",
            sub = "person-1",
            scopes = "read",
            expiresIn = 3600,
        )

        val result = authorizer.authorize(token)

        assertThat(result).isNull()
    }

    @Test
    fun `refuses a token when key set server returns 500`() {
        val errorServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        errorServer.createContext("/jwks.json") { exchange ->
            exchange.sendResponseHeaders(500, 0)
            exchange.close()
        }
        errorServer.start()

        try {
            val errorJwkSetUri = "http://127.0.0.1:${errorServer.address.port}/jwks.json"
            val errorAuthorizer = PlatformTokenAuthorizer(issuer, errorJwkSetUri)
            val token = createToken(
                issuer = issuer,
                audience = "lanes",
                azp = "agent-role-1",
                sub = "person-1",
                scopes = "read",
                expiresIn = 3600,
            )

            val result = errorAuthorizer.authorize(token)

            assertThat(result).isNull()
        } finally {
            errorServer.stop(0)
        }
    }

    private fun createToken(
        issuer: String,
        audience: String?,
        azp: String?,
        sub: String?,
        scopes: String,
        expiresIn: Long?,
        product: Any? = null,
    ): String {
        val builder = JWTClaimsSet.Builder()
            .issuer(issuer)

        if (azp != null) {
            builder.claim("azp", azp)
        }
        if (sub != null) {
            builder.claim("sub", sub)
        }
        if (scopes.isNotEmpty()) {
            builder.claim("scope", scopes)
        }
        if (product != null) {
            builder.claim("kore_product", product)
        }

        if (audience != null) {
            builder.audience(audience)
        }

        if (expiresIn != null) {
            builder.expirationTime(Date(System.currentTimeMillis() + expiresIn * 1000))
        }

        return signToken(builder.build())
    }

    private fun signToken(claims: JWTClaimsSet): String {
        return signTokenWithKey(rsaKey, claims)
    }

    private fun createTokenWithKey(
        key: com.nimbusds.jose.jwk.RSAKey,
        issuer: String,
        audience: String?,
        azp: String?,
        sub: String?,
        scopes: String,
        expiresIn: Long?,
    ): String {
        val builder = JWTClaimsSet.Builder()
            .issuer(issuer)

        if (azp != null) {
            builder.claim("azp", azp)
        }
        if (sub != null) {
            builder.claim("sub", sub)
        }
        if (scopes.isNotEmpty()) {
            builder.claim("scope", scopes)
        }

        if (audience != null) {
            builder.audience(audience)
        }

        if (expiresIn != null) {
            builder.expirationTime(Date(System.currentTimeMillis() + expiresIn * 1000))
        }

        return signTokenWithKey(key, builder.build())
    }

    private fun signTokenWithKey(key: com.nimbusds.jose.jwk.RSAKey, claims: JWTClaimsSet): String {
        val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
        val jwt = SignedJWT(header, claims)
        jwt.sign(RSASSASigner(key))
        return jwt.serialize()
    }
}

@SpringBootTest(webEnvironment = RANDOM_PORT)
@Import(ClaimsFlagOnSeam::class)
class PlatformTokenAuthorizerHttpTest {
    @LocalServerPort
    private var port: Int = 0

    private val httpClient = HttpClient.newBuilder().build()

    companion object {
        private val rsaKey = RSAKeyGenerator(2048).keyID("http-test-key").generate()
        private lateinit var keysServer: HttpServer
        private const val ISSUER = "https://identity.example.com"

        @JvmStatic
        @DynamicPropertySource
        fun dynamicProperties(registry: DynamicPropertyRegistry) {
            keysServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
            keysServer.createContext("/jwks.json") { exchange ->
                val body = JWKSet(rsaKey.toPublicJWK()).toString().toByteArray()
                exchange.sendResponseHeaders(200, body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
            keysServer.start()

            registry.add("lanes.platform.issuer") { ISSUER }
            registry.add("lanes.platform.jwk-set-uri") { "http://127.0.0.1:${keysServer.address.port}/jwks.json" }
        }
    }

    @Test
    fun `accepts a request with a valid token and lanes-claims flag on`() {
        val token = createValidToken()
        val response = get("/probe/read", "Bearer $token")

        assertThat(response.statusCode()).isEqualTo(200)
    }

    @Test
    fun `refuses a request with no token and lanes-claims flag on`() {
        val response = get("/probe/read", null)

        assertThat(response.statusCode()).isEqualTo(401)
    }

    private fun get(path: String, authorization: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder()
            .uri(URI.create("http://localhost:$port$path"))
            .GET()
        if (authorization != null) {
            builder.header("Authorization", authorization)
        }
        return httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun createValidToken(): String {
        val claims = JWTClaimsSet.Builder()
            .issuer(ISSUER)
            .audience("lanes")
            .claim("azp", "test-client")
            .claim("sub", "test-subject")
            .claim("scope", "read")
            .expirationTime(Date(System.currentTimeMillis() + 3600000))
            .build()

        val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(rsaKey.keyID).build()
        val jwt = SignedJWT(header, claims)
        jwt.sign(RSASSASigner(rsaKey))
        return jwt.serialize()
    }
}
