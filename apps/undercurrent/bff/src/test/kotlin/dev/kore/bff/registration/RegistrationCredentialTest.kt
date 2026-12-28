package dev.kore.bff.registration

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.PlainJWT
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.util.Date
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.jwt.BadJwtException
import org.springframework.security.oauth2.jwt.JwtDecoder

private const val ISSUER = "http://127.0.0.1:9443"
private const val SUBJECT = "system:serviceaccount:undercurrent-lanes:lanes"
private val ALLOWED = setOf(SUBJECT)
private val COOLDOWN: Duration = Duration.ofSeconds(10)
private val MAX_AGE: Duration = Duration.ofMinutes(5)

private fun keyWithId(kid: String): RSAKey = RSAKeyGenerator(2048).keyID(kid).generate()

private fun claims(
    issuer: String = ISSUER,
    audience: List<String> = listOf(REGISTRATION_AUDIENCE),
    subject: String = SUBJECT,
    expiresAt: Instant? = Instant.now().plusSeconds(300),
    notBefore: Instant? = null,
): JWTClaimsSet =
    JWTClaimsSet.Builder()
        .issuer(issuer)
        .subject(subject)
        .audience(audience)
        .issueTime(Date.from(Instant.now()))
        .apply { expiresAt?.let { expirationTime(Date.from(it)) } }
        .apply { notBefore?.let { notBeforeTime(Date.from(it)) } }
        .build()

private fun signedWith(
    key: RSAKey,
    claims: JWTClaimsSet,
): String {
    val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.keyID).build()
    return SignedJWT(header, claims).apply { sign(RSASSASigner(key)) }.serialize()
}

private fun bearer(token: String): String = "Bearer $token"

private const val LOOPBACK_HOST = "127.0.0.1"
private const val KEY_SET_PATH = "/keys"

private const val SETTINGS_LOGGER = "dev.kore.bff.registration.Settings"

private class SettingsOutcome(
    val accepted: Boolean,
    val events: List<ILoggingEvent>,
) {
    fun loggedText(): String = events.joinToString("\n") { it.formattedMessage }
}

private fun <T> servingKeySet(
    keys: JWKSet,
    block: (keySetUrl: String) -> T,
): T {
    val server = HttpServer.create(InetSocketAddress(LOOPBACK_HOST, 0), 0)
    server.createContext(KEY_SET_PATH) { exchange ->
        val body = keys.toString().toByteArray()
        exchange.sendResponseHeaders(200, body.size.toLong())
        exchange.responseBody.use { it.write(body) }
    }
    server.start()
    try {
        return block("http://$LOOPBACK_HOST:${server.address.port}$KEY_SET_PATH")
    } finally {
        server.stop(0)
    }
}

private fun acceptsThroughSettings(
    keys: JWKSet,
    issuer: String?,
    allowed: Set<String>,
    token: String,
): Boolean =
    servingKeySet(keys) { keySetUrl ->
        val settings =
            RegistrationSettings(
                issuer = issuer,
                keySetUrl = keySetUrl,
                senders = RegistrationSenders.parse(allowed.joinToString(",")),
            )
        registrationCredentialFrom(settings).accepts(bearer(token))
    }

private fun decideThroughSettings(
    issuer: String?,
    keySetUrl: String?,
    allowed: Set<String>,
    token: String,
): SettingsOutcome {
    val settingsLog = LoggerFactory.getLogger(SETTINGS_LOGGER) as Logger
    val appender = ListAppender<ILoggingEvent>().apply { start() }
    settingsLog.addAppender(appender)
    try {
        val settings =
            RegistrationSettings(
                issuer = issuer,
                keySetUrl = keySetUrl,
                senders = RegistrationSenders.parse(allowed.joinToString(",")),
            )
        val accepted = registrationCredentialFrom(settings).accepts(bearer(token))
        return SettingsOutcome(accepted, appender.list.toList())
    } finally {
        settingsLog.detachAppender(appender)
    }
}

private fun assertNoTokenPartLogged(
    token: String,
    events: List<ILoggingEvent>,
) {
    val logged = events.map { it.formattedMessage }
    token
        .split(".")
        .filter { it.isNotEmpty() }
        .forEach { segment ->
            logged.any { it.contains(segment) } shouldBe false
        }
}

private fun checkServing(
    keys: JWKSet,
    allowed: Set<String> = ALLOWED,
    senders: RegistrationSenders = RegistrationSenders.parse(allowed.joinToString(",")),
): RegistrationCredentialCheck =
    RegistrationCredentialCheck(
        registrationJwtDecoder(
            CachedKeySet(fetch = { keys }, cooldown = Duration.ZERO),
            ISSUER,
            allowed,
        ),
        senders,
    )

