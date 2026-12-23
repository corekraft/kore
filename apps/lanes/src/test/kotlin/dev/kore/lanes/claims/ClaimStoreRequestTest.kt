package dev.kore.lanes.claims

import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.jdbc.core.JdbcTemplate

class ClaimStoreRequestTest {
    @Test
    fun `refuses an open with a blank request ID, and runs no SQL`() {
        val jdbc = mock(JdbcTemplate::class.java)
        val store = ClaimStore(jdbc) { true }

        assertThatThrownBy { store.open(11, "sbx-1", Role.WORKER, "  ") }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("request ID")

        verifyNoInteractions(jdbc)
    }
}
