package dev.kore.agentruntime.result

import dev.kore.agentruntime.sandbox.SandboxLinks
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.sandbox.SandboxView
import dev.kore.agentruntime.settings.SandboxSize
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.Base64
import kotlin.concurrent.thread

class TicketWorkTest {
    private val base = "b".repeat(40)
    private var mainHead = base
    private var ticketStatus = 200
    private var onRelay: String? = null
    private var putAnswer = RelayAnswer(200, """{"state":"working"}""".toByteArray())
    private var putIsLost = false
    private val puts = mutableListOf<String>()
    private val told = mutableListOf<Triple<String, String, String>>()
    private val started = mutableListOf<String>()
    private val written = mutableListOf<ByteArray>()
    private val gone = mutableSetOf<String>()
    private var pushFails = false
    private var duringPush: () -> Unit = {}
    private var keyIsMissing = false
    private var ticketBody = "do it"
    private var ticketComments = "[]"

    private val github =
        GitHubTransport { _, path, _ ->
            val body =
                when {
                    path.endsWith("/commits/main") -> """{"sha":"$mainHead"}"""
                    "/legacy.tar.gz/" in path -> "source"
                    "/comments" in path -> ticketComments
                    else ->
                        """{"title":"t","body":"$ticketBody","state":"open","labels":[{"name":"product-agent-runtime"}],""" +
                            """"user":{"login":"the-owner","type":"User"}}"""
                }
            GitHubResponse(ticketStatus, body.toByteArray())
        }

    private val relay =
        RelayTransport { _, method, path, body, _ ->
            val state = onRelay
            if (method == "PUT") {
                puts += String(body!!)
                if (putIsLost) {
                    onRelay = """{"state":"working"}"""
                    error("the answer is lost")
                }
                if (putAnswer.status == 200) onRelay = String(putAnswer.body)
                putAnswer
            } else if (state == null) {
                RelayAnswer(404, ByteArray(0))
            } else {
                assertTrue(path.startsWith("/work/"), path)
                RelayAnswer(200, state.toByteArray())
            }
        }

    private val repository =
        object : HoldingRepository {
            override fun head(branch: String): String? {
                duringPush()
                return if (pushFails) throw HoldingWriteFailed("down") else null
            }

            override fun blob(content: ByteArray): String = "blob".also { written += content }

            override fun treeOf(commit: String): String = "tree of $commit"

            override fun tree(entries: List<TreeEntry>): String = "tree"

            override fun commit(
                message: String,
                tree: String,
                parent: String?,
            ): String = "commit1"

            override fun createBranch(
                branch: String,
                commit: String,
            ) = Unit

            override fun advanceBranch(
                branch: String,
                commit: String,
            ) = Unit
        }

    private val store = MemoryWorkStore()
    private var records = WorkRecords(store)
    private var work = service()

    private fun restart() {
        records = WorkRecords(store)
        work = service()
    }

    private fun service(to: RelayClient = RelayClient(relay)) =
        TicketWork(
            tickets = TicketReader(github, TrustedAccounts("the-owner")),
            source = SourceReader(github, github),
            relay = to,
            push = HoldingPush(repository, ResultCheck()),
            notice = { suborg, id, kind -> told += Triple(suborg, id, kind.message(id)) },
            records = records,
            holdingRepository = "corekraft/holding",
            sandboxes =
                object : WorkSandboxes {
                    override fun countAsWork(sandboxId: String) {
                        started += sandboxId
                    }

                    override fun isGone(sandboxId: String) = sandboxId in gone
                },
        ) { if (keyIsMissing) throw AppKeyMissing("no key") }

    private fun sandbox(
        signIn: Boolean = true,
        state: SandboxState = SandboxState.HELD,
        takesNewTickets: Boolean = true,
    ) = SandboxView(
        id = "s1",
        suborg = "org",
        lane = "lane",
        product = "agent-runtime",
        idea = "idea",
        holder = "holder",
        state = state,
        size = SandboxSize("standard", 2, 4),
        startedAt = Instant.EPOCH,
        links = SandboxLinks("t", "r"),
        signIn = signIn,
        takesNewTickets = takesNewTickets,
    )