class RegistrationCredentialTest :
    DescribeSpec({
        val key = keyWithId("lanes-2026-12")
        val keys = JWKSet(listOf(key.toPublicJWK()))

        describe("the registration credential") {
            it("accepts a token from an allowed subject with the right audience and issuer") {
                checkServing(keys).accepts(bearer(signedWith(key, claims()))) shouldBe true
            }

            it(
                "gives the sender of the token's subject, with the products that subject may write"
            ) {
                val check =
                    checkServing(
                        keys,
                        allowed = setOf(SUBJECT, "other"),
                        senders = RegistrationSenders.parse("$SUBJECT=undercurrent,other"),
                    )
                val sender = check.senderOf(bearer(signedWith(key, claims())))!!
                sender.subject shouldBe SUBJECT
                sender.writes("undercurrent") shouldBe true
                sender.writes("pilot-product") shouldBe false
            }

            it("refuses a request with no credential") {
                checkServing(keys).accepts(null) shouldBe false
            }

            it("refuses a credential that is not a bearer token") {
                checkServing(keys).accepts("Basic abc") shouldBe false
            }

            it("refuses a token for another audience") {
                val token = signedWith(key, claims(audience = listOf("undercurrent-publisher")))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token that names the registration audience and another audience") {
                val audiences = listOf(REGISTRATION_AUDIENCE, "undercurrent-publisher")
                val token = signedWith(key, claims(audience = audiences))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token from another service account in the same namespace") {
                val subject = "system:serviceaccount:undercurrent-lanes:other"
                val token = signedWith(key, claims(subject = subject))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token from the same service account name in another namespace") {
                val subject = "system:serviceaccount:other-namespace:lanes"
                val token = signedWith(key, claims(subject = subject))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a subject that only starts with an allowed subject") {
                val token = signedWith(key, claims(subject = "$SUBJECT-extra"))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a subject that only ends with an allowed subject") {
                val token = signedWith(key, claims(subject = "extra-$SUBJECT"))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token from another issuer") {
                val token = signedWith(key, claims(issuer = "http://127.0.0.1:9999"))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses an expired token") {
                val token = signedWith(key, claims(expiresAt = Instant.now().minusSeconds(3600)))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token that is not yet valid") {
                val token = signedWith(key, claims(notBefore = Instant.now().plusSeconds(3600)))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a token whose signature does not match the key set") {
                val forged = keyWithId("lanes-2026-12")
                checkServing(keys).accepts(bearer(signedWith(forged, claims()))) shouldBe false
            }

            it(
                "refuses an unsigned token with the alg none, and accepts a signed token beside it"
            ) {
                val check = checkServing(keys)
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true
                check.accepts(bearer(PlainJWT(claims()).serialize())) shouldBe false
            }

            it("refuses a signed token that names no expiry") {
                val token = signedWith(key, claims(expiresAt = null))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses a subject that is not on the allowed list") {
                val token = signedWith(key, claims(subject = "stranger"))
                checkServing(keys).accepts(bearer(token)) shouldBe false
            }

            it("refuses every token when no subject is allowed") {
                val token = signedWith(key, claims())
                checkServing(keys, allowed = emptySet()).accepts(bearer(token)) shouldBe false
            }

            it("refuses a valid token while the settings are incomplete") {
                val token = signedWith(key, claims())
                RegistrationCredentialCheck(null).accepts(bearer(token)) shouldBe false
            }

            it(
                "accepts a token of an allowed subject when the settings are complete and the key set is on loopback"
            ) {
                val token = signedWith(key, claims())
                acceptsThroughSettings(keys, ISSUER, ALLOWED, token) shouldBe true
            }

            it(
                "refuses a token of another subject when the settings are complete and the key set is on loopback"
            ) {
                val token = signedWith(key, claims(subject = "stranger"))
                acceptsThroughSettings(keys, ISSUER, ALLOWED, token) shouldBe false
            }

            it("refuses a valid token when the issuer setting is missing") {
                val token = signedWith(key, claims())
                acceptsThroughSettings(keys, null, ALLOWED, token) shouldBe false
            }

            it("refuses a valid token when the issuer setting is blank") {
                val token = signedWith(key, claims())
                acceptsThroughSettings(keys, "   ", ALLOWED, token) shouldBe false
            }

            it("refuses a valid token when the issuer setting is missing and logs its name") {
                val token = signedWith(key, claims())
                val outcome =
                    servingKeySet(keys) { url -> decideThroughSettings(null, url, ALLOWED, token) }
                outcome.accepted shouldBe false
                outcome.loggedText() shouldContain "UNDERCURRENT_REGISTRATION_ISSUER"
                assertNoTokenPartLogged(token, outcome.events)
            }

            it("refuses a valid token when the issuer setting is blank and logs its name") {
                val token = signedWith(key, claims())
                val outcome =
                    servingKeySet(keys) { url -> decideThroughSettings("   ", url, ALLOWED, token) }
                outcome.accepted shouldBe false
                outcome.loggedText() shouldContain "UNDERCURRENT_REGISTRATION_ISSUER"
                assertNoTokenPartLogged(token, outcome.events)
            }

            it("refuses a valid token when the subjects setting is empty and logs its name") {
                val token = signedWith(key, claims())
                val outcome =
                    servingKeySet(keys) { url ->
                        decideThroughSettings(ISSUER, url, emptySet(), token)
                    }
                outcome.accepted shouldBe false
                outcome.loggedText() shouldContain "UNDERCURRENT_REGISTRATION_SUBJECTS"
                assertNoTokenPartLogged(token, outcome.events)
            }

            it("refuses a valid token when the key set setting is missing and logs its name") {
                val token = signedWith(key, claims())
                val outcome = decideThroughSettings(ISSUER, null, ALLOWED, token)
                outcome.accepted shouldBe false
                outcome.loggedText() shouldContain "UNDERCURRENT_REGISTRATION_JWKS"
                assertNoTokenPartLogged(token, outcome.events)
            }

            it(
                "refuses a valid token when the key set address is plain http on a host that is " +
                    "not loopback and logs its name"
            ) {
                val token = signedWith(key, claims())
                val outcome = decideThroughSettings(ISSUER, "http://10.0.0.5/keys", ALLOWED, token)
                outcome.accepted shouldBe false
                outcome.loggedText() shouldContain "UNDERCURRENT_REGISTRATION_JWKS"
                assertNoTokenPartLogged(token, outcome.events)
            }

            it(
                "accepts a valid token with complete settings and logs no warning from the settings"
            ) {
                val token = signedWith(key, claims())
                val outcome =
                    servingKeySet(keys) { url ->
                        decideThroughSettings(ISSUER, url, ALLOWED, token)
                    }
                outcome.accepted shouldBe true
                outcome.events.any { it.level == Level.WARN } shouldBe false
                assertNoTokenPartLogged(token, outcome.events)
            }

            it("logs no part of a refused token") {
                val token = signedWith(key, claims(audience = listOf("undercurrent-publisher")))
                val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
                val appender = ListAppender<ILoggingEvent>().apply { start() }
                root.addAppender(appender)
                try {
                    checkServing(keys).accepts(bearer(token)) shouldBe false
                } finally {
                    root.detachAppender(appender)
                }
                val logged = appender.list.map { it.formattedMessage }
                logged.any { it.contains("A registration token was refused") } shouldBe true
                token
                    .split(".")
                    .filter { it.isNotEmpty() }
                    .forEach { segment ->
                        logged.any { it.contains(segment) } shouldBe false
                    }
            }

            it("logs no segment of a token that its refusal message quotes") {
                val token = signedWith(key, claims())
                val segment = token.split(".")[1]
                val decoder = JwtDecoder {
                    throw BadJwtException("The payload $segment is malformed.")
                }
                val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
                val appender = ListAppender<ILoggingEvent>().apply { start() }
                root.addAppender(appender)
                try {
                    RegistrationCredentialCheck(decoder).accepts(bearer(token)) shouldBe false
                } finally {
                    root.detachAppender(appender)
                }
                val logged = appender.list.map { it.formattedMessage }
                logged.any { it.contains("A registration token was refused") } shouldBe true
                logged.any { it.contains(segment) } shouldBe false
            }

            it("refuses every token when the key set cannot be fetched") {
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(fetch = { throw IllegalStateException("down") }),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe false
            }

            it("keeps a cached key without fetching the key set again") {
                var fetches = 0
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(
                                fetch = {
                                    fetches += 1
                                    keys
                                }
                            ),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true
                fetches shouldBe 1
            }

            it("takes a key with a new kid after the cooldown, with no restart") {
                var now = Instant.parse("2026-12-23T07:00:00Z")
                var current = JWKSet(listOf(key.toPublicJWK()))
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(
                                fetch = { current },
                                cooldown = COOLDOWN,
                                clock = { now },
                            ),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true

                val rotated = keyWithId("lanes-2026-12-run-2")
                current = JWKSet(listOf(rotated.toPublicJWK()))
                now = now.plusSeconds(11)

                check.accepts(bearer(signedWith(rotated, claims()))) shouldBe true
            }

            it("does not fetch the key set again for an unknown kid inside the cooldown") {
                var now = Instant.parse("2026-12-23T07:00:00Z")
                var fetches = 0
                val rotated = keyWithId("lanes-2026-12-run-2")
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(
                                fetch = {
                                    fetches += 1
                                    JWKSet(listOf(key.toPublicJWK()))
                                },
                                cooldown = COOLDOWN,
                                clock = { now },
                            ),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true

                now = now.plusSeconds(1)

                check.accepts(bearer(signedWith(rotated, claims()))) shouldBe false
                fetches shouldBe 1
            }

            it("refuses a key removed from the key set once the cache age has passed") {
                var now = Instant.parse("2026-12-23T07:00:00Z")
                var current = JWKSet(listOf(key.toPublicJWK()))
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(
                                fetch = { current },
                                maxAge = MAX_AGE,
                                cooldown = COOLDOWN,
                                clock = { now },
                            ),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true

                current = JWKSet(emptyList())
                now = now.plus(MAX_AGE).plusSeconds(1)

                check.accepts(bearer(signedWith(key, claims()))) shouldBe false
            }

            it("refuses a held key once a fetch fails, and accepts it after a later fetch") {
                var now = Instant.parse("2026-12-23T07:00:00Z")
                var failing = false
                val check =
                    RegistrationCredentialCheck(
                        registrationJwtDecoder(
                            CachedKeySet(
                                fetch = {
                                    check(!failing) { "down" }
                                    keys
                                },
                                cooldown = COOLDOWN,
                                clock = { now },
                            ),
                            ISSUER,
                            ALLOWED,
                        )
                    )
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true

                failing = true
                now = now.plusSeconds(11)
                check.accepts(bearer(signedWith(keyWithId("unknown-kid"), claims()))) shouldBe false
                check.accepts(bearer(signedWith(key, claims()))) shouldBe false

                failing = false
                now = now.plusSeconds(11)
                check.accepts(bearer(signedWith(key, claims()))) shouldBe true
            }

            it("reads the key set from a 200 answer") {
                val answer = KeySetAnswer(200, ByteArrayInputStream(keys.toString().toByteArray()))
                keySetFetcher(
                        URI.create("http://127.0.0.1:9443/k"),
                        send = { CompletableFuture.completedFuture(answer) },
                    )()
                    .keys
                    .size shouldBe 1
            }

            it("refuses a key set that answers anything but 200") {
                val answer = KeySetAnswer(404, ByteArrayInputStream(ByteArray(0)))
                shouldThrow<IllegalStateException> {
                    keySetFetcher(
                        URI.create("http://127.0.0.1:9443/k"),
                        send = { CompletableFuture.completedFuture(answer) },
                    )()
                }
            }

            it("refuses a key set body over 64 KiB") {
                val oversized = ByteArray(KEY_SET_MAX_BYTES + 1)
                val answer = KeySetAnswer(200, ByteArrayInputStream(oversized))
                shouldThrow<IllegalStateException> {
                    keySetFetcher(
                        URI.create("http://127.0.0.1:9443/k"),
                        send = { CompletableFuture.completedFuture(answer) },
                    )()
                }
            }

            it("gives up on a key set that stalls past the deadline") {
                shouldThrow<TimeoutException> {
                    keySetFetcher(
                        URI.create("http://127.0.0.1:9443/k"),
                        deadline = Duration.ofMillis(50),
                        send = { CompletableFuture<KeySetAnswer>() },
                    )()
                }
            }

            it("gives up on a body that never ends, and closes it") {
                val closed = AtomicBoolean(false)
                val release = CountDownLatch(1)
                val endless =
                    object : InputStream() {
                        override fun read(): Int {
                            release.await()
                            return -1
                        }

                        override fun close() {
                            closed.set(true)
                            release.countDown()
                        }
                    }
                shouldThrow<TimeoutException> {
                    keySetFetcher(
                        URI.create("http://127.0.0.1:9443/k"),
                        deadline = Duration.ofMillis(50),
                        send = { CompletableFuture.completedFuture(KeySetAnswer(200, endless)) },
                    )()
                }
                closed.get() shouldBe true
            }

            it("accepts plain http only for a loopback host, and https for any host") {
                keySetAddressUsable(URI.create("http://127.0.0.1:9443/k")) shouldBe true
                keySetAddressUsable(URI.create("http://localhost:9443/k")) shouldBe true
                keySetAddressUsable(URI.create("http://[::1]:9443/k")) shouldBe true
                keySetAddressUsable(URI.create("http://10.0.0.5/k")) shouldBe false
                keySetAddressUsable(URI.create("https://10.0.0.5/k")) shouldBe true
            }
        }
    })
