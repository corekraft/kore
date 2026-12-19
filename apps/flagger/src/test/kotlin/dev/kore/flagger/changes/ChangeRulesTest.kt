package dev.kore.flagger.changes

import dev.kore.flagger.api.ApiTest
import dev.kore.flagger.api.Caller
import dev.kore.flagger.api.Role
import dev.kore.flagger.holds.APP_HOLD_FLAG
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

class ChangeRulesTest : ApiTest() {
    @Autowired
    private lateinit var log: ChangeLog

    @Test
    fun `a hold that no release names is unreleased and stands`() {
        val id = placeHold("screen")

        assertEquals(false, log.holdById(id)?.released)
        assertEquals(id, log.standingHoldOn(app, "screen")?.id)
    }

    @Test
    fun `a release that names a hold releases it, and the hold no longer stands`() {
        val id = placeHold("screen")
        release(id, "screen")

        assertEquals(true, log.holdById(id)?.released)
        assertNull(log.standingHoldOn(app, "screen"))
    }

    @Test
    fun `a release of another app that names the id leaves the hold unreleased`() {
        val id = placeHold("screen")
        release(id, "screen", appName = "other-${UUID.randomUUID().toString().take(8)}")

        assertEquals(false, log.holdById(id)?.released)
        assertEquals(id, log.standingHoldOn(app, "screen")?.id)
    }

    @Test
    fun `a release with a null proof or with no hold id changes no hold`() {
        val id = placeHold("screen")
        write("release", "screen", proof = null)
        write("release", "screen", proof = """{"reason_only":true}""")

        assertEquals(false, log.holdById(id)?.released)
        assertEquals(id, log.standingHoldOn(app, "screen")?.id)
    }

    @Test
    fun `of two holds on one flag the newest stands, and after its release the older one stands`() {
        val older = placeHold("screen")
        val newer = placeHold("screen")

        assertEquals(newer, log.standingHoldOn(app, "screen")?.id)
        release(newer, "screen")
        assertEquals(older, log.standingHoldOn(app, "screen")?.id)
    }

    @Test
    fun `a hold on a flag and a hold on the app do not hide each other`() {
        val flagHold = placeHold("screen")
        val appHold = placeHold(APP_HOLD_FLAG)

        assertEquals(flagHold, log.standingHoldOn(app, "screen")?.id)
        assertEquals(appHold, log.standingHoldOn(app, APP_HOLD_FLAG)?.id)
        release(appHold, APP_HOLD_FLAG)
        assertEquals(flagHold, log.standingHoldOn(app, "screen")?.id)
        assertNull(log.standingHoldOn(app, APP_HOLD_FLAG))
    }

    @Test
    fun `retryNaming is false with no retry row`() {
        assertFalse(log.retryNaming(app, "screen", 7))
    }

    @Test
    fun `a retry row names one record of one flag`() {
        write("retry", "screen", proof = """{"record_id":7}""")

        assertTrue(log.retryNaming(app, "screen", 7))
        assertFalse(log.retryNaming(app, "screen", 8))
        assertFalse(log.retryNaming(app, "other-flag", 7))
    }

    @Test
    fun `hasHistoryOf is false with the declare row only`() {
        write("declare", "screen")

        assertFalse(log.hasHistoryOf(app, "screen"))
    }

    @Test
    fun `hasHistoryOf is true after any change other than declare, and false for another flag`() {
        write("declare", "screen")
        write("hold", "screen")

        assertTrue(log.hasHistoryOf(app, "screen"))
        assertFalse(log.hasHistoryOf(app, "other-flag"))
    }

    private fun placeHold(flag: String, appName: String = app): Long = write("hold", flag, appName = appName)

    private fun release(holdId: Long, flag: String, appName: String = app): Long =
        write("release", flag, proof = """{"hold_id":$holdId}""", appName = appName)

    private fun write(kind: String, flag: String, proof: String? = null, appName: String = app): Long =
        log.append(
            ChangeRow(
                app = appName,
                flag = flag,
                kind = kind,
                at = OffsetDateTime.now(ZoneOffset.UTC),
                caller = Caller("rules-test-agent", Role.PLATFORM_AGENT, null),
                reason = "a change for the rules test",
                proofJson = proof,
                audienceCount = null,
                fromStage = null,
                toStage = null,
                revisionAfter = 0L,
                idempotencyKey = "rules-${UUID.randomUUID()}",
                requestHash = "rules-request",
                responseStatus = 200,
                responseJson = "{}",
            ),
        )
}
