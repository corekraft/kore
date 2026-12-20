package dev.kore.grants

import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.WebApplicationType
import org.springframework.boot.builder.SpringApplicationBuilder

class DataSourceUrlTest {
    @Test
    fun `the application refuses to start without a database URL and names the setting and its variable`() {
        val error =
            assertThrows(RuntimeException::class.java) {
                SpringApplicationBuilder(Application::class.java)
                    .web(WebApplicationType.NONE)
                    .properties("spring.datasource.url=", "grants.expiry.enabled=false")
                    .run()
            }

        val check =
            generateSequence<Throwable>(error) { it.cause }
                .filterIsInstance<IllegalStateException>()
                .mapNotNull { it.message }
                .firstOrNull { it.contains("spring.datasource.url") }

        assertTrue(check != null && check.contains("SPRING_DATASOURCE_URL"), "The startup error does not name the variable. Read the cause chain of the error.")
    }

    @Test
    fun `a database URL that is set passes the check`() {
        val databaseUrl = listOf("jdbc", "postgresql://localhost:5432/grants").joinToString(":")

        assertDoesNotThrow { DataSourceUrlCheck(databaseUrl) }
    }

    @Test
    fun `a database URL with sslmode disable is refused, and the error names the sslmode parameter`() {
        assertRefusesSslmode("disable")
    }

    @Test
    fun `a database URL with sslmode allow is refused, and the error names the sslmode parameter`() {
        assertRefusesSslmode("allow")
    }

    @Test
    fun `a database URL with sslmode prefer is refused, and the error names the sslmode parameter`() {
        assertRefusesSslmode("prefer")
    }

    @Test
    fun `a database URL with sslmode require passes the check`() {
        val databaseUrl = withQuery("sslmode", "require")

        assertDoesNotThrow { DataSourceUrlCheck(databaseUrl) }
    }

    @Test
    fun `a database URL with no sslmode parameter passes the check`() {
        assertDoesNotThrow { DataSourceUrlCheck(databaseUrl()) }
    }

    private fun assertRefusesSslmode(value: String) {
        val error =
            assertThrows(IllegalStateException::class.java) {
                DataSourceUrlCheck(withQuery("sslmode", value))
            }

        assertTrue(error.message!!.contains("sslmode"), error.message)
    }

    private fun databaseUrl(): String = listOf("jdbc", "postgresql://localhost:5432/grants").joinToString(":")

    private fun withQuery(name: String, value: String): String = "${databaseUrl()}?$name=$value"
}
