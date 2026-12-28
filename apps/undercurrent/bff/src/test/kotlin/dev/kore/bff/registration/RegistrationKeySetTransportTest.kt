package dev.kore.bff.registration

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.booleans.shouldBeFalse
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import java.io.ByteArrayInputStream
import java.net.URI
import java.net.http.HttpRequest
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CompletableFuture
import javax.net.ssl.X509TrustManager
import org.slf4j.LoggerFactory

private const val EMPTY_KEY_SET = """{"keys":[]}"""
private const val CA_FIXTURE = "/registration/cluster-ca-fixture.crt"
private val keySetAddress = URI.create("https://kubernetes.example.test/openid/v1/jwks")
private val tokenValue: String = listOf("fixture", "bearer", "value").joinToString("-")
private val rotatedTokenValue: String = listOf("rotated", "bearer", "value").joinToString("-")

private fun answering(
    sent: MutableList<HttpRequest>
): (HttpRequest) -> CompletableFuture<KeySetAnswer> = { request ->
    sent += request
    CompletableFuture.completedFuture(
        KeySetAnswer(200, ByteArrayInputStream(EMPTY_KEY_SET.toByteArray()))
    )
}

private fun fileWith(
    name: String,
    bytes: ByteArray,
): Path =
    Files.createTempFile(name, ".tmp").also {
        it.toFile().deleteOnExit()
        Files.write(it, bytes)
    }

private fun clusterCaFixture(): Path {
    val bytes =
        checkNotNull(RegistrationKeySetTransportTest::class.java.getResourceAsStream(CA_FIXTURE)) {
                "The CA fixture is missing from the test resources."
            }
            .use { it.readBytes() }
    return fileWith("cluster-ca", bytes)
}

private fun tokenFileWith(value: String): Path = fileWith("registration-token", value.toByteArray())

private fun missingPath(): Path =
    Files.createTempFile("missing-registration", ".tmp").also { Files.delete(it) }

private fun authorizationSent(sent: List<HttpRequest>): List<String> = sent.map {
    it.headers().firstValue("Authorization").get()
}

private fun loggedBy(
    loggerName: String,
    action: () -> Unit,
): String {
    val log = LoggerFactory.getLogger(loggerName) as Logger
    val appender = ListAppender<ILoggingEvent>().apply { start() }
    log.addAppender(appender)
    try {
        action()
    } finally {
        log.detachAppender(appender)
    }
    return appender.list.joinToString("\n") { it.formattedMessage }
}

