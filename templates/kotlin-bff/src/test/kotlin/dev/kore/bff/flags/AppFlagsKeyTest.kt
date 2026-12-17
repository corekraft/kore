package dev.kore.bff.flags

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.openfeature.sdk.ErrorCode
import dev.openfeature.sdk.FeatureProvider
import dev.openfeature.sdk.ProviderEvaluation
import io.micrometer.core.instrument.Metrics
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import org.slf4j.LoggerFactory
import java.io.ByteArrayOutputStream
import java.io.PrintStream
import java.time.Instant

class AppFlagsKeyTest {
    private val flag = "golden-path-example-banner"
    private val targetingKey = "subject-5e1d-never-log-me"
    private val start: Instant = Instant.parse("2026-12-17T00:00:00Z")
    private val unavailable503 = "Unknown error while retrieving flag: $flag, status code: 503"
    private val logMessage = "A log line holds the targeting key. Log the trace_id only."

    @Test
    fun `no log line holds the targeting key on an answered read or a refresh`() {
        val flags = answering(good(), good())

        val logged = logLines {
            flags.isOn(flag, targetingKey)
            flags.refresh()
            flags.isOn(flag, targetingKey)
        }

        assertFalse(logged.contains(targetingKey), logMessage)
    }

    @Test
    fun `no log line holds the targeting key on a cold start or a refused read`() {
        val flags = answering(refusal(ErrorCode.GENERAL, unavailable503), refusal(ErrorCode.FLAG_NOT_FOUND, "flag: $flag not found"))

        val logged = logLines {
            flags.isOn(flag, targetingKey)
            flags.refresh()
            flags.isOn(flag, targetingKey)
        }

        assertFalse(logged.contains(targetingKey), logMessage)
    }

    @Test
    fun `no console line holds the targeting key`() {
        val flags = answering(good(), refusal(ErrorCode.GENERAL, unavailable503))

        val printed = consoleLines {
            flags.isOn(flag, targetingKey)
            flags.refresh()
            flags.isOn(flag, targetingKey)
        }

        assertFalse(printed.contains(targetingKey), "A console line holds the targeting key. Print the flag name and the trace_id only.")
    }

    @Test
    fun `no metric label holds the targeting key`() {
        val meters = SimpleMeterRegistry()
        Metrics.addRegistry(meters)
        try {
            val flags = answering(good(), refusal(ErrorCode.GENERAL, unavailable503))
            flags.isOn(flag, targetingKey)
            flags.refresh()
            flags.isOn(flag, targetingKey)
        } finally {
            Metrics.removeRegistry(meters)
        }

        val labels = meters.meters.flatMap { meter ->
            listOf(meter.id.name) + meter.id.tags.flatMap { listOf(it.key, it.value) }
        }

        assertFalse(labels.any { it.contains(targetingKey) }, "A metric label holds the targeting key. Name the metric with the flag name only.")
    }

    @Test
    fun `the answer store prints no targeting key`() {
        val flags = answering(good())
        flags.isOn(flag, targetingKey)

        val store = answerStore(flags).toString()

        assertFalse(store.contains(targetingKey), "The answer store prints the targeting key. Make Answer.toString leave the targeting key out.")
    }

    private fun logLines(block: () -> Unit): String {
        val root = LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME) as Logger
        val appender = ListAppender<ILoggingEvent>().apply { start() }
        val previousLevel = root.level
        root.level = Level.ALL
        root.addAppender(appender)
        try {
            block()
        } finally {
            root.detachAppender(appender)
            root.level = previousLevel
        }
        return appender.list.joinToString("\n") { event ->
            event.formattedMessage + " " + event.throwableProxy?.message.orEmpty()
        }
    }

    private fun consoleLines(block: () -> Unit): String {
        val captured = ByteArrayOutputStream()
        val originalOut = System.out
        val originalErr = System.err
        val sink = PrintStream(captured, true, Charsets.UTF_8)
        System.setOut(sink)
        System.setErr(sink)
        try {
            block()
        } finally {
            System.setOut(originalOut)
            System.setErr(originalErr)
        }
        return captured.toString(Charsets.UTF_8)
    }

    private fun answerStore(flags: AppFlags): Any {
        val field = AppFlags::class.java.getDeclaredField("answers")
        check(field.trySetAccessible()) { "the answer store of AppFlags cannot be read for this test" }
        return field.get(flags)
    }

    private fun answering(vararg replies: ProviderEvaluation<Boolean>): AppFlags {
        val provider = Mockito.mock(FeatureProvider::class.java)
        Mockito.`when`(
            provider.getBooleanEvaluation(
                ArgumentMatchers.anyString(),
                ArgumentMatchers.anyBoolean(),
                ArgumentMatchers.any(),
            ),
        ).thenReturn(replies.first(), *replies.drop(1).toTypedArray())
        return AppFlags(provider) { start }
    }

    private fun good(): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(true).variant("on").reason("TARGETING_MATCH").build()

    private fun refusal(code: ErrorCode, message: String): ProviderEvaluation<Boolean> =
        ProviderEvaluation.builder<Boolean>().value(false).errorCode(code).errorMessage(message).build()
}
