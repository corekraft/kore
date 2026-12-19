package dev.kore.flagger.flags

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.TestPropertySource
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpRequest.BodyPublishers
import java.net.http.HttpResponse
import java.nio.file.Files
import java.time.Duration
import java.util.UUID

@SpringBootTest(webEnvironment = RANDOM_PORT)
@TestPropertySource(properties = ["flag-service.environment=local"])
class PrivacyLogTest : ApiTest() {
    private class Run(val subjects: PrivacySubjects, val calls: List<PrivacyCall>)

    private val flag = "privacy-log-" + UUID.randomUUID().toString().take(8)
    private val client = HttpClient.newHttpClient()
    private val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    private val tracedLoggers = listOf("org.springframework.web", "org.jdbi", "org.springframework.jdbc", "org.postgresql", "dev.kore.flagger").map { LoggerFactory.getLogger(it) as Logger }
    private val levelsBefore = (tracedLoggers + root).associateWith { it.level }
    private val captured = ListAppender<ILoggingEvent>()
    private val baseUrl: String get() = "http://localhost:" + context.environment.getProperty("local.server.port")

    @BeforeEach
    fun captureDebugAndTrace() {
        root.level = Level.DEBUG
        tracedLoggers.forEach { it.level = Level.TRACE }
        captured.start()
        root.addAppender(captured)
    }

    @AfterEach
    fun restoreLogging() {
        root.detachAppender(captured)
        levelsBefore.forEach { (logger, level) -> logger.level = level }
    }

    @Test
    fun `no event at DEBUG or TRACE on a real port holds a raw subject, and the capture holds web events`() {
        val run = runEveryCall()
        val events = captured.list.toList()

        assertTrue(events.any { it.loggerName.startsWith("org.springframework.web") }, "The capture holds no web event, so the subject check would pass on an empty capture.")
        val leaks =
            events.flatMap { event ->
                event.texts().flatMap { text -> leaksIn(text, run.subjects).map { "${event.loggerName} at ${event.level} holds $it" } }
            }
        assertTrue(leaks.isEmpty(), leaks.joinToString("\n"))
    }

    @Test
    fun `the Tomcat access log holds no raw subject, and it holds the request line of each call`() {
        val run = runEveryCall()
        val log = accessLogAfter(run.calls)

        run.calls.forEach { call ->
            assertTrue(log.contains(requestLine(call)), "The access log lacks the request line of the ${call.name}.")
        }
        run.subjects.byRole.forEach { (role, subject) ->
            assertFalse(log.contains(subject), "The access log holds the raw subject of the $role as text. Keep subjects out of URLs and the access log pattern.")
            assertFalse(log.contains(lowerHex(subject)), "The access log holds the raw subject of the $role as lower-case hex.")
        }
    }

    private fun runEveryCall(): Run {
        declareFlag(flag, app = EVALUATED_APP)
        val subjects = PrivacySubjects.fresh()
        val calls = PrivacyCalls(EVALUATED_APP, flag, clock.instant(), subjects)
        val first = calls.firstNaming()
        send(first)
        val changeId =
            jdbc.sql("SELECT max(id) FROM changes WHERE app = :app AND flag = :flag AND kind = 'audience'")
                .param("app", EVALUATED_APP).param("flag", flag).query(Long::class.java).single()
        val sent = listOf(first) + calls.afterFirstNaming(changeId)
        sent.forEach(::send)
        return Run(subjects, sent)
    }

    private fun send(call: PrivacyCall) {
        val body = call.body?.let { BodyPublishers.ofString(it) } ?: BodyPublishers.noBody()
        val request = HttpRequest.newBuilder(URI.create(baseUrl + call.path)).method(call.method, body).header("Authorization", "Bearer ${call.key}")
        call.body?.let { request.header("Content-Type", "application/json") }
        call.idempotencyKey?.let { request.header("Idempotency-Key", it) }
        client.send(request.build(), HttpResponse.BodyHandlers.ofString())
    }

    private fun ILoggingEvent.texts(): List<String> =
        buildList {
            add(formattedMessage)
            argumentArray?.forEach { add("$it") }
            addAll(mdc.values)
            generateSequence(throwableProxy) { it.cause }.forEach { add("${it.className}: ${it.message}") }
        }

    private fun leaksIn(text: String, subjects: PrivacySubjects): List<String> =
        subjects.byRole.flatMap { (role, subject) ->
            listOfNotNull(
                "the raw subject of the $role as text".takeIf { text.contains(subject) },
                "the raw subject of the $role as lower-case hex".takeIf { text.contains(lowerHex(subject)) },
            )
        }

    private fun lowerHex(text: String): String = text.toByteArray().joinToString("") { "%02x".format(it) }

    private fun requestLine(call: PrivacyCall): String = "${call.method} ${call.path} HTTP/1.1"

    private fun accessLogAfter(calls: List<PrivacyCall>): String {
        val deadline = System.nanoTime() + Duration.ofSeconds(5).toNanos()
        while (true) {
            val log = Files.list(accessLogDirectory).use { files -> files.toList().joinToString("\n") { Files.readString(it) } }
            if (calls.all { log.contains(requestLine(it)) } || System.nanoTime() > deadline) return log
            Thread.sleep(20)
        }
    }

    companion object {
        private val accessLogDirectory = Files.createTempDirectory("flagger-access-log")

        @JvmStatic
        @DynamicPropertySource
        fun accessLog(registry: DynamicPropertyRegistry) {
            registry.add("server.tomcat.accesslog.enabled") { "true" }
            registry.add("server.tomcat.accesslog.buffered") { "false" }
            registry.add("server.tomcat.accesslog.directory") { accessLogDirectory.toString() }
            registry.add("server.tomcat.accesslog.pattern") { "%r %s" }
        }
    }
}
