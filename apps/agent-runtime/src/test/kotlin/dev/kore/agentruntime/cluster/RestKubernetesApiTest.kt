package dev.kore.agentruntime.cluster

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.slf4j.LoggerFactory
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatusCode
import org.springframework.http.MediaType
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.ResponseCreator
import org.springframework.test.web.client.match.MockRestRequestMatchers.content
import org.springframework.test.web.client.match.MockRestRequestMatchers.header
import org.springframework.test.web.client.match.MockRestRequestMatchers.method
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withStatus
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.web.client.RestClient

class RestKubernetesApiTest {
    @TempDir
    lateinit var directory: Path

    private val baseUrl = "https://kubernetes.example"
    private val podsPath = "/api/v1/namespaces/agent-sandboxes/pods"
    private val podPath = "$podsPath/agent-sandbox-abc123"
    private val listPath = "$podsPath?labelSelector=kore.dev%2Fsuborg%3Dfactory"

    private lateinit var tokenFile: Path
    private lateinit var server: MockRestServiceServer
    private lateinit var api: RestKubernetesApi

    private val rootLogger = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    private val appender = ListAppender<ILoggingEvent>()
    private var rootLevel: Level? = null

    @BeforeEach
    fun setUp() {
        tokenFile = directory.resolve("token")
        val builder = RestClient.builder()
        server = MockRestServiceServer.bindTo(builder).build()
        api = RestKubernetesApi(baseUrl, tokenFile.toString(), builder)
        rootLevel = rootLogger.level
        rootLogger.level = Level.TRACE
        appender.start()
        rootLogger.addAppender(appender)
    }

    @AfterEach
    fun tearDown() {
        rootLogger.detachAppender(appender)
        appender.stop()
        rootLogger.level = rootLevel
    }

    private fun newToken(): String = listOf("kt", UUID.randomUUID().toString()).joinToString("-")

    private fun writeToken(): String = newToken().also { Files.writeString(tokenFile, "$it\n") }

    private fun echoingAuthorization(status: Int): ResponseCreator = ResponseCreator { request ->
        withStatus(HttpStatusCode.valueOf(status))
            .contentType(MediaType.TEXT_PLAIN)
            .body("rejected ${request!!.headers.getFirst("Authorization")}")
            .createResponse(request)
    }

    private fun statusAnswer(status: Int, message: String): ResponseCreator =
        withStatus(HttpStatusCode.valueOf(status))
            .contentType(MediaType.APPLICATION_JSON)
            .body("""{"kind":"Status","status":"Failure","message":"$message","code":$status}""")

    private fun logged(): List<String> =
        appender.list.flatMap { event -> listOfNotNull(event.formattedMessage, event.throwableProxy?.message) }

    @Test
    fun `post sends the JSON body to the base URL plus the path with the header Authorization Bearer and the value read from the token file`() {
        val token = writeToken()
        server
            .expect(requestTo("$baseUrl$podsPath"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("Authorization", "Bearer $token"))
            .andExpect(header("Content-Type", "application/json"))
            .andExpect(content().string("""{"kind":"Pod","metadata":{"name":"agent-sandbox-abc123"}}"""))
            .andRespond(withSuccess("""{"kind":"Pod","metadata":{"name":"agent-sandbox-abc123"}}""", MediaType.APPLICATION_JSON))

        val answer = api.post(podsPath, mapOf("kind" to "Pod", "metadata" to mapOf("name" to "agent-sandbox-abc123")))

        assertEquals(mapOf("kind" to "Pod", "metadata" to mapOf("name" to "agent-sandbox-abc123")), answer)
        server.verify()
    }

    @Test
    fun `the token file is read for each call, so a rotated token applies at once`() {
        val first = writeToken()
        server
            .expect(requestTo("$baseUrl$listPath"))
            .andExpect(method(HttpMethod.GET))
            .andExpect(header("Authorization", "Bearer $first"))
            .andRespond(withSuccess("""{"items":[]}""", MediaType.APPLICATION_JSON))
        api.get(listPath)
        server.verify()
        server.reset()

        val second = writeToken()
        server
            .expect(requestTo("$baseUrl$podPath"))
            .andExpect(method(HttpMethod.PATCH))
            .andExpect(header("Authorization", "Bearer $second"))
            .andExpect(header("Content-Type", "application/merge-patch+json"))
            .andRespond(withSuccess("""{"kind":"Pod"}""", MediaType.APPLICATION_JSON))
        api.patch(podPath, mapOf("metadata" to mapOf("annotations" to mapOf("kore.dev/state" to "HELD"))))
        server.verify()
        server.reset()

        val third = writeToken()
        server
            .expect(requestTo("$baseUrl$podPath"))
            .andExpect(method(HttpMethod.DELETE))
            .andExpect(header("Authorization", "Bearer $third"))
            .andRespond(withSuccess("""{"kind":"Status","status":"Success"}""", MediaType.APPLICATION_JSON))
        api.delete(podPath)

        server.verify()
    }

    @Test
    fun `a 404 answer and a 409 answer throw KubernetesApiError with their status, and a 500 answer throws it with status 500, none holding the token value`() {
        val token = writeToken()
        server
            .expect(requestTo("$baseUrl$podPath"))
            .andRespond(statusAnswer(404, "pods agent-sandbox-abc123 not found"))
        server
            .expect(requestTo("$baseUrl$podsPath"))
            .andRespond(statusAnswer(409, "pods agent-sandbox-abc123 already exists"))
        server
            .expect(requestTo("$baseUrl$podPath"))
            .andRespond(statusAnswer(500, "etcd is unavailable"))

        val notFound = assertThrows(KubernetesApiError::class.java) { api.get(podPath) }
        val conflict = assertThrows(KubernetesApiError::class.java) { api.post(podsPath, mapOf("kind" to "Pod")) }
        val failed = assertThrows(KubernetesApiError::class.java) { api.delete(podPath) }

        assertEquals(404, notFound.status)
        assertEquals(podPath, notFound.path)
        assertTrue(notFound.message!!.contains("pods agent-sandbox-abc123 not found"))
        assertEquals(409, conflict.status)
        assertEquals(podsPath, conflict.path)
        assertEquals(500, failed.status)
        assertTrue(failed.message!!.contains("etcd is unavailable"))
        listOf(notFound, conflict, failed).forEach { assertFalse(it.message!!.contains(token)) }
    }

    @Test
    fun `no log line and no exception message holds the token value`() {
        val token = writeToken()
        server.expect(requestTo("$baseUrl$podPath")).andRespond(echoingAuthorization(500))
        server
            .expect(requestTo("$baseUrl$podsPath"))
            .andRespond(withSuccess("""{"kind":"Pod"}""", MediaType.APPLICATION_JSON))

        val rejected = assertThrows(KubernetesApiError::class.java) { api.get(podPath) }
        api.post(podsPath, mapOf("kind" to "Pod"))
        Files.delete(tokenFile)
        val unreadable = assertThrows(KubernetesTokenUnreadable::class.java) { api.get(podPath) }

        assertFalse(rejected.message!!.contains(token))
        assertTrue(rejected.message!!.contains("rejected Bearer [redacted]"))
        assertEquals(tokenFile.toString(), unreadable.tokenFile)
        assertTrue(unreadable.message!!.contains("agent-runtime.kubernetes.token-file"))
        assertFalse(unreadable.message!!.contains(token))
        assertTrue(logged().isNotEmpty())
        logged().forEach { assertFalse(it.contains(token)) }
    }
}
