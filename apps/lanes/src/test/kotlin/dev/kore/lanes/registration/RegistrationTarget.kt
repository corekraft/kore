package dev.kore.lanes.registration

object RegistrationTarget {
    const val VARIABLE = "LANES_UNDERCURRENT_REGISTRATION_BASE_URL"
    const val KEY_SET_HOST_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_HOST"
    const val KEY_SET_PORT_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_PORT"

    fun baseAddressOf(environment: Map<String, String>): String? =
        environment[VARIABLE]?.trim()?.takeIf { it.isNotEmpty() }

    fun keySetHostOf(environment: Map<String, String>): String =
        environment[KEY_SET_HOST_VARIABLE]?.trim()?.takeIf { it.isNotEmpty() } ?: "127.0.0.1"

    fun keySetPortOf(environment: Map<String, String>): Int =
        environment[KEY_SET_PORT_VARIABLE]?.trim()?.toIntOrNull() ?: 0

    fun skipMessage(): String =
        "No $VARIABLE is set, so the Undercurrent registration contract did not run. " +
            "Set $VARIABLE to the base address of Undercurrent, such as https://undercurrent.example, " +
            "then run mise run test-lanes. If Gradle reports the test task as up to date, add --rerun-tasks."
}
