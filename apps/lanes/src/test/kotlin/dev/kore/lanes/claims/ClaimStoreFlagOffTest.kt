package dev.kore.lanes.claims

import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.jdbc.core.JdbcTemplate

class ClaimStoreFlagOffTest {
    @Test
    fun `refuses to open a claim while the flag is off, and runs no SQL, so the claims and the key counter stay as they were`() {
        val jdbc = mock(JdbcTemplate::class.java)
        val store = ClaimStore(jdbc) { false }

        assertThatThrownBy { store.open(11, "sbx-1", Role.WORKER, "req-1", "holder") }
            .isInstanceOf(ClaimsFlagOff::class.java)
            .hasMessageContaining("lanes-claims")

        verifyNoInteractions(jdbc)
    }
}
