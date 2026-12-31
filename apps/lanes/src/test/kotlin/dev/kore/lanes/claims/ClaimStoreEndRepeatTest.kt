package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.ArgumentMatchers.anyString
import org.mockito.ArgumentMatchers.eq
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class ClaimStoreEndRepeatTest {
    private val flagOn: FlagSource = { true }
    private val open = Claim("c-1", 11, "sbx-1", Role.WORKER, Instant.EPOCH, null, null)
    private val ended = open.copy(endedAt = Instant.EPOCH, endReason = EndReason.MERGED)
    private val endClash = DuplicateKeyException("duplicate key value violates unique constraint \"claims_one_end_row_per_key\"")

    @Test
    fun `returns the ended claim for a repeat end with the same reason, and writes no row`() {
        val jdbc = mock(JdbcTemplate::class.java)
        doReturn(listOf(ended)).`when`(jdbc).query(anyString(), any<RowMapper<Claim>>(), eq("c-1"))

        assertThat(ClaimStore(jdbc, flagOn).end("c-1", EndReason.MERGED)).isEqualTo(ClaimOutcome.Done(ended))
        verify(jdbc, never()).update(anyString(), any<Any>(), any<Any>(), any<Any>(), any<Any>())
    }

    @Test
    fun `refuses a repeat end with another reason as claim-already-ended, and writes no row`() {
        val jdbc = mock(JdbcTemplate::class.java)
        doReturn(listOf(ended)).`when`(jdbc).query(anyString(), any<RowMapper<Claim>>(), eq("c-1"))

        assertThat(ClaimStore(jdbc, flagOn).end("c-1", EndReason.GIVEN_BACK))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED))
        verify(jdbc, never()).update(anyString(), any<Any>(), any<Any>(), any<Any>(), any<Any>())
    }

    @Test
    fun `returns the ended claim when a racing end with the same reason took the end row first`() {
        val jdbc = mock(JdbcTemplate::class.java)
        doReturn(listOf(open), listOf(ended)).`when`(jdbc).query(anyString(), any<RowMapper<Claim>>(), eq("c-1"))
        doThrow(endClash).`when`(jdbc).update(anyString(), eq("merged"), any<Any>(), any<Any>(), eq("c-1"))

        assertThat(ClaimStore(jdbc, flagOn).end("c-1", EndReason.MERGED)).isEqualTo(ClaimOutcome.Done(ended))
    }

    @Test
    fun `refuses a racing end with another reason as claim-already-ended when the end row was taken first`() {
        val jdbc = mock(JdbcTemplate::class.java)
        doReturn(listOf(open), listOf(ended)).`when`(jdbc).query(anyString(), any<RowMapper<Claim>>(), eq("c-1"))
        doThrow(endClash).`when`(jdbc).update(anyString(), eq("given-back"), any<Any>(), any<Any>(), eq("c-1"))

        assertThat(ClaimStore(jdbc, flagOn).end("c-1", EndReason.GIVEN_BACK))
            .isEqualTo(ClaimOutcome.Refused(ClaimRefusal.CLAIM_ALREADY_ENDED))
    }
}
