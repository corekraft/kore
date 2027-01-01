package dev.kore.lanes.requests

import java.time.Duration
import java.time.Instant

private val workingStates = listOf("received", "grilling", "specced", "delivering")

data class StateChange(val state: String, val at: Instant)

data class Stay(val state: String, val enteredAt: Instant, val leftAt: Instant)

data class IdeaToLive(
    val received: Int,
    val grilling: Int,
    val specced: Int,
    val delivering: Int,
) {
    val totalMinutes: Int
        get() = received + grilling + specced + delivering
}

fun stays(request: List<StateChange>): List<Stay> =
    request.mapIndexedNotNull { index, change ->
        if (change.state == "closed") {
            null
        } else {
            request.getOrNull(index + 1)?.let { next ->
                Stay(change.state, change.at, next.at)
            }
        }
    }

fun ideaToLive(request: List<StateChange>): IdeaToLive? {
    if (request.lastOrNull()?.state != "live") return null
    val finished = stays(request).associateBy { it.state }
    val minutes = workingStates.associateWith { state ->
        val stay = finished[state] ?: return null
        Duration.between(stay.enteredAt, stay.leftAt).toMinutes().toInt()
    }
    return IdeaToLive(
        received = minutes.getValue("received"),
        grilling = minutes.getValue("grilling"),
        specced = minutes.getValue("specced"),
        delivering = minutes.getValue("delivering"),
    )
}
