package dev.kore.flagger.holds

import dev.kore.flagger.api.Role
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class HoldRuleTest {
    @Test
    fun `a platform-agent releases a hold that a platform-agent or a lane-agent placed, not an operator's`() {
        assertTrue(HoldRule.mayRelease(Role.PLATFORM_AGENT, Role.PLATFORM_AGENT))
        assertTrue(HoldRule.mayRelease(Role.PLATFORM_AGENT, Role.LANE_AGENT))
        assertFalse(HoldRule.mayRelease(Role.PLATFORM_AGENT, Role.OPERATOR))
    }

    @Test
    fun `a lane-agent releases only a hold that a lane-agent placed`() {
        assertTrue(HoldRule.mayRelease(Role.LANE_AGENT, Role.LANE_AGENT))
        assertFalse(HoldRule.mayRelease(Role.LANE_AGENT, Role.PLATFORM_AGENT))
        assertFalse(HoldRule.mayRelease(Role.LANE_AGENT, Role.OPERATOR))
    }

    @Test
    fun `an operator releases a hold that any role placed`() {
        for (placedBy in Role.entries) {
            assertTrue(HoldRule.mayRelease(Role.OPERATOR, placedBy))
        }
    }

    @Test
    fun `the app, the hold-mirror and the reader release no hold`() {
        for (releaser in listOf(Role.APP, Role.HOLD_MIRROR, Role.READER)) {
            for (placedBy in Role.entries) {
                assertFalse(HoldRule.mayRelease(releaser, placedBy))
            }
        }
    }
}
