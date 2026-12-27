package dev.kore.flagger.logging

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.spi.ThrowableProxyUtil
import ch.qos.logback.core.read.ListAppender
import ch.qos.logback.core.spi.FilterReply
import dev.kore.flagger.api.ApiTest
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.test.context.TestPropertySource
import java.util.UUID

@TestPropertySource(properties = ["logging.level.org.springframework.web=TRACE"])
class SubjectLogGuardTest : ApiTest() {
    private val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
    private val capture = ListAppender<ILoggingEvent>()

    @BeforeEach
    fun attachCapture() {
        capture.start()
        root.addAppender(capture)
    }

    @AfterEach
    fun detachCapture() {
        root.detachAppender(capture)
        capture.stop()
    }

    @Test
    fun `a call with a raw subject leaves no raw subject in any log event`() {
        declareFlag("screen")
        val subject = rawSubject()
        capture.list.clear()

        val result = nameUser("screen", subject, 1)

        assertEquals(200, result.status())
        assertFalse(capture.list.leaks(subject), "a log event holds the raw subject")
    }

    @Test
    fun `the two guarded loggers write no event below INFO during a call`() {
        declareFlag("screen")
        capture.list.clear()

        nameUser("screen", rawSubject(), 1)

        val guardedBelowInfo = capture.list.filter { it.loggerName in GUARDED && it.isBelowInfo() }
        assertTrue(guardedBelowInfo.isEmpty(), "guarded events below INFO: ${guardedBelowInfo.map { it.loggerName }}")
    }

    @Test
    fun `org springframework web logs at TRACE before and after a call`() {
        declareFlag("screen")
        val before = webLogger().effectiveLevel

        nameUser("screen", rawSubject(), 1)

        assertEquals(Level.TRACE, before)
        assertEquals(Level.TRACE, webLogger().effectiveLevel)
    }

    @Test
    fun `a logger outside the guard writes an event below INFO during a call`() {
        declareFlag("screen")
        capture.list.clear()

        nameUser("screen", rawSubject(), 1)

        assertTrue(capture.list.any { it.loggerName !in GUARDED && it.isBelowInfo() })
    }

    @Test
    fun `the guard drops TRACE and DEBUG of each guarded logger`() {
        GUARDED.forEach { name ->
            listOf(Level.TRACE, Level.DEBUG).forEach { level ->
                assertEquals(FilterReply.DENY, decide(name, level), "$level of $name")
            }
        }
    }

    @Test
    fun `the guard keeps INFO and above of each guarded logger`() {
        GUARDED.forEach { name ->
            listOf(Level.INFO, Level.WARN, Level.ERROR).forEach { level ->
                assertEquals(FilterReply.NEUTRAL, decide(name, level), "$level of $name")
            }
        }
    }

    @Test
    fun `the guard keeps TRACE of a logger that is not guarded`() {
        assertEquals(FilterReply.NEUTRAL, decide("org.springframework.web.servlet.DispatcherServlet", Level.TRACE))
    }

    @Test
    fun `the guard keeps TRACE of a logger whose name only starts with a guarded name`() {
        GUARDED.forEach { name ->
            assertEquals(FilterReply.NEUTRAL, decide("${name}Helper", Level.TRACE), "TRACE of ${name}Helper")
        }
    }

    private fun rawSubject(): String = listOf("subject", "probe", UUID.randomUUID().toString().take(8)).joinToString("-")

    private fun webLogger(): Logger = LoggerFactory.getLogger("org.springframework.web") as Logger

    private fun decide(name: String, level: Level): FilterReply =
        SubjectLogGuard().decide(null, LoggerFactory.getLogger(name) as Logger, level, null, null, null)

    private fun ILoggingEvent.isBelowInfo(): Boolean = !level.isGreaterOrEqual(Level.INFO)

    private fun ILoggingEvent.text(): String =
        (
            listOf(message) +
                argumentArray.orEmpty().map { "$it" } +
                mdcPropertyMap.orEmpty().values +
                listOfNotNull(throwableProxy?.let { ThrowableProxyUtil.asString(it) })
        ).joinToString("\n")

    private fun List<ILoggingEvent>.leaks(subject: String): Boolean {
        val hex = subject.toByteArray().joinToString("") { "%02x".format(it) }
        return any { event -> event.text().let { it.contains(subject) || it.contains(hex) } }
    }

    private companion object {
        val GUARDED =
            setOf(
                "org.springframework.web.method.HandlerMethod",
                "org.springframework.web.servlet.mvc.method.annotation.RequestResponseBodyMethodProcessor",
            )
    }
}
