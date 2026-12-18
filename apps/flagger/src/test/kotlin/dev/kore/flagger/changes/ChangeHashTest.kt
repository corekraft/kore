package dev.kore.flagger.changes

import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.time.OffsetDateTime
import java.time.ZoneOffset

class ChangeHashTest {
    private val hold = ChangeRow(
        app = "screen-app", flag = "screen", kind = "hold",
        at = OffsetDateTime.of(2027, 1, 31, 10, 0, 0, 0, ZoneOffset.UTC),
        caller = Caller("lane-agent-test", Role.LANE_AGENT, null),
        reason = "the signal went red", proofJson = null, audienceCount = null, fromStage = null, toStage = null,
        revisionAfter = 0, idempotencyKey = "key-1", requestHash = "hash-1", responseStatus = 201, responseJson = "{}",
    )

    @Test
    fun `a change hash changes when the lane name it stores changes`() {
        val withLane = hold.copy(lane = "Lane 7")

        assertFalse(
            ChangeLog.rowHash(null, withLane).contentEquals(ChangeLog.rowHash(null, withLane.copy(lane = "Lane 8"))),
        )
        assertFalse(ChangeLog.rowHash(null, hold).contentEquals(ChangeLog.rowHash(null, withLane)))
    }
}
