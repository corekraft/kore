package dev.kore.bff.session

class SessionStoreSettings(
    val url: String,
    val username: String,
    private val password: String,
) {
    fun password(): String = password

    override fun toString(): String = "SessionStoreSettings(url=$url, username=$username, password=***)"

    companion object {
        fun from(lookup: (String) -> String?): SessionStoreSettings =
            SessionStoreSettings(
                url = required(lookup, "spring.datasource.url", "SPRING_DATASOURCE_URL"),
                username = required(lookup, "spring.datasource.username", "SPRING_DATASOURCE_USERNAME"),
                password = required(lookup, "spring.datasource.password", "SPRING_DATASOURCE_PASSWORD"),
            )

        private fun required(lookup: (String) -> String?, property: String, variable: String): String =
            lookup(property)?.takeIf { it.isNotBlank() }
                ?: throw IllegalStateException(
                    "$variable is not set; golden-path-signin keeps its sessions in the database the Service's chart claims, which sets SPRING_DATASOURCE_URL, SPRING_DATASOURCE_USERNAME and SPRING_DATASOURCE_PASSWORD",
                )
    }
}
