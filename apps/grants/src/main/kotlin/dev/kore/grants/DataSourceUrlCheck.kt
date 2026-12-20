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
    }
}
