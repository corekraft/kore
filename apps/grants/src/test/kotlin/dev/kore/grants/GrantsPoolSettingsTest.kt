package dev.kore.grants

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration
import org.springframework.core.io.ClassPathResource

class GrantsPoolSettingsTest {
    private val settings =
        YamlPropertiesFactoryBean()
            .apply { setResources(ClassPathResource("application.yaml")) }
            .`object`!!

    @Test
    fun `the grants app runs a HikariCP pool named grants with at most ten connections`() {
        assertEquals("grants", settings.getProperty("spring.datasource.hikari.pool-name"))
        assertEquals("10", settings.getProperty("spring.datasource.hikari.maximum-pool-size"))
    }

    @Test
    fun `the grants app excludes the JDBC DataSource autoconfiguration while it has no database url`() {
        assertEquals(
            DataSourceAutoConfiguration::class.java.name,
            settings.getProperty("spring.autoconfigure.exclude"),
        )
    }
}
