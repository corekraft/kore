package dev.kore.lanes.registration

object RegistrationTarget {
    const val VARIABLE = "LANES_UNDERCURRENT_REGISTRATION_BASE_URL"

    fun baseAddressOf(environment: Map<String, String>): String? =
        environment[VARIABLE]?.trim()?.takeIf { it.isNotEmpty() }

    fun skipMessage(): String =
        "No $VARIABLE is set, so the Undercurrent registration contract did not run. " +
            "Set $VARIABLE to the base address of Undercurrent, such as https://undercurrent.example, " +
            "then run mise run test-lanes. If Gradle reports the test task as up to date, add --rerun-tasks."
}
