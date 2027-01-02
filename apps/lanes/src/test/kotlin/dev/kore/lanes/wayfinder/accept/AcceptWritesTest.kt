package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.wayfinder.ChangeKeys
import dev.kore.lanes.wayfinder.ChangeLog
import dev.kore.lanes.wayfinder.KeyedAppend
import dev.kore.lanes.wayfinder.StoredChange
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyMap
import org.mockito.ArgumentMatchers.anyString
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify

class AcceptWritesTest {
    private val changes = mock(ChangeLog::class.java)
    private val keys = mock(ChangeKeys::class.java)
    private val writes = KeyedAcceptWrites(changes, keys)
    private val body = mapOf("slice" to 10074)

    @Test
    fun `hands the key and the version the caller named to the atomic write, and appends nothing directly`() {
        val stored = KeyedAppend.Stored(StoredChange(1, "slice-accepted", body, "owner/lead", "2027-01-02T15:00:00Z"))
        given(keys.append("key-1", "slice-accepted", body, "owner/lead", 0)).willReturn(stored)

        val result = writes.append("key-1", "slice-accepted", body, "owner/lead", 0)

        assertThat(result).isEqualTo(stored)
        verify(keys).append("key-1", "slice-accepted", body, "owner/lead", 0)
        verify(changes, never()).append(anyString(), anyMap(), anyString())
    }

    @Test
    fun `reads the version from the change log`() {
        given(changes.lastVersion()).willReturn(3)

        assertThat(writes.lastVersion()).isEqualTo(3)
    }
}
