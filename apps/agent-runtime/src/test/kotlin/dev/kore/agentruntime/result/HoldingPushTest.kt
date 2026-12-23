package dev.kore.agentruntime.result

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper

class HoldingPushTest {
    private class FakeRepository : HoldingRepository {
        val calls = mutableListOf<String>()
        val blobs = mutableListOf<ByteArray>()
        val heads = mutableMapOf<String, String>()
        var tree = emptyList<TreeEntry>()
        var message = ""
        var parent: String? = null

        override fun head(branch: String): String? = heads[branch]

        override fun blob(content: ByteArray): String {
            calls += "blob"
            blobs += content
            return "blob-${blobs.size - 1}"
        }

        override fun tree(entries: List<TreeEntry>): String {
            calls += "tree"
            tree = entries
            return "tree-1"
        }

        override fun commit(
            message: String,
            tree: String,
            parent: String?,
        ): String {
            calls += "commit $tree"
            this.message = message
            this.parent = parent
            return "commit-1"
        }

        override fun createBranch(
            branch: String,
            commit: String,
        ) {
            calls += "create $branch $commit"
        }

        override fun advanceBranch(
            branch: String,
            commit: String,
        ) {
            calls += "advance $branch $commit"
        }

        fun contentOf(path: String) = String(blobs[tree.single { it.path == path }.blob.substringAfter('-').toInt()])
    }

    private val repository = FakeRepository()
    private val push = HoldingPush(repository, ResultCheck())
    private val base = "a".repeat(40)

    private val changes =
        listOf(
            WrittenFile("z/run.sh", "100755", "run".toByteArray()),
            WrittenFile("package.json", "100644", "{}".toByteArray()),
            DeletedFile("docs/old.md"),
        )

    @Test
    fun `writes nothing to the holding repository for a refused result`() {
        val refused = listOf(WrittenFile("AGENTS.md", "100644", "x".toByteArray()))

        val outcome = push.push(8519, base, refused)

        assertEquals(PushOutcome.Refused(ResultRefusal.RESULT_PROTECTED_FILE), outcome)
        assertEquals(emptyList<String>(), repository.calls)
    }

    @Test
    fun `compares a package file with the base that it gets`() {
        val script = """{"scripts":{"prepare":"husky"}}""".toByteArray()

        val outcome = push.push(1, base, listOf(WrittenFile("package.json", "100644", script))) { script }

        assertEquals(PushOutcome.Pushed("ticket/1", "commit-1"), outcome)
    }

    @Test
    fun `puts the written files below files and the manifest at the root, and nothing else`() {
        push.push(8519, base, changes)

        assertEquals(
            listOf("files/package.json 100644", "files/z/run.sh 100755", "manifest.json 100644"),
            repository.tree.map { "${it.path} ${it.mode}" }.sorted(),
        )
        assertEquals("run", repository.contentOf("files/z/run.sh"))
    }

    @Test
    fun `writes a manifest with the ticket, the base, each file and the names for the reader`() {
        push.push(8519, base, changes)

        val expected =
            """
            {"ticket": 8519, "base": "$base", "files": [
              {"path": "docs/old.md", "deleted": true},
              {"path": "package.json", "mode": "100644",
               "sha256": "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a"},
              {"path": "z/run.sh", "mode": "100755",
               "sha256": "acba25512100f80b56fc3ccd14c65be55d94800cda77585c5f41a887e398f9be"}
            ], "namedToReader": ["package.json"], "randomStrings": []}
            """
        val mapper = JsonMapper.builder().build()

        assertEquals(mapper.readTree(expected), mapper.readTree(repository.contentOf("manifest.json")))
    }

    @Test
    fun `starts the branch of the ticket with a commit that has no parent`() {
        val outcome = push.push(8519, base, changes)

        assertEquals(PushOutcome.Pushed("ticket/8519", "commit-1"), outcome)
        assertEquals(null, repository.parent)
        assertEquals("create ticket/8519 commit-1", repository.calls.last())
    }

    @Test
    fun `adds to a branch that exists and never moves it to a commit without its head`() {
        repository.heads["ticket/8519"] = "earlier"

        push.push(8519, base, changes)

        assertEquals("earlier", repository.parent)
        assertEquals("advance ticket/8519 commit-1", repository.calls.last())
    }

    @Test
    fun `puts no text of the sandbox into the commit message`() {
        push.push(8519, base, changes)

        assertEquals("ticket 8519", repository.message)
    }
}
