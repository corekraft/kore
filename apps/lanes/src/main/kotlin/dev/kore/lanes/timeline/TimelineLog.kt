package dev.kore.lanes.timeline

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.redaction.refusal

class TimelineLog(
    private val store: TimelineStore,
    private val flags: FlagSource,
) {
    fun addLine(request: String, line: TimelineLine) {
        if (!isOn(FLAG, flags)) return
        store.append(request, line.copy(text = storedText(line.text)))
    }

    private fun storedText(text: String): String {
        if (refusal(text) != null) return REFUSED_TEXT
        if (text.codePointCount(0, text.length) <= MAX_TEXT_LENGTH) return text
        val cut = text.offsetByCodePoints(0, MAX_TEXT_LENGTH - 1)
        return text.substring(0, cut) + "…"
    }

    companion object {
        const val FLAG = "lanes-requests"
        const val MAX_TEXT_LENGTH = 160
        const val REFUSED_TEXT = "[refused text]"
    }
}
