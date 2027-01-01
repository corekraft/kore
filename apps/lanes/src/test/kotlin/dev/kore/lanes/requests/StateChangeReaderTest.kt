package dev.kore.lanes.requests

import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class StateChangeReaderTest {
    @Test
    fun `gives 30, 120, 30 and 120 minutes from received to live, with a total of 300`() {
        val request = listOf(
            StateChange("received", at(10, 0)),
            StateChange("grilling", at(10, 30)),
            StateChange("specced", at(12, 30)),
            StateChange("delivering", at(13, 0)),
            StateChange("live", at(15, 0)),
        )

        val ideaToLive = ideaToLive(request)

        assertThat(ideaToLive).isNotNull()
        assertThat(ideaToLive!!.received).isEqualTo(30)
        assertThat(ideaToLive.grilling).isEqualTo(120)
        assertThat(ideaToLive.specced).isEqualTo(30)
        assertThat(ideaToLive.delivering).isEqualTo(120)
        assertThat(ideaToLive.totalMinutes).isEqualTo(300)
    }

    @Test
    fun `returns null for idea-to-live while the request is in delivering`() {
        val request = listOf(
            StateChange("received", at(10, 0)),
            StateChange("grilling", at(10, 30)),
            StateChange("specced", at(12, 30)),
            StateChange("delivering", at(13, 0)),
        )

        assertThat(ideaToLive(request)).isNull()
    }

    @Test
    fun `returns null for idea-to-live when the request closes, and lists its finished stays`() {
        val request = listOf(
            StateChange("received", at(10, 0)),
            StateChange("grilling", at(10, 30)),
            StateChange("specced", at(12, 30)),
            StateChange("delivering", at(13, 0)),
            StateChange("closed", at(14, 0)),
        )

        assertThat(ideaToLive(request)).isNull()
        assertThat(stays(request)).containsExactly(
            Stay("received", at(10, 0), at(10, 30)),
            Stay("grilling", at(10, 30), at(12, 30)),
            Stay("specced", at(12, 30), at(13, 0)),
            Stay("delivering", at(13, 0), at(14, 0)),
        )
    }

    @Test
    fun `lists the finished stays of received, grilling and specced while the request is in delivering`() {
        val request = listOf(
            StateChange("received", at(10, 0)),
            StateChange("grilling", at(10, 30)),
            StateChange("specced", at(12, 30)),
            StateChange("delivering", at(13, 0)),
        )

        assertThat(stays(request)).containsExactly(
            Stay("received", at(10, 0), at(10, 30)),
            Stay("grilling", at(10, 30), at(12, 30)),
            Stay("specced", at(12, 30), at(13, 0)),
        )
    }

    @Test
    fun `lists no stay for live, because it has no left time`() {
        val request = listOf(
            StateChange("received", at(10, 0)),
            StateChange("grilling", at(10, 30)),
            StateChange("specced", at(12, 30)),
            StateChange("delivering", at(13, 0)),
            StateChange("live", at(15, 0)),
        )

        assertThat(stays(request)).containsExactly(
            Stay("received", at(10, 0), at(10, 30)),
            Stay("grilling", at(10, 30), at(12, 30)),
            Stay("specced", at(12, 30), at(13, 0)),
            Stay("delivering", at(13, 0), at(15, 0)),
        )
    }

    private fun at(hour: Int, minute: Int): Instant = Instant.parse("2027-01-01T%02d:%02d:00Z".format(hour, minute))
}
