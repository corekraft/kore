package dev.kore.lanes.sandboxask

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.net.http.HttpClient
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.io.TempDir
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension

@ExtendWith(OutputCaptureExtension::class)
class FederatedAgentRuntimeCallerSourceTest {
    private data class Answer(val status: Int, val body: String)

    @TempDir
    lateinit var directory: Path

    private fun tokenFile(value: String = PROJECTED_TOKEN): String {
        val file = directory.resolve("token")
        Files.writeString(file, value)
        return file.toString()
    }

    private fun source(
        server: FakeIssuer,
        tokenFile: String = tokenFile(),
        clientId: String = CLIENT_ID,
        requestTimeout: Duration = Duration.ofSeconds(10),
    ) =
        FederatedAgentRuntimeCallerSource(
            tokenFile = tokenFile,
            tokenUrl = server.tokenUrl,
            clientId = clientId,
            connectTimeout = Duration.ofSeconds(2),
            requestTimeout = requestTimeout,
        )

    private fun formOf(body: String): Map<String, String> =
        body.split("&")
            .filter { it.isNotEmpty() }
            .associate { pair ->
                val (name, value) = pair.split("=", limit = 2)
                URLDecoder.decode(name, StandardCharsets.UTF_8) to URLDecoder.decode(value, StandardCharsets.UTF_8)
            }

    @Test
    fun `sends one POST of the client credentials form to the token URL`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            source(server).caller()

