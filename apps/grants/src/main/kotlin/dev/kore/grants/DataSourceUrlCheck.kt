package dev.kore.grants

import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component

@Component
class DataSourceUrlCheck(@Value("\${spring.datasource.url:}") url: String) {
    init {
        check(url.isNotBlank()) {
            "No spring.datasource.url is set, so the Grants app has no database to reach. " +
                "Set spring.datasource.url, or set the environment variable SPRING_DATASOURCE_URL to a JDBC URL " +
                "for PostgreSQL with the host, the port and the database name, then start the app again."
        }
        val weakMode = weakSslmode(url)
        check(weakMode == null) {
            "The database URL carries the parameter sslmode with the value $weakMode, which turns TLS off. " +
                "Grants requires TLS. Remove the sslmode parameter from spring.datasource.url, " +
                "or set it to require, then start the app again."
        }
    }

    private fun weakSslmode(url: String): String? =
        url.substringAfter('?', "")
            .split('&')
            .map { parameter -> parameter.substringBefore('=').lowercase() to parameter.substringAfter('=', "").lowercase() }
            .firstOrNull { (name, value) -> name == "sslmode" && value in WEAK_SSLMODES }
            ?.second

    private companion object {
        val WEAK_SSLMODES = setOf("disable", "allow", "prefer")
    }
}
