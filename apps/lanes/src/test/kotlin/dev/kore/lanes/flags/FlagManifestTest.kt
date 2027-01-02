package dev.kore.lanes.flags

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class FlagManifestTest {
    private val sixFields =
        listOf("name", "default", "owner", "safetyPattern", "expiry", "rollout")

    private val fourteenNames =
        listOf(
            "lanes-claims",
            "lanes-claims-mirror",
            "lanes-weights",
            "lanes-requests",
            "lanes-rules",
            "lanes-digest",
            "lanes-undercurrent-push",
            "lanes-line-fields",
            "lanes-mcp",
            "lanes-view",
            "lanes-lane-records",
            "lanes-work",
            "lanes-spend",
            "lanes-wayfinder",
        )

    @Test
    fun `finds fourteen flags in the flags file, each with the six fields`() {
        val flags = flagsYaml().get("flags")

        assertThat(flags.size()).isEqualTo(14)
        flags.forEach { flag ->
            val fieldNames = flag.properties().map { it.key }
            assertThat(fieldNames).containsExactlyInAnyOrderElementsOf(sixFields)
        }
    }

    @Test
    fun `names the fourteen Lanes flags in the order the flags file declares them`() {
        assertThat(FlagManifest.bundled().names).containsExactlyElementsOf(fourteenNames)
    }

    @Test
    fun `ships each flag off, owned by lanes-lead, feature-flagged, with an expiry and a soak`() {
        flagsYaml().get("flags").forEach { flag ->
            val name = flag.get("name").asString()

            assertThat(flag.get("default").booleanValue()).describedAs(name).isFalse()
            assertThat(flag.get("owner").asString()).describedAs(name).isEqualTo("lanes-lead")
            assertThat(flag.get("safetyPattern").asString())
                .describedAs(name)
                .isEqualTo("feature-flagged")
            assertThat(flag.get("expiry").asString()).describedAs(name).isEqualTo("2027-06-30")
            assertThat(flag.get("rollout").get("kind").asString())
                .describedAs(name)
                .isEqualTo("flag")
            assertThat(flag.get("rollout").get("soakHours").intValue())
                .describedAs(name)
                .isEqualTo(24)
        }
    }

    @Test
    fun `refuses a flag with no owner, and names the flag and the missing field`() {
        val text =
            """
            {"service":"lanes","flags":[
              {"name":"lanes-claims","default":false,"safetyPattern":"feature-flagged",
               "expiry":"2027-06-30","rollout":{"kind":"flag","criteria":["x"],"soakHours":24}}
            ]}
            """
                .trimIndent()

        assertThatThrownBy { FlagManifest.parse(text) }
            .hasMessageContaining("lanes-claims")
            .hasMessageContaining("owner")
    }

    @Test
    fun `refuses two flags that declare the same name`() {
        val flag =
            """{"name":"lanes-claims","default":false,"owner":"lanes-lead","safetyPattern":"feature-flagged","expiry":"2027-06-30","rollout":{"kind":"flag","criteria":["x"],"soakHours":24}}"""
        val text = """{"service":"lanes","flags":[$flag,$flag]}"""

        assertThatThrownBy { FlagManifest.parse(text) }
            .hasMessageContaining("lanes-claims")
            .hasMessageContaining("twice")
    }

    private fun flagsYaml(): JsonNode {
        val text =
            FlagManifestTest::class.java.getResourceAsStream("/flags.yaml")?.use {
                it.readBytes().decodeToString()
            }
                ?: error(
                    "flags.yaml is not on the test classpath. Add it to processResources in apps/lanes/build.gradle.kts"
                )
        return JsonMapper.builder().build().readTree(text)
    }
}
