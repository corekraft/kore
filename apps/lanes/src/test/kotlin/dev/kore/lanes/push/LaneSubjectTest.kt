package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LaneSubjectTest {
    @Test
    fun `accepts a request with spend and currency both null`() {
        assertThat(sampleSubject(spendCents = null, currency = null).requests.single().spendCents).isNull()
    }

    @Test
    fun `accepts a request with spend and currency both set`() {
        assertThat(sampleSubject(spendCents = 250, currency = "USD").requests.single().currency).isEqualTo("USD")
    }

    @Test
    fun `refuses a request whose spend is set and whose currency is null`() {
        assertThatThrownBy { sampleSubject(spendCents = 250, currency = null) }
            .hasMessageContaining("spendCents and currency are null together")
            .hasMessageContaining("Set both to null")
    }

    @Test
    fun `refuses a request whose currency is set and whose spend is null`() {
        assertThatThrownBy { sampleSubject(spendCents = null, currency = "USD") }
            .hasMessageContaining("spendCents and currency are null together")
    }

    @Test
    fun `leaves the four lists, fieldsReadAt and writers out of the body when no list was read`() {
        val body = sampleSubject().toJson()

        assertThat(body).doesNotContain("currentWork", "blockers", "asks", "pullRequests", "fieldsReadAt", "writers")
    }

    @Test
    fun `writes a list with its true total and its items`() {
        val body = sampleSubject().copy(currentWork = LaneList(total = 12, items = listOf(LaneItem("Show the age", LINK)))).toJson()

        assertThat(body).contains("\"currentWork\":{\"total\":12,\"items\":[{\"title\":\"Show the age\",\"link\":\"$LINK\"}]}")
    }

    @Test
    fun `writes a blocker with its blocking issue and its blocking product`() {
        val blocker = LaneBlocker("Wait for the token", LINK, "https://github.com/corekraft/kore/issues/8000", "undercurrent")

        val body = sampleSubject().copy(blockers = LaneList(total = 1, items = listOf(blocker))).toJson()

        assertThat(body).contains(
            "\"blockers\":{\"total\":1,\"items\":[{\"title\":\"Wait for the token\",\"link\":\"$LINK\"," +
                "\"blockerLink\":\"https://github.com/corekraft/kore/issues/8000\",\"blockerProduct\":\"undercurrent\"}]}",
        )
    }

    private companion object {
        const val LINK = "https://github.com/corekraft/kore/issues/8291"
    }
}
