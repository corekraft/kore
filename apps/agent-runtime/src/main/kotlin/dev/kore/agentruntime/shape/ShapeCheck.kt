package dev.kore.agentruntime.shape

import dev.kore.agentruntime.settings.AgentRuntimeSettings

data class ShapeRefusal(val code: String, val message: String) {
    companion object {
        const val SHAPE_OVER_LIMIT = "SHAPE_OVER_LIMIT"
        const val BAD_GRANT_NAME = "BAD_GRANT_NAME"
        const val UNKNOWN_PRESET = "UNKNOWN_PRESET"
        const val PRESET_AND_SHAPE = "PRESET_AND_SHAPE"
        const val SHAPE_FIELD_NOT_APPLIED = "SHAPE_FIELD_NOT_APPLIED"
        const val TOO_MANY_GRANTS = "TOO_MANY_GRANTS"
        const val UNKNOWN_GRANT = "UNKNOWN_GRANT"
        const val NO_IDENTITY_PORT = "NO_IDENTITY_PORT"
        const val GRANT_NEEDS_MARK = "GRANT_NEEDS_MARK"
    }
}

class ShapeCheck(private val limits: AgentRuntimeSettings.ShapeLimits) {
    private val presets =
        listOf(
            ShapePreset(
                name = "writer-4gi",
                shape =
                    WorkloadShape(
                        vcpu = 4,
                        memoryGiB = 4,
                        egress = emptyList(),
                        secrets = emptyList(),
                        timeLimitHours = 24,
                    ),
                overheadMiB = 1224,
            ),
        )

    fun check(shape: WorkloadShape): ShapeRefusal? =
        outside("vcpu", shape.vcpu, limits.vcpu)
            ?: outside("memoryGiB", shape.memoryGiB, limits.memoryGiB)
            ?: outside("timeLimitHours", shape.timeLimitHours, limits.timeLimitHours)
            ?: badList("egress", shape.egress)
            ?: badList("secrets", shape.secrets)

    fun unapplied(shape: WorkloadShape, defaultTimeLimitHours: Int, grantsOn: Boolean = false): ShapeRefusal? =
        when {
            shape.egress.isNotEmpty() -> notApplied("egress", "an empty list")
            shape.secrets.isNotEmpty() && !grantsOn -> notApplied("secrets", "an empty list")
            shape.timeLimitHours != defaultTimeLimitHours ->
                notApplied("timeLimitHours", defaultTimeLimitHours.toString())
            else -> null
        }

    fun preset(name: String): ShapePreset? = presets.firstOrNull { it.name == name }

    fun unknownPreset(name: String): ShapeRefusal =
        ShapeRefusal(
            ShapeRefusal.UNKNOWN_PRESET,
            "blocked: no preset is named $name; use one of these presets: ${presets.joinToString { it.name }}",
        )

    private fun outside(field: String, value: Int, bounds: AgentRuntimeSettings.Bounds): ShapeRefusal? {
        if (value in bounds.min..bounds.max) return null
        return ShapeRefusal(
            ShapeRefusal.SHAPE_OVER_LIMIT,
            "blocked: $field of the shape is $value; set $field from ${bounds.min} to ${bounds.max}",
        )
    }

    private fun notApplied(field: String, value: String) =
        ShapeRefusal(
            ShapeRefusal.SHAPE_FIELD_NOT_APPLIED,
            "blocked: the service does not apply the field $field of the shape yet; send $field as $value",
        )

    private fun badList(field: String, names: List<String>): ShapeRefusal? {
        if (names.size > limits.maxNames) {
            return ShapeRefusal(
                ShapeRefusal.SHAPE_OVER_LIMIT,
                "blocked: $field of the shape has ${names.size} names; give from 0 to ${limits.maxNames} names",
            )
        }
        val seen = mutableSetOf<String>()
        names.forEachIndexed { index, name ->
            if (!GRANT_NAME.matches(name)) {
                return badName(
                    "$field[$index] of the shape is not a grant name; " +
                        "use 1 to 63 lowercase letters, digits or -, and start and end with a letter or a digit",
                )
            }
            if (!seen.add(name)) {
                return badName("$field[$index] of the shape repeats a name; give each name one time")
            }
        }
        return null
    }

    private fun badName(problem: String) = ShapeRefusal(ShapeRefusal.BAD_GRANT_NAME, "blocked: $problem")

    private companion object {
        val GRANT_NAME = Regex("[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
    }
}
