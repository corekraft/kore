package dev.kore.agentruntime.work

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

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
        listOf("docs/note.md", "apps/agent-runtime/image/relay.py", "docs/domains/agent-runtime/CHARTER.md")
            .forEach { entry ->
                assertNull(TicketFiles.refusedEntry(listOf(entry)), entry)
            }
    }

    private fun assertPermitted(path: String) = assertTrue(TicketFiles.permits(listOf(path), path), path)

    private fun assertRefused(path: String) = assertFalse(TicketFiles.permits(listOf(path), path), path)

    private fun listing(entries: List<String>): String = "## Files\n\n" + entries.joinToString("") { "- `$it`\n" }

    @Test
    fun `permits a change of the source of an app, of its bff and of its frontend`() {
        listOf("apps/web/src/Main.kt", "apps/web/bff/src/Route.kt", "apps/web/frontend/src/App.tsx").forEach(::assertPermitted)
    }

    @Test
    fun `permits a change of the source and of the integration tests of the tool kore`() {
        listOf("tools/kore/src/Main.ts", "tools/kore/integration/config/one.spec.ts").forEach(::assertPermitted)
    }

    @Test
    fun `permits a Markdown file below docs that is no decision, idea or agent file, and no other docs file`() {
        listOf("docs/note.md", "docs/domains/agent-runtime/CHARTER.md").forEach(::assertPermitted)
        assertRefused("docs/note.txt")
    }

    @Test
    fun `permits the two relay files of the sandbox image by name, and no other file of the image`() {
        listOf("apps/agent-runtime/image/relay.py", "apps/agent-runtime/image/test_relay.py").forEach(::assertPermitted)
        assertRefused("apps/agent-runtime/image/work.py")
    }

    @Test
    fun `refuses a change under apps grants, whole, whatever the case`() {
        listOf("apps/grants/src/Main.kt", "apps/grants/bff/src/Route.kt", "Apps/Grants/src/Main.kt").forEach(::assertRefused)
    }

    @Test
    fun `refuses a change under apps credential-provider, whole`() {
        assertRefused("apps/credential-provider/src/main/Main.kt")
    }

    @Test
    fun `refuses a change in a resources folder`() {
        listOf("apps/web/src/main/resources/app.yml", "apps/web/src/resources/x.kt").forEach(::assertRefused)
    }

    @Test
    fun `refuses a change in a migrations folder and in a folder named migration`() {
        listOf("apps/web/src/migrations/V1.sql", "apps/web/src/migration/V2.sql").forEach(::assertRefused)
    }

    @Test
    fun `refuses a change under tools kore src security`() {
        assertRefused("tools/kore/src/security/Policy.ts")
    }

    @Test
    fun `refuses a change under tools kore src ticket-result`() {
        assertRefused("tools/kore/src/ticket-result/Check.ts")
    }

    @Test
    fun `refuses a change under tools kore integration contracts`() {
        assertRefused("tools/kore/integration/contracts/one.spec.ts")
    }

    @Test
    fun `refuses a change anywhere under apps agent-runtime src, main and test`() {
        listOf(
            "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/api/Controller.kt",
            "apps/agent-runtime/src/test/kotlin/dev/kore/agentruntime/api/ControllerTest.kt",
        ).forEach(::assertRefused)
        assertPermitted("apps/agent-runtime/image/relay.py")
    }

    @Test
    fun `refuses a path in a new top folder that the section names, without a change to the list`() {
        assertFalse(TicketFiles.permits(listOf("newtop/src/Main.kt"), "newtop/src/Main.kt"))
        assertFalse(TicketFiles.permits(listOf("newtop/"), "newtop/src/Main.kt"))
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "guard", "policy", "policies", "admission", "authoriz", "authz", "rbac", "permission", "credential",
            "secret", "grants", "security", "signin", "sign-in", "login", "token", "keycloak", "session", "password",
        ],
    )
    fun `refuses a path segment that contains the word`(word: String) {
        assertRefused("apps/web/src/my-$word.kt")
    }

    @ParameterizedTest
    @ValueSource(strings = ["auth", "access", "identity", "gate", "gates"])
    fun `refuses a path segment that equals the word, and a file name equal to it without its extension`(word: String) {
        assertRefused("apps/web/src/$word/Main.kt")
        assertRefused("apps/web/src/$word.ts")
    }

    @Test
    fun `refuses a path segment that begins with gate-`() {
        assertRefused("apps/web/src/gate-one.kt")
    }

    @Test
    fun `refuses a path segment that has -gate in it`() {
        assertRefused("apps/web/src/one-gate.kt")
    }

    @Test
    fun `names a changed path in the answer only when it is printable ASCII`() {
        assertTrue(TicketFiles.nameable("apps/web/src/Main.kt"))
        assertFalse(TicketFiles.nameable("apps/web/src/Main\u00e9.kt"))
        assertFalse(TicketFiles.nameable("apps/web/src/Main\u0007.kt"))
    }

    @Test
    fun `names a changed path in the answer only when it has at most 200 characters`() {
        val path = "apps/web/src/" + "a".repeat(184) + ".kt"
        assertEquals(200, path.length)
        assertTrue(TicketFiles.nameable(path))
        assertFalse(TicketFiles.nameable(path + "a"))
    }

    @Test
    fun `names a changed path in the answer only when SecretForms finds nothing in the path`() {
        assertFalse(TicketFiles.nameable("apps/web/src/ghp_" + "a".repeat(36) + ".kt"))
    }

    @Test
    fun `refuses at the start a named file that no allowed form permits, such as apps agent-runtime flags yaml`() {
        assertThrows<WorkFilesRefused> { TicketFiles.checkedBy("## Files\n\n- `apps/agent-runtime/flags.yaml`\n") }
    }

    @Test
    fun `accepts at the start a named folder at or below an allowed root`() {
        assertEquals(listOf("apps/web/src/", "docs/"), TicketFiles.checkedBy("## Files\n\n- `apps/web/src/`\n- `docs/`\n"))
    }

    @Test
    fun `refuses at the start a named folder above an allowed root`() {
        assertThrows<WorkFilesRefused> { TicketFiles.checkedBy("## Files\n\n- `apps/web/`\n") }
    }

    @Test
    fun `the refusal names the permitted forms, and tells the caller to correct the entry or remove it`() {
        val message = assertThrows<WorkFilesRefused> { TicketFiles.checkedBy(listing(listOf("apps/web/src"))) }.message

        assertEquals(
            "The section Files of the ticket names `apps/web/src`, which a fixed rule refuses. The permitted forms are: a file in a source folder of an app (apps/<app>/src/<path>, apps/<app>/bff/src/<path> or apps/<app>/frontend/src/<path>); a file in tools/kore/src or tools/kore/integration; a Markdown file below docs/ that is not under decisions, ideas or agents; " +
                "the relay files apps/agent-runtime/image/relay.py and apps/agent-runtime/image/test_relay.py. A folder entry ends with /, and it is at or below one of the source folders or docs/. No name in the path may be a refused name. " +
                "Correct `apps/web/src` or remove it from the section Files, then send the ticket again.",
            message,
        )
    }

    @Test
    fun `accepts each form that the refusal names, both as a file and as a folder`() {
        val forms = listOf(
            "apps/web/src/app.kt", "apps/web/bff/src/app.kt", "apps/web/frontend/src/app.kt", "apps/web/src/",
            "tools/kore/src/cli/a.ts", "tools/kore/integration/a.ts", "tools/kore/integration/",
            "docs/guides/setup.md", "docs/", "apps/agent-runtime/image/relay.py", "apps/agent-runtime/image/test_relay.py",
        )
        assertEquals(forms, TicketFiles.checkedBy(listing(forms)))
    }

    @Test
    fun `refuses a Markdown file under the agents folder of docs, which the refusal excludes`() = assertRefused("docs/agents/a.md")

    @Test
    fun `permits no path that the section Files does not name`() {
        assertFalse(TicketFiles.permits(listOf("docs/note.md"), "docs/other.md"))
        assertFalse(TicketFiles.permits(listOf("apps/web/src/"), "apps/other/src/Main.kt"))
    }

    @Test
    fun `refuses the file auth spec ts, whose name without its extension is auth`() = assertRefused("apps/web/src/auth.spec.ts")

    @Test
    fun `refuses the file gate live spec ts, whose name without its extension is gate`() = assertRefused("apps/web/src/gate.live.spec.ts")

    @Test
    fun `refuses the file AuthFilter kt, because its segment contains auth`() = assertRefused("apps/web/src/AuthFilter.kt")

    @Test
    fun `refuses the file oauth ts, because its segment contains auth`() = assertRefused("apps/web/src/oauth.ts")

    @Test
    fun `permits the file author-list ts, because each auth in it reads author`() = assertPermitted("apps/web/src/author-list.ts")
}
