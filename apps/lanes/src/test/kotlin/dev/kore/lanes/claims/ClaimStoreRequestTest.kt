package dev.kore.lanes.claims

import java.time.Instant
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.ArgumentMatchers.eq
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class ClaimStoreRequestTest {
    @Test
    fun `refuses an open with a blank request ID, and runs no SQL`() {
        val jdbc = mock(JdbcTemplate::class.java)
        val store = ClaimStore(jdbc) { true }

        assertThatThrownBy { store.open(11, "sbx-1", Role.WORKER, "  ", "holder") }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("request ID")

        verifyNoInteractions(jdbc)
    }

    @Test
    fun `refuses an open with a request ID over 64 characters, and runs no SQL`() {
        val jdbc = mock(JdbcTemplate::class.java)
        assertThatThrownBy { ClaimStore(jdbc) { true }.open(11, "sbx-1", Role.WORKER, "r".repeat(65), "holder") }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("64 characters")
        verifyNoInteractions(jdbc)
    }

    @Test
    fun `passes on a clash of another constraint in end, with its cause`() {
        val jdbc = mock(JdbcTemplate::class.java)
        val clash = DuplicateKeyException("duplicate key value violates unique constraint \"claims_pkey\"")
        doReturn(listOf(Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null)))
            .`when`(jdbc).query(anyString(), any<RowMapper<Claim>>(), eq("c-1"))
        doThrow(clash).`when`(jdbc).update(anyString(), eq("merged"), any<Any>(), any<Any>(), eq("c-1"))

        assertThatThrownBy { ClaimStore(jdbc) { true }.end("c-1", EndReason.MERGED) }.isSameAs(clash)
    }
}
