package dev.kore.bff.signin

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class NoTokensSettingTest {
    @Test
    fun `the no-tokens setting is off when the variable is unset, blank or false`() {
        assertFalse(NoTokensSetting.enabled { null })
        assertFalse(NoTokensSetting.enabled { " " })
        assertFalse(NoTokensSetting.enabled { "false" })
    }

    @Test
    fun `the no-tokens setting is on only when the variable is true`() {
        assertTrue(NoTokensSetting.enabled { "true" })
    }

    @Test
    fun `a value other than true or false refuses to start, naming the variable`() {
        val error = assertThrows(IllegalArgumentException::class.java) {
            NoTokensSetting.enabled { "yes" }
        }
        assertEquals(
            "GOLDEN_PATH_BFF_NO_TOKENS must be true or false, not \"yes\"; set it to true only to keep no OAuth2 token after sign-in",
            error.message,
        )
    }
}
