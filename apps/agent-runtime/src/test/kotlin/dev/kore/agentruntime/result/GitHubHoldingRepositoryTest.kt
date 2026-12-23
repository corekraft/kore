package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class GitHubHoldingRepositoryTest {
    private val mapper = JsonMapper.builder().build()
    private val sent = mutableListOf<Pair<String, String?>>()
    private val answers = ArrayDeque<GitHubResponse>()

    private val repository =
        GitHubHoldingRepository(
            { method, path, body ->
                sent += "$method $path" to body?.let { String(it) }
                answers.removeFirst()
            },
            "corekraft/kore-agent-holding",
        )

    private val git = "/repos/corekraft/kore-agent-holding/git"

    private fun answer(
        status: Int,
        body: String = """{"sha":"new"}""",
    ) = answers.add(GitHubResponse(status, body.toByteArray()))

    private fun assertSent(
        request: String,
        body: String,
    ) {
        assertEquals(request, sent.single().first)
        assertEquals(mapper.readTree(body), mapper.readTree(sent.single().second))
    }

    @Test
    fun `reads the head of a branch, and no head for a branch that does not exist`() {
        answer(200, """{"object":{"sha":"head"}}""")
        answer(404, "{}")

        assertEquals("head", repository.head("ticket/1"))
        assertNull(repository.head("ticket/2"))
        assertEquals(listOf("GET $git/ref/heads/ticket/1", "GET $git/ref/heads/ticket/2"), sent.map { it.first })
    }

    @Test
    fun `reads the tree of a commit`() {
        answer(200, """{"tree":{"sha":"t1"}}""")

        assertEquals("t1", repository.treeOf("c1"))
        assertEquals("GET $git/commits/c1", sent.single().first)
    }

    @Test
    fun `writes a blob as base64`() {
        answer(201)

        assertEquals("new", repository.blob("run".toByteArray()))
        assertSent("POST $git/blobs", """{"content":"cnVu","encoding":"base64"}""")
    }

    @Test
    fun `writes a tree with only the entries that it gets`() {
        answer(201)

        assertEquals("new", repository.tree(listOf(TreeEntry("files/a", "100755", "b1"))))
        assertSent("POST $git/trees", """{"tree":[{"path":"files/a","mode":"100755","type":"blob","sha":"b1"}]}""")
    }

    @Test
    fun `writes a commit on its parent`() {
        answer(201)

        assertEquals("new", repository.commit("ticket 1", "t1", "p1"))
        assertSent("POST $git/commits", """{"message":"ticket 1","tree":"t1","parents":["p1"]}""")
    }

    @Test
    fun `writes a first commit with no parent`() {
        answer(201)

        repository.commit("ticket 1", "t1", null)

        assertSent("POST $git/commits", """{"message":"ticket 1","tree":"t1","parents":[]}""")
    }

    @Test
    fun `creates a branch at a commit`() {
        answer(201)

        repository.createBranch("ticket/1", "c1")

        assertSent("POST $git/refs", """{"ref":"refs/heads/ticket/1","sha":"c1"}""")
    }

    @Test
    fun `moves a branch without force`() {
        answer(200)

        repository.advanceBranch("ticket/1", "c2")

        assertSent("PATCH $git/refs/heads/ticket/1", """{"sha":"c2","force":false}""")
    }

    @Test
    fun `refuses the repository of kore, in each letter case`() {
        listOf("corekraft/kore", "Corekraft/Kore").forEach {
            val error =
                assertThrows(IllegalArgumentException::class.java) {
                    GitHubHoldingRepository({ _, _, _ -> error("no call") }, it)
                }

            assertEquals(
                "blocked: $it cannot be the holding repository, because the service writes nothing to it; " +
                    "name the private holding repository",
                error.message,
            )
        }
    }

    @Test
    fun `stops at another answer, and says the status and the call with no text of the answer`() {
        answer(422, """{"message":"secret-looking text"}""")

        val error = assertThrows(HoldingWriteFailed::class.java) { repository.blob(byteArrayOf(1)) }

        assertEquals(
            "GitHub answered 422 to POST $git/blobs, so nothing more goes to the holding repository. " +
                "Check that the App can write contents there and that the repository has a first commit, " +
                "then send the result again.",
            error.message,
        )
    }
}
