package dev.kore.lanes.wayfinder.accept

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FilesRuleTest {
    private val rule = FilesRule()

    @Test
    fun `refuses a slice with no files, with the code no-files and the section Files named`() {
        val refusal = rule.refusalOf(slice(files = emptyList()))

        assertThat(refusal?.code).isEqualTo("no-files")
        assertThat(refusal?.next).contains("the section `Files`", "the field `files`")
    }

    @Test
    fun `gives no refusal for a slice that lists at least one file`() {
        assertThat(rule.refusalOf(slice(files = listOf("apps/lanes/src/main/kotlin/dev/kore/lanes/wayfinder/accept/FilesRule.kt")))).isNull()
    }

    private fun slice(files: List<String>) =
        SliceText(10085, "goal-wayfinder", "Refuse a slice with no files", "Refuse a slice with no files.", files, listOf(10074))
}
