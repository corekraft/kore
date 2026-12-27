package dev.kore.agentruntime.grants

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.core.io.ClassPathResource
import org.yaml.snakeyaml.Yaml

class InterimGrantsTest {
    private val grants = InterimGrants()

    @Test
    fun `the factory suborg has exactly three grants - the model host api anthropic com, git on corekraft kore, and gh on corekraft kore`() {
        assertEquals(
            listOf(
                Grant("model", "api.anthropic.com"),
                Grant("git", "corekraft/kore"),
                Grant("gh", "corekraft/kore"),
            ),
            grants.grantsOf("factory"),
        )
    }

    @Test
    fun `a suborg with no entry has no grant`() {
        val stranger = "a-suborg-with-no-entry"

        assertEquals(emptyList<Grant>(), grants.grantsOf(stranger))
        assertFalse(grants.allows(stranger, "model", "api.anthropic.com"))
        assertFalse(grants.allows(stranger, "git", "corekraft/kore"))
        assertFalse(grants.allows(stranger, "gh", "corekraft/kore"))
    }

    @Test
    fun `allows answers true for a granted kind and target and false for any other target`() {
        assertTrue(grants.allows("factory", "model", "api.anthropic.com"))
        assertTrue(grants.allows("factory", "git", "corekraft/kore"))
        assertTrue(grants.allows("factory", "gh", "corekraft/kore"))

        assertFalse(grants.allows("factory", "model", "api.example.com"))
        assertFalse(grants.allows("factory", "git", "corekraft/other"))
        assertFalse(grants.allows("factory", "gh", "corekraft/other"))
        assertFalse(grants.allows("factory", "git", "api.anthropic.com"))
        assertFalse(grants.allows("factory", "ssh", "corekraft/kore"))
    }

    @Test
    fun `the file starts with the field owner that names Identity as its owner and the delivery of the Grants service as its end`() {
        val document =
            ClassPathResource("interim-grants.yaml").inputStream.use {
                Yaml().load<Map<String, Any>>(it)
            }

        assertEquals("owner", document.keys.first())
        assertEquals(
            "Identity. Approved by an Identity steward on the pull request. " +
                "This list ends when the Grants service is delivered.",
            document["owner"],
        )
    }
}