class RegistrationKeySetTransportTest :
    DescribeSpec({
        describe("the key set request") {
            it("sends the token from the token file as a bearer header") {
                val sent = mutableListOf<HttpRequest>()
                keySetFetcher(
                    keySetAddress,
                    bearer = bearerFrom(tokenFileWith(tokenValue)),
                    send = answering(sent),
                )()
                authorizationSent(sent) shouldBe listOf("Bearer $tokenValue")
            }

            it("sends no authorization header when no token file is named") {
                val sent = mutableListOf<HttpRequest>()
                keySetFetcher(keySetAddress, send = answering(sent))()
                sent.single().headers().firstValue("Authorization").isPresent.shouldBeFalse()
            }

            it("reads the token file on each fetch, so a rotated token is the one sent next") {
                val file = tokenFileWith(tokenValue)
                val sent = mutableListOf<HttpRequest>()
                val fetch =
                    keySetFetcher(
                        keySetAddress,
                        bearer = bearerFrom(file),
                        send = answering(sent),
                    )
                fetch()
                Files.writeString(file, rotatedTokenValue)
                fetch()
                authorizationSent(sent) shouldBe
                    listOf("Bearer $tokenValue", "Bearer $rotatedTokenValue")
            }

            it("refuses a token file that cannot be read, and names the token setting") {
                val error =
                    shouldThrow<IllegalStateException> {
                        keySetFetcher(
                            keySetAddress,
                            bearer = bearerFrom(missingPath()),
                            send = answering(mutableListOf()),
                        )()
                    }
                error.message.orEmpty() shouldContain "UNDERCURRENT_REGISTRATION_TOKEN_FILE"
            }

            it("refuses an empty token file, and names the token setting") {
                val error =
                    shouldThrow<IllegalStateException> {
                        keySetFetcher(
                            keySetAddress,
                            bearer = bearerFrom(tokenFileWith("  \n")),
                            send = answering(mutableListOf()),
                        )()
                    }
                error.message.orEmpty() shouldContain "UNDERCURRENT_REGISTRATION_TOKEN_FILE"
            }

            it("accepts a token that ends with a final line break") {
                val sent = mutableListOf<HttpRequest>()
                keySetFetcher(
                    keySetAddress,
                    bearer = bearerFrom(tokenFileWith("$tokenValue\n")),
                    send = answering(sent),
                )()
                authorizationSent(sent) shouldBe listOf("Bearer $tokenValue")
            }

            it(
                "refuses a token file with two lines, and no error or log line holds any part of the value"
            ) {
                val firstLine = listOf("first", "line").joinToString("-")
                val secondLine = listOf("second", "line").joinToString("-")
                var message = ""
                val logged =
                    loggedBy(Logger.ROOT_LOGGER_NAME) {
                        message =
                            shouldThrow<IllegalStateException> {
                                    keySetFetcher(
                                        keySetAddress,
                                        bearer =
                                            bearerFrom(tokenFileWith("$firstLine\n$secondLine")),
                                        send = answering(mutableListOf()),
                                    )()
                                }
                                .message
                                .orEmpty()
                    }
                message shouldContain "UNDERCURRENT_REGISTRATION_TOKEN_FILE"
                for (part in listOf(firstLine, secondLine, "first", "second")) {
                    message shouldNotContain part
                    logged shouldNotContain part
                }
            }
        }

        describe("the cluster CA") {
            it("trusts the certificate of the CA file, and no other certificate") {
                val trust =
                    clusterCaTrust(clusterCaFixture()).filterIsInstance<X509TrustManager>().single()
                trust.acceptedIssuers.single().subjectX500Principal.name shouldContain
                    "registration-test-ca"
            }

            it("refuses a CA file that holds no certificate, and names the CA setting") {
                val error =
                    shouldThrow<IllegalStateException> {
                        clusterCaTrust(fileWith("not-a-ca", "not a certificate".toByteArray()))
                    }
                error.message.orEmpty() shouldContain "UNDERCURRENT_REGISTRATION_CA_FILE"
            }

            it("refuses a CA file that cannot be read, and names the CA setting") {
                val error = shouldThrow<IllegalStateException> { clusterCaTrust(missingPath()) }
                error.message.orEmpty() shouldContain "UNDERCURRENT_REGISTRATION_CA_FILE"
            }
        }

        describe("the registration settings for the transport") {
            it("reads the CA file and the token file by their property names") {
                val settings = RegistrationSettings.from { name ->
                    mapOf(
                        "undercurrent.registration.ca.file" to "/ca/ca.crt",
                        "undercurrent.registration.token.file" to "/token/token",
                    )[name]
                }
                settings.caFile shouldBe "/ca/ca.crt"
                settings.tokenFile shouldBe "/token/token"
            }

            it(
                "refuses every request when a token file is named with a key set address " +
                    "that is not https, and names the key set setting"
            ) {
                var accepted = true
                val logged =
                    loggedBy("dev.kore.bff.registration.Settings") {
                        accepted =
                            registrationCredentialFrom(
                                    RegistrationSettings(
                                        issuer = "https://issuer.example.test",
                                        keySetUrl = "http://127.0.0.1:9443/keys",
                                        senders = RegistrationSenders.parse("lanes"),
                                        tokenFile = tokenFileWith(tokenValue).toString(),
                                    )
                                )
                                .accepts("Bearer anything")
                    }
                accepted.shouldBeFalse()
                logged shouldContain "UNDERCURRENT_REGISTRATION_JWKS"
            }

            it(
                "refuses every request when the CA file holds no certificate, and names the CA setting"
            ) {
                var accepted = true
                val logged =
                    loggedBy("dev.kore.bff.registration.Settings") {
                        accepted =
                            registrationCredentialFrom(
                                    RegistrationSettings(
                                        issuer = "https://issuer.example.test",
                                        keySetUrl = keySetAddress.toString(),
                                        senders = RegistrationSenders.parse("lanes"),
                                        caFile =
                                            fileWith("not-a-ca", "not a certificate".toByteArray())
                                                .toString(),
                                    )
                                )
                                .accepts("Bearer anything")
                    }
                accepted.shouldBeFalse()
                logged shouldContain "UNDERCURRENT_REGISTRATION_CA_FILE"
            }

            it(
                "refuses every request when a subjects entry is malformed, even with a CA file set"
            ) {
                var accepted = true
                val logged =
                    loggedBy("dev.kore.bff.registration.Settings") {
                        accepted =
                            registrationCredentialFrom(
                                    RegistrationSettings(
                                        issuer = "https://issuer.example.test",
                                        keySetUrl = keySetAddress.toString(),
                                        senders = RegistrationSenders.parse("lanes,lanes="),
                                        caFile = clusterCaFixture().toString(),
                                    )
                                )
                                .accepts("Bearer anything")
                    }
                accepted.shouldBeFalse()
                logged shouldContain "UNDERCURRENT_REGISTRATION_SUBJECTS"
            }
        }
    })
