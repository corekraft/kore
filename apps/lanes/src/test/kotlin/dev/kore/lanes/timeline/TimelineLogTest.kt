package dev.kore.lanes.timeline

import dev.kore.lanes.flags.FlagSource
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions

class TimelineLogTest {
    private val store = mock(TimelineStore::class.java)
    private val flagOn: FlagSource = { name -> name == "lanes-requests" }
    private val log = TimelineLog(store, flagOn)

    @Test
    fun `addLine with a short text stores one line with the result fired`() {
        val line = line(text = "the request moved")
        given(store.add("alpha-1", line, line)).willReturn(AddLineResult.Stored)

        val answer = log.addLine("alpha-1", line)

        assertThat(answer).isEqualTo(AddLineResult.Stored)
        verify(store).add("alpha-1", line, line)
    }

    @Test
    fun `cuts a text of 200 characters to 159 characters and an ellipsis`() {
        val raw = line(text = "x".repeat(200))
        val stored = line(text = "x".repeat(159) + "…")
        given(store.add("alpha-1", raw, stored)).willReturn(AddLineResult.Stored)

        log.addLine("alpha-1", raw)

        verify(store).add("alpha-1", raw, stored)
    }

    @Test
    fun `cuts rule, event, before and after over 160 characters to 159 characters and an ellipsis`() {
        val long = "x".repeat(200)
        val cut = "x".repeat(159) + "…"
        val raw = line(rule = long, event = long, before = long, after = long)
        val stored = line(rule = cut, event = cut, before = cut, after = cut)
        given(store.add("alpha-1", raw, stored)).willReturn(AddLineResult.Stored)

        log.addLine("alpha-1", raw)

        verify(store).add("alpha-1", raw, stored)
    }

    @Test
    fun `stores rule, event, before, after and text that the redaction check refuses as refused text and keeps the result`() {
        val token = "ghp_" + "0123456789abcdefABCDwxyz"
        val raw =
            line(
                rule = "rule $token",
                event = "event $token",
                before = "before $token",
                after = "after $token",
                text = "used $token",
            )
        val stored =
            line(
                rule = "[refused text]",
                event = "[refused text]",
                before = "[refused text]",
                after = "[refused text]",
                text = "[refused text]",
            )
        given(store.add("alpha-1", raw, stored)).willReturn(AddLineResult.Stored)

        log.addLine("alpha-1", raw)

        verify(store).add("alpha-1", raw, stored)
    }

    @Test
    fun `writes no line and answers Off while the flag lanes-requests is off`() {
        val answer = TimelineLog(store, { false }).addLine("alpha-1", line())

        assertThat(answer).isEqualTo(AddLineResult.Off)
        verifyNoInteractions(store)
    }

    @Test
    fun `keeps a text of exactly 160 characters unchanged`() {
        val text = "y".repeat(160)
        val line = line(text = text)
        given(store.add("alpha-1", line, line)).willReturn(AddLineResult.Stored)

        log.addLine("alpha-1", line)

        verify(store).add("alpha-1", line, line)
    }

    @Test
    fun `keeps a null before and after`() {
        val line = line(before = null, after = null)
        given(store.add("alpha-1", line, line)).willReturn(AddLineResult.Stored)

        log.addLine("alpha-1", line)

        verify(store).add("alpha-1", line, line)
    }

    @Test
    fun `returns the store's Repeated answer unchanged`() {
        val line = line()
        given(store.add("alpha-1", line, line)).willReturn(AddLineResult.Repeated)

        val answer = log.addLine("alpha-1", line)

        assertThat(answer).isEqualTo(AddLineResult.Repeated)
        verify(store).add("alpha-1", line, line)
    }

    @Test
    fun `returns the store's Conflict answer unchanged`() {
        val line = line()
        given(store.add("alpha-1", line, line)).willReturn(AddLineResult.Conflict)

        val answer = log.addLine("alpha-1", line)

        assertThat(answer).isEqualTo(AddLineResult.Conflict)
        verify(store).add("alpha-1", line, line)
    }

    private fun line(
        rule: String = "move-grilling",
        event: String = "ci-finished",
        before: String? = "received",
        after: String? = "grilling",
        result: TimelineResult = TimelineResult.FIRED,
        text: String = "state moved",
    ) =
        TimelineLine(
            lineId = "event-1:move-grilling",
            at = Instant.parse("2026-12-23T12:00:00Z"),
            rule = rule,
            event = event,
            before = before,
            after = after,
            result = result,
            text = text,
        )
}
