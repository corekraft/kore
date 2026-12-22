package dev.kore.agentruntime.shape

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ShapeCheckTest {
    private val check = ShapeCheck(AgentRuntimeSettings.ShapeLimits())

    private val shape =
        WorkloadShape(
            vcpu = 4,
            memoryGiB = 4,
            egress = emptyList(),
            secrets = emptyList(),
            timeLimitHours = 24,
        )

    private fun overLimit(message: String) = ShapeRefusal("SHAPE_OVER_LIMIT", message)

    private fun badName(message: String) = ShapeRefusal("BAD_GRANT_NAME", message)

    @Test
    fun `a shape inside the limits has no refusal`() {
        val names = List(20) { "name-$it" }

        assertNull(check.check(WorkloadShape(2, 4, emptyList(), emptyList(), 1)))
        assertNull(check.check(WorkloadShape(7, 6, names, names, 24)))
        assertNull(check.check(shape.copy(secrets = listOf("a", "a".repeat(63), "0-9"))))
    }

    @Test
    fun `a value outside its limits is refused with the field and the two bounds`() {
        assertEquals(
            overLimit("blocked: vcpu of the shape is 1; set vcpu from 2 to 7"),
            check.check(shape.copy(vcpu = 1)),
        )
        assertEquals(
            overLimit("blocked: vcpu of the shape is 8; set vcpu from 2 to 7"),
            check.check(shape.copy(vcpu = 8)),
        )
        assertEquals(
            overLimit("blocked: memoryGiB of the shape is 3; set memoryGiB from 4 to 6"),
            check.check(shape.copy(memoryGiB = 3)),
        )
        assertEquals(
            overLimit("blocked: memoryGiB of the shape is 7; set memoryGiB from 4 to 6"),
            check.check(shape.copy(memoryGiB = 7)),
        )
        assertEquals(
            overLimit("blocked: timeLimitHours of the shape is 0; set timeLimitHours from 1 to 24"),
            check.check(shape.copy(timeLimitHours = 0)),
        )
        assertEquals(
            overLimit("blocked: timeLimitHours of the shape is 25; set timeLimitHours from 1 to 24"),
            check.check(shape.copy(timeLimitHours = 25)),
        )
    }

    @Test
    fun `a list of 21 names is refused`() {
        val names = List(21) { "name-$it" }

        assertEquals(
            overLimit("blocked: egress of the shape has 21 names; give from 0 to 20 names"),
            check.check(shape.copy(egress = names)),
        )
        assertEquals(
            overLimit("blocked: secrets of the shape has 21 names; give from 0 to 20 names"),
            check.check(shape.copy(secrets = names)),
        )
    }

    @Test
    fun `the preset writer-4gi is inside the limits and has 4 vCPU, 4 GiB and 1224 MiB of overhead`() {
        val preset = check.preset("writer-4gi")

        assertEquals(
            ShapePreset("writer-4gi", WorkloadShape(4, 4, emptyList(), emptyList(), 24), 1224),
            preset,
        )
        assertNull(check.check(preset!!.shape))
    }

    @Test
    fun `an unknown preset name is refused with the known names`() {
        assertNull(check.preset("writer-8gi"))
        assertEquals(
            ShapeRefusal("UNKNOWN_PRESET", "blocked: no preset is named writer-8gi; use one of these presets: writer-4gi"),
            check.unknownPreset("writer-8gi"),
        )
    }

    @Test
    fun `an empty, repeated or badly formed grant name is refused`() {
        val form =
            "is not a grant name; use 1 to 63 lowercase letters, digits or -, " +
                "and start and end with a letter or a digit"

        for (name in listOf("", "Github", "-github", "github-", "git_hub", "github\n", "a".repeat(64))) {
            assertEquals(
                badName("blocked: egress[1] of the shape $form"),
                check.check(shape.copy(egress = listOf("registry", name))),
            )
        }
        assertEquals(
            badName("blocked: secrets[0] of the shape $form"),
            check.check(shape.copy(secrets = listOf(""))),
        )
        assertEquals(
            badName("blocked: secrets[2] of the shape repeats a name; give each name one time"),
            check.check(shape.copy(secrets = listOf("model-key", "registry", "model-key"))),
        )
    }
}
