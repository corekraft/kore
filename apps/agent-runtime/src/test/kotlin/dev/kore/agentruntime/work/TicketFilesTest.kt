package dev.kore.agentruntime.work

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TicketFilesTest {
    @Test
    fun `lists each dash line of the section Files in backticks and stops at the next heading`() {
        val body = "Text.\n\n## Files\n\n- `apps/agent-runtime/`\n- `docs/note.md`\n\n## Notes\n\n- `tools/harness/`\n"

        assertEquals(listOf("apps/agent-runtime/", "docs/note.md"), TicketFiles.listedBy(body))
    }

    @Test
    fun `lists no path when the ticket has no section Files`() {
        assertEquals(emptyList<String>(), TicketFiles.listedBy("## Notes\n\n- `docs/note.md`\n"))
    }

    @Test
    fun `allows a named file and each file below a named folder, and no other path`() {
        val named = listOf("docs/note.md", "apps/agent-runtime/")

        assertTrue(TicketFiles.allows(named, "docs/note.md"))
        assertTrue(TicketFiles.allows(named, "apps/agent-runtime/src/Main.kt"))
        assertFalse(TicketFiles.allows(named, "docs/other.md"))
        assertFalse(TicketFiles.allows(named, "apps/agent-runtime-old/Main.kt"))
        assertFalse(TicketFiles.allows(emptyList(), "docs/note.md"))
    }

    @Test
    fun `refuses a named workflow, guard, agent file or agent configuration, and names the entry`() {
        listOf(
            ".github/workflows/ci.yml",
            ".github/",
            ".claude/settings.json",
            "tools/harness/",
            "tools/kore/.husky/pre-commit",
            "AGENTS.md",
            "apps/agent-runtime/CLAUDE.md",
            ".envrc",
        ).forEach { entry ->
            assertEquals(entry, TicketFiles.refusedEntry(listOf("docs/note.md", entry)), entry)
        }
    }

    @Test
    fun `refuses a named folder that holds a guard, and the parent of one`() {
        assertEquals("tools/", TicketFiles.refusedEntry(listOf("tools/")))
        assertEquals("infra/", TicketFiles.refusedEntry(listOf("infra/")))
    }

    @Test
    fun `refuses a named key file, key folder, RBAC template and policy folder`() {
        listOf(
            "apps/agent-runtime/deploy/signing.key",
            "apps/agent-runtime/deploy/tls.pem",
            "apps/agent-runtime/deploy/id_ed25519",
            "apps/agent-runtime/keys/",
            "infra/charts/platform/templates/agent-rbac.yaml",
            "infra/policies/gatekeeper/constraints/one.yaml",
        ).forEach { entry ->
            assertEquals(entry, TicketFiles.refusedEntry(listOf(entry)), entry)
        }
    }

    @Test
    fun `refuses a named file of prod`() {
        listOf("apps/agent-runtime/values-prod.yaml", "apps/agent-runtime/prod/values.yaml", "apps/agent-runtime/prod.env")
            .forEach { entry ->
                assertEquals(entry, TicketFiles.refusedEntry(listOf(entry)), entry)
            }
    }

    @Test
    fun `refuses an absolute path, a path with two dots and a path into git`() {
        listOf("/etc/passwd", "docs/../AGENTS.md", "apps/../apps/x.kt", "apps/.git/config", "apps//x.kt", "apps/a\\b.kt")
            .forEach { entry ->
                assertEquals(entry, TicketFiles.refusedEntry(listOf(entry)), entry)
            }
    }

    @Test
    fun `refuses a named decision record or idea record, in the docs folder or in a domain`() {
        listOf(
            "docs/domains/agent-runtime/decisions/",
            "docs/domains/agent-runtime/decisions/0425-a-record.md",
            "docs/decisions/0001-a-record.md",
            "docs/ideas/0273-an-idea.md",
        ).forEach { entry ->
            assertEquals(entry, TicketFiles.refusedEntry(listOf(entry)), entry)
        }
    }

    @Test
    fun `leaves docs and the agent runtime app unrefused`() {
        listOf("docs/note.md", "apps/agent-runtime/", "apps/agent-runtime/src/main/kotlin/Main.kt", "docs/domains/agent-runtime/CHARTER.md")
            .forEach { entry ->
                assertNull(TicketFiles.refusedEntry(listOf(entry)), entry)
            }
    }
}
