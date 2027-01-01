package dev.kore.lanes.stream

import dev.kore.lanes.LanesSettings
import dev.kore.lanes.api.ErrorBody
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.redaction.refusal
import dev.kore.lanes.security.BearerGate
import dev.kore.lanes.security.FakeAuthorizer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class EventStreamControllerTest {
    private val readToken = "controller-read-token"

    private fun controller(openStreams: OpenStreams): EventStreamController {
        val authorizer = FakeAuthorizer().apply { grant(readToken, "caller", setOf("read")) }
        val flags: FlagSource = { name -> name == FlagGatedEventStore.FLAG }
        val store =
            object : EventStore {
                override fun append(event: NewEvent): StoredEvent? = null

                override fun after(product: String, afterId: Long): List<StoredEvent> = emptyList()

                override fun subscribe(listener: (StoredEvent) -> Unit, onEnded: () -> Unit): AutoCloseable =
                    AutoCloseable {}
            }
        return EventStreamController(store, BearerGate(authorizer), flags, LanesSettings(), openStreams)
    }

    @Test
    fun `refuses a stream over the limit with a 503 that says what to do and passes the redaction check`() {
        val response = controller(OpenStreams(limit = 0)).stream("alpha", "Bearer $readToken", null)

        assertThat(response.statusCode.value()).isEqualTo(503)
        val body = response.body as ErrorBody
        assertThat(body.code).isEqualTo("too-many-streams")
        assertThat(body.message).contains("64 open event streams")
        assertThat(body.next).contains("Close a stream", "connect again")
        assertThat(refusal(body.message)).isNull()
        assertThat(refusal(body.next)).isNull()
    }

    @Test
    fun `refuses a stream over the limit, until one of the open streams ends`() {
        val open = OpenStreams(limit = 2)
        assertThat(open.tryOpen()).isTrue()
        assertThat(open.tryOpen()).isTrue()

        assertThat(open.tryOpen()).isFalse()

        open.release()
        assertThat(open.tryOpen()).isTrue()
    }
}
