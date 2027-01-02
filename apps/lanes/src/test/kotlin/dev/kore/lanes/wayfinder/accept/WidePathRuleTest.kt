package dev.kore.lanes.wayfinder.accept

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class WidePathRuleTest {
    private val rule = WidePathRule()

    @Test
    fun `refuses the second-level folder lanes under apps, with the code wide-path, and names it`() {
        val refusal = rule.refusalOf(slice("apps/lanes"))

        assertThat(refusal?.code).isEqualTo("wide-path")
        assertThat(refusal?.message).contains("`apps/lanes`")
    }

    @Test
    fun `refuses a first-level folder such as apps`() {
        assertThat(rule.refusalOf(slice("apps"))?.code).isEqualTo("wide-path")
    }

    @Test
    fun `refuses a first-level folder whose name starts with a dot, such as the github folder`() {
        assertThat(rule.refusalOf(slice(".github"))?.code).isEqualTo("wide-path")
    }

    @Test
    fun `refuses a second-level folder under a dot folder, such as workflows under the github folder`() {
        assertThat(rule.refusalOf(slice(".github/workflows"))?.code).isEqualTo("wide-path")
    }

    @Test
    fun `refuses a root dot file with no extension, and says that the rule takes a name with no extension for a folder`() {
        val refusal = rule.refusalOf(slice(".gitignore"))

        assertThat(refusal?.code).isEqualTo("wide-path")
        assertThat(refusal?.message).contains("no file extension")
        assertThat(refusal?.next).contains("a folder of the third level or deeper")
    }

    @Test
    fun `refuses a second-level file with no extension, and names a narrower path the caller can send`() {
        val refusal = rule.refusalOf(slice("scripts/run"))

        assertThat(refusal?.code).isEqualTo("wide-path")
        assertThat(refusal?.next).contains("a file with a file extension", "a folder of the third level or deeper")
        assertThat(refusal?.next).doesNotContain("envoy")
    }

    @Test
    fun `refuses the repository root, which is named by a single dot`() {
        assertThat(rule.refusalOf(slice("."))?.code).isEqualTo("wide-path")
    }

    @Test
    fun `refuses any path with a dot-dot part, such as a path that climbs out of the root`() {
        assertThat(rule.refusalOf(slice("../a.kt"))?.code).isEqualTo("wide-path")
        assertThat(rule.refusalOf(slice("apps/../a.kt"))?.code).isEqualTo("wide-path")
    }

    @Test
    fun `accepts a first-level file with an extension, such as a kotlin file named a`() {
        assertThat(rule.refusalOf(slice("a.kt"))).isNull()
    }

    @Test
    fun `accepts a root file with an extension, such as the agents markdown file`() {
        assertThat(rule.refusalOf(slice("AGENTS.md"))).isNull()
    }

    @Test
    fun `accepts a second-level file with an extension, such as the markdown index under docs`() {
        assertThat(rule.refusalOf(slice("docs/index.md"))).isNull()
    }

    @Test
    fun `accepts a folder deeper than the second level, such as src under apps lanes`() {
        assertThat(rule.refusalOf(slice("apps/lanes/src"))).isNull()
    }

    @Test
    fun `names each wide path in one refusal, and leaves out the paths that are files`() {
        val refusal = rule.refusalOf(slice("apps", "a.kt", "apps/lanes", "apps/lanes/src/Main.kt"))

        assertThat(refusal?.message).contains("`apps`", "`apps/lanes`")
        assertThat(refusal?.message).doesNotContain("`a.kt`", "`apps/lanes/src/Main.kt`")
    }

    @Test
    fun `gives no refusal for a slice whose paths are all files`() {
        assertThat(rule.refusalOf(slice("a.kt", "docs/index.md", "apps/lanes/src/Main.kt"))).isNull()
    }

    private fun slice(vararg files: String) =
        SliceText(10086, "goal-wayfinder", "Refuse a wide path", "Refuse a wide path.", files.toList(), listOf(10074))
}
