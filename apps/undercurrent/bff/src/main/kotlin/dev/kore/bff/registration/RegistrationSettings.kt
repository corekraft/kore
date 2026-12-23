package dev.kore.bff.registration

internal const val ISSUER_SETTING = "undercurrent.registration.issuer"
internal const val JWKS_SETTING = "undercurrent.registration.jwks"
internal const val SUBJECTS_SETTING = "undercurrent.registration.subjects"

data class RegistrationSettings(
    val issuer: String?,
    val keySetUrl: String?,
    val allowedSubjects: Set<String>,
) {
    companion object {
        fun from(lookup: (String) -> String?): RegistrationSettings =
            RegistrationSettings(
                issuer = lookup(ISSUER_SETTING),
                keySetUrl = lookup(JWKS_SETTING),
                allowedSubjects =
                    lookup(SUBJECTS_SETTING)
                        .orEmpty()
                        .split(",")
                        .map(String::trim)
                        .filter(String::isNotEmpty)
                        .toSet(),
            )
    }
}
