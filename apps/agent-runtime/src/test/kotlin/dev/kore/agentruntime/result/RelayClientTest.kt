package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class RelayClientTest {
    private val mapper = JsonMapper.builder().build()
    private val sent = mutableListOf<Pair<String, String?>>()
    private val answers = ArrayDeque<RelayAnswer>()
    private val limits = mutableListOf<Int>()

    private val relay =
        RelayClient { sandbox, method, path, body, answerLimit ->
            sent += "$sandbox $method $path" to body?.let { String(it) }
            limits += answerLimit
            answers.removeFirst()
        }

    private fun answer(
        body: String,
        status: Int = 200,
    ) = answers.add(RelayAnswer(status, body.toByteArray()))

    private fun stateOf(
        body: String,
        status: Int = 200,
    ): WorkState {
        answer(body, status)
        return relay.state("s1", 7)
    }

    @Test
    fun `gives the sandbox the ticket text and the source, never as a command`() {
        answer("""{"state":"working"}""")

        assertEquals(WorkState.Working, relay.start("s1", 7, "do \$(rm -rf /)", "tar".toByteArray()))
        assertEquals("s1 PUT /work/7", sent.single().first)
        assertEquals(
            mapper.readTree("""{"ticket":"do $(rm -rf /)","source":"dGFy"}"""),
            mapper.readTree(sent.single().second),
        )
    }

    @Test
    fun `reads each state that has no result`() {
        assertEquals(WorkState.Working, stateOf("""{"state":"working"}"""))
        assertEquals(WorkState.Waiting(2), stateOf("""{"state":"waiting","wait":2}"""))
        assertEquals(WorkState.NotStarted, stateOf("""{"state":"notStarted"}"""))
        assertEquals(WorkState.TooLarge, stateOf("""{"state":"tooLarge"}"""))
        assertEquals(WorkState.Unreadable, stateOf("""{"state":"unreadable"}"""))
    }

    @Test
    fun `reads the changed and the deleted files of work that ended`() {
        val state =
            stateOf(
                """{"state":"ended","changes":[{"path":"a","mode":"100755","content":"cnVu"},""" +
                    """{"path":"b","deleted":true}]}""",
            ) as WorkState.Ended

        val written = state.changes.first() as WrittenFile
        assertEquals(listOf("a", "100755", "run"), listOf(written.path, written.mode, String(written.content)))
        assertEquals(DeletedFile("b"), state.changes.last())
    }

    @Test
    fun `reads at most 8 MiB from the sandbox`() {
        assertEquals(WorkState.TooLarge, stateOf("x".repeat(8 * 1024 * 1024 + 1)))
        assertEquals(8 * 1024 * 1024, limits.single())
    }

    @Test
    fun `calls an answer that it cannot read unreadable`() {
        listOf(
            "not json",
            "{}",
            """{"state":"done"}""",
            """{"state":"ended"}""",
            """{"state":"ended","changes":[{"path":"a","mode":"100644","content":"*"}]}""",
            """{"state":"ended","changes":[{"mode":"100644","content":""}]}""",
            """{"state":"ended","changes":[{"path":"a","content":""}]}""",
        ).forEach { assertEquals(WorkState.Unreadable, stateOf(it), it) }
    }

    @Test
    fun `keeps a busy sandbox, unknown work and a passing fault apart`() {
        assertEquals(WorkState.Busy, stateOf("{}", 409))
        assertEquals(WorkState.Unknown, stateOf("{}", 404))
        assertEquals(WorkState.AskAgain, stateOf("""{"error":"disk full"}""", 500))
    }

    @Test
    fun `sends no source that the relay cannot take`() {
        val source = ByteArray(24 * 1024 * 1024 + 1)

        assertEquals(WorkState.SourceTooLarge, relay.start("s1", 7, "text", source))
        assertEquals(emptyList<Any>(), sent)
    }

    @Test
    fun `reads the changes when the work of that number ended before`() {
        answer("""{"state":"ended"}""")
        answer("""{"state":"ended","changes":[]}""")

        assertEquals(WorkState.Ended(emptyList()), relay.start("s1", 7, "text", ByteArray(1)))
        assertEquals(listOf("s1 PUT /work/7", "s1 GET /work/7"), sent.map { it.first })
    }

    @Test
    fun `does not ask again for a source that the relay refuses`() {
        answer("""{"error":"bad source"}""", 400)
        answer("""{"error":"too big"}""", 413)

        assertEquals(WorkState.NotStarted, relay.start("s1", 7, "text", ByteArray(1)))
        assertEquals(WorkState.SourceTooLarge, relay.start("s1", 7, "text", ByteArray(1)))
    }
}