            val request = server.requests.single()
            assertThat(request.method).isEqualTo("POST")
            assertThat(request.path).isEqualTo("/realms/platform/protocol/openid-connect/token")
            assertThat(request.contentType).isEqualTo("application/x-www-form-urlencoded")
            assertThat(formOf(request.body))
                .isEqualTo(
                    mapOf(
                        "grant_type" to "client_credentials",
                        "client_id" to CLIENT_ID,
                        "client_assertion_type" to "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
                        "client_assertion" to PROJECTED_TOKEN,
                    ),
                )
        }
    }

    @Test
    fun `returns the access token and the azp and kore_suborg claims as the caller when the issuer answers 200`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            val caller = source(server).caller()

            assertThat(caller)
                .isEqualTo(
                    AgentRuntimeCaller(
                        bearer = ACCESS_TOKEN,
                        callerId = "made-up-caller",
                        suborg = "made-up-suborg",
                    ),
                )
        }
    }

    @Test
    fun `reads the token file again on each call and sends the new assertion`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            val file = tokenFile(PROJECTED_TOKEN)
            val callerSource = source(server, tokenFile = file)

            callerSource.caller()
            Files.writeString(Path.of(file), PROJECTED_TOKEN_TWO)
            callerSource.caller()

            assertThat(server.requests.map { formOf(it.body)["client_assertion"] })
                .containsExactly(PROJECTED_TOKEN, PROJECTED_TOKEN_TWO)
        }
    }

    @Test
    fun `returns null with no HTTP call when a setting is blank`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            val file = tokenFile()
            val absentTokenFile = source(server, tokenFile = "")
            val absentTokenUrl =
                FederatedAgentRuntimeCallerSource(
                    tokenFile = file,
                    tokenUrl = "",
                    clientId = CLIENT_ID,
                    connectTimeout = Duration.ofSeconds(2),
                    requestTimeout = Duration.ofSeconds(10),
                )
            val absentClientId = source(server, clientId = "")

            assertThat(absentTokenFile.caller()).isNull()
            assertThat(absentTokenUrl.caller()).isNull()
            assertThat(absentClientId.caller()).isNull()
            assertThat(server.requests).isEmpty()
        }
    }

    @Test
    fun `returns null with no HTTP call when the token file is missing`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            val missing = directory.resolve("missing-token").toString()

            assertThat(source(server, tokenFile = missing).caller()).isNull()
            assertThat(server.requests).isEmpty()
        }
    }

    @Test
    fun `returns null with no HTTP call when the token file is blank`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            assertThat(source(server, tokenFile = tokenFile("  \n")).caller()).isNull()
            assertThat(server.requests).isEmpty()
        }
    }

    @Test
    fun `returns null with no HTTP call when the token has white space`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            assertThat(source(server, tokenFile = tokenFile("made-up projected token")).caller()).isNull()
            assertThat(server.requests).isEmpty()
        }
    }

    @Test
    fun `returns null and makes no second HTTP call for a non-200 answer`() {
        FakeIssuer(answer = { Answer(401, """{"error":"invalid_client"}""") }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null and makes no second HTTP call for a body without access_token`() {
        FakeIssuer(answer = { Answer(200, """{"token_type":"Bearer"}""") }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null and makes no second HTTP call for a body that is not JSON`() {
        FakeIssuer(answer = { Answer(200, "made-up-not-json") }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null and makes no second HTTP call for an access token that is not a JWT`() {
        FakeIssuer(answer = { Answer(200, tokenAnswer("made-up-access-token")) }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null for an access token without azp`() {
        val token = jwt("""{"kore_suborg":"made-up-suborg"}""")
        FakeIssuer(answer = { Answer(200, tokenAnswer(token)) }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null for an access token without kore_suborg`() {
        val token = jwt("""{"azp":"made-up-caller"}""")
        FakeIssuer(answer = { Answer(200, tokenAnswer(token)) }).use { server ->
            assertThat(source(server).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null when the issuer connection is refused`() {
        val server = FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) })
        val callerSource = source(server)
        server.close()

        assertThat(callerSource.caller()).isNull()
    }

    @Test
    fun `returns null and makes no second HTTP call when the token request times out`() {
        FakeIssuer(delayMillis = 500, answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            assertThat(source(server, requestTimeout = Duration.ofMillis(100)).caller()).isNull()
            assertThat(server.requests).hasSize(1)
        }
    }

    @Test
    fun `returns null and keeps the interrupt flag when the request is interrupted`() {
        val http = mock(HttpClient::class.java)
        given(http.send(any(), any<HttpResponse.BodyHandler<String>>()))
            .willThrow(InterruptedException("made-up interruption"))
        val callerSource =
            FederatedAgentRuntimeCallerSource(
                tokenFile = tokenFile(),
                tokenUrl = "http://127.0.0.1:1/realms/platform/protocol/openid-connect/token",
                clientId = CLIENT_ID,
                connectTimeout = Duration.ofSeconds(1),
                requestTimeout = Duration.ofSeconds(1),
                client = http,
            )

        try {
            assertThat(callerSource.caller()).isNull()
            assertThat(Thread.currentThread().isInterrupted).isTrue()
        } finally {
            Thread.interrupted()
        }
    }

    @Test
    fun `logs each blank setting by name when a setting is blank`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            assertThat(source(server, tokenFile = "").caller()).isNull()
            assertThat(
                FederatedAgentRuntimeCallerSource(
                    tokenFile = tokenFile(),
                    tokenUrl = "",
                    clientId = CLIENT_ID,
                    connectTimeout = Duration.ofSeconds(2),
                    requestTimeout = Duration.ofSeconds(10),
                ).caller(),
            ).isNull()
            assertThat(source(server, clientId = "").caller()).isNull()
        }

        assertThat(output.all)
            .contains("lanes.agent-runtime.token-file")
            .contains("lanes.agent-runtime.token-url")
            .contains("lanes.agent-runtime.client-id")
    }

    @Test
    fun `logs the path and the exception class when the token file is missing`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            val missing = directory.resolve("missing-token").toString()

            assertThat(source(server, tokenFile = missing).caller()).isNull()

            assertThat(output.all)
                .contains(missing)
                .contains("NoSuchFileException")
                .contains("mount")
        }
    }

    @Test
    fun `logs the HTTP status when the issuer answers non-200`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(401, """{"error":"invalid_client"}""") }).use { server ->
            assertThat(source(server).caller()).isNull()

            assertThat(output.all).contains("401")
        }
    }

    @Test
    fun `logs the invalid item when the access token is not a JWT`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(200, tokenAnswer("made-up-access-token")) }).use { server ->
            assertThat(source(server).caller()).isNull()

            assertThat(output.all).contains("access_token").contains("JWT")
        }
    }

    @Test
    fun `logs the missing claim when the access token has no azp or kore_suborg`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(200, tokenAnswer(jwt("""{"kore_suborg":"made-up-suborg"}"""))) }).use { server ->
            assertThat(source(server).caller()).isNull()
        }
        FakeIssuer(answer = { Answer(200, tokenAnswer(jwt("""{"azp":"made-up-caller"}"""))) }).use { server ->
            assertThat(source(server).caller()).isNull()
        }

        assertThat(output.all).contains("azp").contains("kore_suborg")
    }

    @Test
    fun `logs no projected token or access token when the exchange succeeds or fails`(output: CapturedOutput) {
        FakeIssuer(answer = { Answer(200, tokenAnswer(ACCESS_TOKEN)) }).use { server ->
            assertThat(source(server).caller()).isNotNull()
        }
        FakeIssuer(answer = { Answer(401, """{"error":"invalid_client"}""") }).use { server ->
            assertThat(source(server).caller()).isNull()
        }

        assertThat(output.all)
            .doesNotContain(PROJECTED_TOKEN)
            .doesNotContain(ACCESS_TOKEN)
            .doesNotContain("made-up-caller")
            .doesNotContain("made-up-suborg")
    }

    private class FakeIssuer(
        private val delayMillis: Long = 0,
        private val answer: (Received) -> Answer = { Answer(200, "{}") },
    ) : AutoCloseable {
        data class Received(val method: String, val path: String, val contentType: String?, val body: String)

        private val received = CopyOnWriteArrayList<Received>()
        private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val tokenUrl: String = "http://127.0.0.1:${server.address.port}$TOKEN_PATH"
        val requests: List<Received> get() = received.toList()

        init {
            server.createContext(TOKEN_PATH) { exchange ->
                val body = exchange.requestBody.readAllBytes().toString(StandardCharsets.UTF_8)
                val request =
                    Received(
                        exchange.requestMethod,
                        exchange.requestURI.path,
                        exchange.requestHeaders.getFirst("Content-Type"),
                        body,
                    )
                received.add(request)
                if (delayMillis > 0) {
                    try {
                        Thread.sleep(delayMillis)
                    } catch (_: InterruptedException) {
                    }
                }
                val reply = answer(request)
                val bytes = reply.body.toByteArray(StandardCharsets.UTF_8)
                try {
                    exchange.responseHeaders.add("Content-Type", "application/json")
                    exchange.sendResponseHeaders(reply.status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
                    if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
                } catch (_: IOException) {
                } finally {
                    exchange.close()
                }
            }
            server.executor = Executors.newCachedThreadPool { task -> Thread(task).apply { isDaemon = true } }
            server.start()
        }

        override fun close() = server.stop(0)

        private companion object {
            const val TOKEN_PATH = "/realms/platform/protocol/openid-connect/token"
        }
    }

    private companion object {
        const val PROJECTED_TOKEN = "made-up-projected-token"
        const val PROJECTED_TOKEN_TWO = "made-up-projected-token-two"
        const val CLIENT_ID = "spiffe://cluster.local/ns/lanes--local/sa/lanes"
        val ACCESS_TOKEN: String = jwt("""{"azp":"made-up-caller","kore_suborg":"made-up-suborg"}""")

        fun tokenAnswer(accessToken: String): String = """{"access_token":"$accessToken","token_type":"Bearer"}"""

        fun jwt(payload: String): String =
            "${base64("""{"alg":"none","typ":"JWT"}""")}.${base64(payload)}.${base64("made-up-signature")}"

        fun base64(text: String): String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(text.toByteArray(StandardCharsets.UTF_8))
    }
}