    private fun ended(
        path: String,
        content: String,
    ) = """{"state":"ended","changes":[{"path":"$path","mode":"100644","content":""" +
        """"${Base64.getEncoder().encodeToString(content.toByteArray())}"}]}"""

    private fun give(
        number: Int = 7,
        sandbox: SandboxView = sandbox(),
        requestKey: String? = "first",
    ) = work.give(sandbox, number, requestKey)

    private fun refusalOf(call: () -> Unit) = assertThrows(WorkRefused::class.java) { call() }.code

    private fun afterASweep(relayState: String): WorkView {
        onRelay = relayState
        work.takeResults()
        return give()
    }

    @Test
    fun `starts the work of a ticket and counts it as work`() {
        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        assertEquals(listOf("s1"), started)
        assertTrue(""""ticket":"# t\n\ndo it"""" in puts.single(), puts.single())
    }

    @Test
    fun `gives the state for the same number again, without a second start and without counting it`() {
        give()

        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        assertEquals(1, puts.size)
        assertEquals(listOf("s1"), started)
    }

    @Test
    fun `refuses a sandbox with no mark, one that is not held, one that ends soon and a second open ticket`() {
        assertEquals("SANDBOX_NOT_MARKED", refusalOf { give(sandbox = sandbox(signIn = false)) })
        assertEquals("SANDBOX_NOT_HELD", refusalOf { give(sandbox = sandbox(state = SandboxState.WARM)) })
        assertEquals("SANDBOX_ENDS_SOON", refusalOf { give(sandbox = sandbox(takesNewTickets = false)) })
        assertEquals(0, puts.size)

        give()

        assertEquals("ANOTHER_TICKET_OPEN", refusalOf { give(number = 8) })
    }

    @Test
    fun `starts nothing when the ticket or the source cannot be read, or the sandbox does not take it`() {
        ticketStatus = 403
        assertEquals("TICKET_NOT_READ", refusalOf { give() })
        ticketStatus = 200

        putAnswer = RelayAnswer(409, ByteArray(0))
        assertEquals("SANDBOX_BUSY", refusalOf { give() })

        putAnswer = RelayAnswer(500, ByteArray(0))
        assertEquals("SANDBOX_NOT_ANSWERING", refusalOf { give() })
        assertEquals(emptyList<String>(), started)
    }

    @Test
    fun `starts nothing when the key of the App is missing, so no work is lost`() {
        keyIsMissing = true

        assertThrows(AppKeyMissing::class.java) { give() }

        assertEquals(0, puts.size)
    }

    @Test
    fun `starts no work for a ticket whose body or comment holds a secret`() {
        val token = "gh" + "s_" + "a".repeat(36)
        ticketBody = "use $token"
        assertEquals("TICKET_HOLDS_SECRET", refusalOf { give() })

        ticketBody = "do it"
        ticketComments = """[{"body":"use $token","user":{"login":"the-owner","type":"User"}}]"""
        assertEquals("TICKET_HOLDS_SECRET", refusalOf { give() })

        assertEquals(emptyList<String>(), puts)
        assertNull(records.of("s1", 7))
    }

    @Test
    fun `starts a work that did not start again only for a new request`() {
        putAnswer = RelayAnswer(200, """{"state":"notStarted"}""".toByteArray())
        assertEquals(WorkView(7, WorkPhase.NOT_STARTED), give())
        assertEquals(emptyList<String>(), started)

        putAnswer = RelayAnswer(200, """{"state":"working"}""".toByteArray())

        assertEquals(WorkView(7, WorkPhase.WORKING), give(requestKey = "second"))
        assertEquals(2, puts.size)
    }

    @Test
    fun `types the ticket once for the same request sent twice, and again late after the work ended`() {
        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        afterASweep(ended("a", "text"))

        assertEquals(WorkPhase.DONE, give().state)
        assertEquals(1, puts.size)
    }

    @Test
    fun `types nothing for a late retry of a request whose work did not start, also after a stop`() {
        putAnswer = RelayAnswer(200, """{"state":"notStarted"}""".toByteArray())
        give()

        assertEquals(WorkView(7, WorkPhase.NOT_STARTED), give())
        restart()
        assertEquals(WorkView(7, WorkPhase.NOT_STARTED), give())
        assertEquals(WorkView(7, WorkPhase.NOT_STARTED), give(requestKey = null))
        assertEquals(1, puts.size)
    }

    @Test
    fun `types nothing for a retry after a lost answer, when the relay says that the work did not start`() {
        putIsLost = true
        assertThrows(IllegalStateException::class.java) { give() }
        onRelay = """{"state":"notStarted"}"""

        assertEquals(WorkView(7, WorkPhase.NOT_STARTED), give())
        assertEquals(1, puts.size)
    }

    @Test
    fun `sends the ticket again for the same request when the relay never got it`() {
        putIsLost = true
        assertThrows(IllegalStateException::class.java) { give() }
        putIsLost = false
        onRelay = null

        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        assertEquals(2, puts.size)
    }

    @Test
    fun `picks up work that started after all, though the relay first said that it did not`() {
        putAnswer = RelayAnswer(200, """{"state":"notStarted","error":"x"}""".toByteArray())
        give()

        onRelay = ended("a", "text")
        work.takeResults()

        assertEquals(1, written.count { String(it) == "text" })
        assertEquals(WorkPhase.DONE, give().state)
        assertEquals(listOf("s1"), started)
    }

    @Test
    fun `takes up its own work after a lost answer, with the base that it sent`() {
        putIsLost = true
        assertThrows(IllegalStateException::class.java) { give() }
        mainHead = "c".repeat(40)

        assertEquals(WorkView(7, WorkPhase.WORKING), give())
        afterASweep(ended("a", "text"))

        assertEquals(1, puts.size)
        assertTrue(written.any { """"base":"$base"""" in String(it) })
    }

    @Test
    fun `refuses work that the sandbox holds and the service does not know`() {
        onRelay = """{"state":"working"}"""

        assertEquals("WORK_NOT_KNOWN", refusalOf { give() })
        assertEquals(0, puts.size)
    }

    @Test
    fun `pushes an accepted result and gives the link to the holding commit`() {
        give()

        assertEquals(
            WorkView(7, WorkPhase.DONE, link = "https://github.com/corekraft/holding/commit/commit1"),
            afterASweep(ended("a", "text")),
        )
        assertEquals(emptyList<Any>(), records.openWorks())
    }

    @Test
    fun `gives a fixed code for a refused result and writes nothing`() {
        give()

        assertEquals(
            WorkView(7, WorkPhase.REFUSED, refusal = "RESULT_PROTECTED_FILE"),
            afterASweep(ended("AGENTS.md", "text")),
        )
        assertEquals(0, written.size)
        assertEquals(emptyList<Any>(), told)
    }

    @Test
    fun `refuses a result that is too large or cannot be read`() {
        give()
        assertEquals("RESULT_TOO_LARGE", afterASweep("""{"state":"tooLarge"}""").refusal)

        onRelay = null
        give(number = 8)
        onRelay = """{"state":"unreadable"}"""
        work.takeResults()

        assertEquals("RESULT_UNREADABLE", give(number = 8).refusal)
    }

    @Test
    fun `warns the owner of a secret without the value, and takes no more tickets`() {
        val madeUp = "sk-" + "ant-" + "x".repeat(30)
        give()

        assertEquals("RESULT_SECRET", afterASweep(ended("a", madeUp)).refusal)

        val (suborg, id, message) = told.single()
        assertEquals("org" to "s1", suborg to id)
        assertFalse(madeUp in message, message)
        assertEquals("SANDBOX_TAKES_NO_TICKETS", refusalOf { give(number = 8) })
    }

    @Test
    fun `tells the owner once for each wait, and shows the open prompt`() {
        give()

        afterASweep("""{"state":"waiting","wait":1}""")
        work.takeResults()

        assertTrue(records.isOpen("s1"))
        assertEquals(WorkPhase.WAITING_FOR_OWNER, give().state)
        assertEquals(1, told.distinct().size)

        afterASweep("""{"state":"waiting","wait":2}""")
        assertEquals(2, told.distinct().size)

        afterASweep("""{"state":"working"}""")
        assertFalse(records.isOpen("s1"))
    }

    @Test
    fun `keeps the work open when the push fails, and drops the work of a sandbox that is gone`() {
        give()
        pushFails = true

        assertEquals(WorkPhase.WORKING, afterASweep(ended("a", "text")).state)

        gone += "s1"
        work.takeResults()

        assertEquals(emptyList<Any>(), records.openWorks())
        assertEquals(WorkView(7, WorkPhase.INTERRUPTED, refusal = "SANDBOX_ENDED"), give())
        assertTrue("interrupted" in told.single().third, told.single().third)
    }

    @Test
    fun `finishes a ticket with its result after the service stopped in the middle of it`() {
        give()

        restart()
        val after = afterASweep(ended("a", "text"))

        assertEquals(WorkPhase.DONE, after.state)
        assertEquals(1, puts.size)
    }

    @Test
    fun `says interrupted, with the reason, when the sandbox holds no work after a stop`() {
        give()

        restart()
        onRelay = null
        work.takeResults()

        assertEquals(WorkView(7, WorkPhase.INTERRUPTED, refusal = "RELAY_HOLDS_NO_WORK"), give())
        assertEquals(1, puts.size)
        assertTrue("not started again" in told.single().third, told.single().third)
    }

    @Test
    fun `never sends a ticket again by itself when the service stopped while it sent it`() {
        putIsLost = true
        assertThrows(IllegalStateException::class.java) { give() }
        restart()
        onRelay = null

        assertEquals(WorkView(7, WorkPhase.INTERRUPTED, refusal = "RELAY_HOLDS_NO_WORK"), give())
        work.takeResults()

        assertEquals(1, puts.size)
    }

    @Test
    fun `takes no more tickets of a sandbox with a secret after a stop`() {
        give()
        afterASweep(ended("a", "sk-" + "ant-" + "x".repeat(30)))

        restart()

        assertEquals("SANDBOX_TAKES_NO_TICKETS", refusalOf { give(number = 8) })
    }

    @Test
    fun `starts no work while the stored state is damaged or cannot be saved`() {
        var damaged = true
        val failing =
            object : WorkStore {
                override fun load() = if (damaged) throw WorkStateDamaged("the file is damaged") else emptyList<WorkRecord>()

                override fun save(records: List<WorkRecord>): Unit = throw java.io.IOException("disk full")
            }
        records = WorkRecords(failing)
        work = service()

        assertEquals("WORK_STATE_DAMAGED", refusalOf { give() })
        assertEquals("WORK_STATE_DAMAGED", refusalOf { work.readLast("s1") })

        damaged = false
        records = WorkRecords(failing)
        work = service()

        assertEquals("WORK_STATE_NOT_SAVED", refusalOf { give() })
        assertEquals(0, puts.size)
    }

    @Test
    fun `reads a finished result a last time and writes it to the holding repository`() {
        give()
        onRelay = ended("a", "text")

        assertTrue(work.readLast("s1"))

        assertEquals(WorkPhase.DONE, records.of("s1", 7)!!.view.state)
    }

    @Test
    fun `has no result left to read without open work, or while the work is not finished`() {
        assertTrue(work.readLast("s1"))
        give()
        assertTrue(work.readLast("s1"))
        onRelay = """{"state":"waiting","wait":1}"""

        assertTrue(work.readLast("s1"))

        assertEquals(WorkPhase.WORKING, records.of("s1", 7)!!.view.state)
        assertEquals(listOf("s1"), started)
        assertEquals(emptyList<Any>(), told)
    }

    @Test
    fun `says that the last result was not read when the sandbox or the holding repository gives no answer`() {
        give()
        val down = RelayClient { _, _, _, _, _ -> RelayAnswer(500, ByteArray(0)) }
        assertFalse(service(down).readLast("s1"))
        onRelay = ended("a", "text")
        pushFails = true

        assertThrows(HoldingWriteFailed::class.java) { work.readLast("s1") }

        assertEquals(WorkPhase.WORKING, records.of("s1", 7)!!.view.state)
    }

    @Test
    fun `does not wait for a sweep that holds the ticket, and says that the result was not read`() {
        give()
        onRelay = ended("a", "text")
        var read: Boolean? = null
        duringPush = {
            duringPush = {}
            thread { read = work.readLast("s1") }.join(5_000)
        }

        work.takeResults()

        assertEquals(false, read)
    }
}
