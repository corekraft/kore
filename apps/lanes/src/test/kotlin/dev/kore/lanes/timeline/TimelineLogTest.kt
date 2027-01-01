package dev.kore.lanes.timeline

import dev.kore.lanes.flags.FlagSource
import org.junit.jupiter.api.Test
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

        log.addLine("alpha-1", line)

        verify(store).append("alpha-1", line)
    }

    @Test
    fun `cuts a text of 200 characters to 159 characters and an ellipsis`() {
        log.addLine("alpha-1", line(text = "x".repeat(200)))

        verify(store).append("alpha-1", line(text = "x".repeat(159) + "…"))
    }

    @Test
    fun `stores a text with a joined token as refused text and keeps the result`() {
        val token = "ghp_" + "0123456789abcdefABCDwxyz"

        log.addLine("alpha-1", line(text = "used $token", result = "fired"))

        verify(store).append("alpha-1", line(text = "[refused text]", result = "fired"))
    }

    @Test
    fun `writes no line while the flag lanes-requests is off`() {
        TimelineLog(store, { false }).addLine("alpha-1", line())

        verifyNoInteractions(store)
    }

    @Test
    fun `keeps a text of exactly 160 characters unchanged`() {
        val text = "y".repeat(160)

        log.addLine("alpha-1", line(text = text))

        verify(store).append("alpha-1", line(text = text))
    }

    private fun line(text: String = "state moved", result: String = "fired") =
        TimelineLine(
            at = "2026-12-23T12:00:00Z",
            rule = "move-grilling",
            event = "ci-finished",
            before = "received",
            after = "grilling",
            result = result,
            text = text,
        )
}
